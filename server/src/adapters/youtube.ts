import { parseFeed } from "feedsmith";
import { Parser } from "htmlparser2";
import type { FeedItem, SourcePreview } from "../../../shared/types.ts";
import type { Adapter, AdapterContext } from "./types.ts";
import { arr, clean, compact, httpUrl, num, obj, ResolveError, str, toPublished } from "./util.ts";

const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const XML_TYPES = ["application/atom+xml", "application/xml", "text/xml", "application/rss+xml"];

export type YoutubeInput = { channelId: string } | { pageUrl: string };

export function parseYoutubeInput(input: string): YoutubeInput {
  const s = input.trim();
  if (CHANNEL_ID_RE.test(s)) return { channelId: s };
  if (/^@[A-Za-z0-9._-]{3,100}$/.test(s)) return { pageUrl: `https://www.youtube.com/${s}` };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    throw new ResolveError("not a YouTube channel id, @handle or URL");
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (host !== "youtube.com" && host !== "youtu.be") throw new ResolveError("not a YouTube URL");
  const ch = /^\/channel\/(UC[A-Za-z0-9_-]{22})/.exec(u.pathname);
  if (ch) return { channelId: ch[1]! };
  const fromFeed = u.searchParams.get("channel_id");
  if (fromFeed && CHANNEL_ID_RE.test(fromFeed)) return { channelId: fromFeed };
  // @handle, /c/name, /user/name, a video URL… -> read the page's canonical channel id.
  const page = host === "youtu.be" ? `https://www.youtube.com/watch?v=${u.pathname.slice(1)}` : `https://www.youtube.com${u.pathname}${u.search}`;
  return { pageUrl: page };
}

/** Pure: extract channel id / avatar / title from a YouTube channel (or video) page. */
export function parseChannelPage(html: string): { channelId?: string; avatarUrl?: string; title?: string } {
  const out: { channelId?: string; avatarUrl?: string; title?: string } = {};
  const parser = new Parser({
    onopentag(name, a) {
      if (name === "link" && a.rel === "canonical") {
        const m = /\/channel\/(UC[A-Za-z0-9_-]{22})/.exec(a.href ?? "");
        if (m) out.channelId ??= m[1];
      }
      if (name === "meta") {
        if ((a.itemprop === "identifier" || a.itemprop === "channelId") && CHANNEL_ID_RE.test(a.content ?? "")) out.channelId ??= a.content;
        if (a.property === "og:image") out.avatarUrl ??= httpUrl(a.content);
        if (a.property === "og:title") out.title ??= clean(a.content, 200);
      }
    },
  });
  parser.write(html.slice(0, 2_000_000));
  parser.end();
  if (!out.channelId) {
    // Video pages: fall back to the embedded player config.
    const m = /"(?:channelId|externalId)":"(UC[A-Za-z0-9_-]{22})"/.exec(html);
    if (m) out.channelId = m[1];
  }
  return out;
}

type ShortsInfo = { ids: Set<string>; complete: boolean; oldest: number } | undefined;

/** Pure: YouTube channel Atom feed -> FeedItems. `shorts` is the UUSH playlist feed result, if fetched. */
export function normalizeYoutubeFeed(xml: string, sourceId: string, now: number, shorts?: ShortsInfo): FeedItem[] {
  const parsed = parseFeed(xml);
  if (parsed.format !== "atom") throw new Error("YouTube feed was not Atom");
  const feed = parsed.feed;
  const out: FeedItem[] = [];
  for (const e of arr(feed.entries)) {
    const entry = obj(e);
    const yt = obj(entry.yt);
    const videoId = str(yt.videoId) ?? /^yt:video:(.+)$/.exec(str(entry.id) ?? "")?.[1];
    if (!videoId || !VIDEO_ID_RE.test(videoId)) continue;
    const publishedAt = toPublished(entry.published, now, entry.updated);
    const group = obj(arr(obj(entry.media).groups)[0]);
    const thumb = obj(arr(group.thumbnails)[0]);
    const authorRaw = obj(arr(entry.authors)[0]);
    let isShort: boolean | undefined;
    if (shorts) {
      if (shorts.ids.has(videoId)) isShort = true;
      else if (shorts.complete || publishedAt >= shorts.oldest) isShort = false;
    }
    const url = isShort ? `https://www.youtube.com/shorts/${videoId}` : `https://www.youtube.com/watch?v=${videoId}`;
    const thumbUrl = httpUrl(thumb.url) ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const channelId = str(yt.channelId);
    out.push(
      compact({
        id: `youtube:${videoId}`,
        sourceId,
        kind: "youtube" as const,
        publishedAt: new Date(publishedAt).toISOString(),
        url,
        author: compact({
          name: clean(str(authorRaw.name), 200) ?? "YouTube",
          url: httpUrl(authorRaw.uri) ?? (channelId ? `https://www.youtube.com/channel/${channelId}` : undefined),
        }),
        title: clean(str(obj(entry.title).value) ?? str(obj(group.title).value), 500),
        text: clean(str(obj(group.description).value), 5000),
        media: [compact({ type: "video" as const, url, thumbUrl, width: num(thumb.width), height: num(thumb.height) })],
        kindData: compact({
          kind: "youtube" as const,
          videoId,
          isShort,
          viewCount: num(obj(obj(group.community).statistics).views),
        }),
      }),
    );
  }
  return out;
}

/** Pure: parse the Shorts playlist feed (playlist_id=UUSH…) into a set of video ids. */
export function parseShortsFeed(xml: string, now: number): NonNullable<ShortsInfo> {
  const parsed = parseFeed(xml);
  const entries = parsed.format === "atom" ? arr(parsed.feed.entries).map(obj) : [];
  const ids = new Set<string>();
  let oldest = now;
  for (const e of entries) {
    const id = str(obj(e.yt).videoId);
    if (id) ids.add(id);
    oldest = Math.min(oldest, toPublished(e.published, now));
  }
  // The feed holds the newest 15; fewer means we've seen every Short.
  return { ids, complete: entries.length < 15, oldest };
}

const feedUrl = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
// YouTube's (undocumented) per-channel playlists: UU… = uploads, UUSH… = Shorts.
const shortsUrl = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?playlist_id=UUSH${channelId.slice(2)}`;
// Skip the EU consent interstitial for the one HTML page we read during resolve.
const CONSENT = { cookie: "SOCS=CAI", "accept-language": "en" };

async function fetchPage(ctx: AdapterContext, url: string) {
  const res = await ctx.fetch(url, { accept: ["text/html"], maxBytes: 3 * 1024 * 1024, headers: CONSENT });
  return parseChannelPage(res.body);
}

export const youtubeAdapter: Adapter = {
  kind: "youtube",
  ttlMs: 15 * 60_000,
  async resolve(input, ctx): Promise<SourcePreview> {
    const parsed = parseYoutubeInput(input);
    let channelId: string | undefined;
    let page: ReturnType<typeof parseChannelPage> = {};
    if ("channelId" in parsed) {
      channelId = parsed.channelId;
    } else {
      try {
        page = await fetchPage(ctx, parsed.pageUrl);
      } catch {
        throw new ResolveError("Couldn't load that YouTube page");
      }
      channelId = page.channelId;
      if (!channelId) throw new ResolveError("Couldn't find a channel at that address");
    }
    let title: string | undefined;
    try {
      const res = await ctx.fetch(feedUrl(channelId), { accept: XML_TYPES, maxBytes: 2 * 1024 * 1024 });
      const f = parseFeed(res.body);
      if (f.format === "atom") title = clean(str(obj(f.feed.title).value), 200);
    } catch {
      throw new ResolveError("That YouTube channel has no public feed");
    }
    if (!page.avatarUrl && "channelId" in parsed) {
      page = await fetchPage(ctx, `https://www.youtube.com/channel/${channelId}`).catch(() => ({}));
    }
    return compact({
      kind: "youtube" as const,
      identifier: channelId,
      displayName: title ?? page.title ?? channelId,
      avatarUrl: page.avatarUrl,
      homeUrl: `https://www.youtube.com/channel/${channelId}`,
    });
  },
  async fetchItems(source, ctx) {
    const now = ctx.now();
    const [main, shorts] = await Promise.all([
      ctx.fetch(feedUrl(source.identifier), { accept: XML_TYPES, maxBytes: 2 * 1024 * 1024 }),
      ctx
        .fetch(shortsUrl(source.identifier), { accept: XML_TYPES, maxBytes: 2 * 1024 * 1024 })
        .then((r) => parseShortsFeed(r.body, now))
        .catch((e: unknown) => {
          // 404 = channel has no Shorts playlist -> none of its videos are Shorts.
          if ((e as { status?: number }).status === 404) return { ids: new Set<string>(), complete: true, oldest: 0 };
          return undefined;
        }),
    ]);
    return normalizeYoutubeFeed(main.body, source.id, now, shorts);
  },
};
