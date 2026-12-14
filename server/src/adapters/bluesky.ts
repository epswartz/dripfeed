import type { Author, FeedItem, Media, SourcePreview } from "../../../shared/types.ts";
import type { Adapter } from "./types.ts";
import { arr, clean, compact, httpUrl, num, obj, ResolveError, str, toPublished, type Obj } from "./util.ts";

const APPVIEW = "https://public.api.bsky.app/xrpc";
/** Authors who opted out of logged-out viewing. dripfeed is a logged-out viewer. */
const NO_UNAUTH = "!no-unauthenticated";

const HANDLE_RE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/i;
const DID_RE = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.\-:%]+)$/i;

type QuoteItem = NonNullable<FeedItem["quote"]>;

export function parseBlueskyInput(input: string): string {
  let s = input.trim();
  const m = /^https?:\/\/(?:www\.)?bsky\.app\/profile\/([^/?#]+)/i.exec(s);
  if (m) s = decodeURIComponent(m[1]!);
  s = s.replace(/^@/, "");
  if (DID_RE.test(s)) return s;
  if (!s.includes(".")) s = `${s}.bsky.social`;
  if (!HANDLE_RE.test(s) || s.length > 253) throw new ResolveError("not a valid Bluesky handle or DID");
  return s.toLowerCase();
}

export function hasNoUnauthLabel(actor: unknown): boolean {
  return arr(obj(actor).labels).some((l) => str(obj(l).val) === NO_UNAUTH);
}

export function profileToPreview(raw: unknown): SourcePreview {
  const p = obj(raw);
  const did = str(p.did);
  if (!did || !DID_RE.test(did)) throw new ResolveError("Bluesky profile not found");
  if (hasNoUnauthLabel(p)) throw new ResolveError("This account has asked not to be shown to logged-out viewers");
  const handle = str(p.handle);
  return compact({
    kind: "bluesky" as const,
    identifier: did,
    displayName: clean(str(p.displayName), 200) || handle || did,
    avatarUrl: httpUrl(p.avatar),
    homeUrl: `https://bsky.app/profile/${did}`,
  });
}

function author(raw: unknown): Author {
  const a = obj(raw);
  const handle = str(a.handle);
  const did = str(a.did);
  return compact({
    name: clean(str(a.displayName), 200) || handle || did || "unknown",
    handle: handle ? `@${handle}` : undefined,
    avatarUrl: httpUrl(a.avatar),
    url: did ? `https://bsky.app/profile/${did}` : undefined,
  });
}

/** at://did/app.bsky.feed.post/rkey -> https://bsky.app/profile/did/post/rkey */
export function postWebUrl(uri: string): string | undefined {
  const m = /^at:\/\/(did:[^/]+)\/app\.bsky\.feed\.post\/([A-Za-z0-9._:~-]+)$/.exec(uri);
  return m ? `https://bsky.app/profile/${m[1]}/post/${m[2]}` : undefined;
}

/** Replace truncated link text with the full URI from link facets (UTF-8 byte offsets). */
export function expandLinks(text: string, facets: unknown): string {
  const links = arr(facets)
    .map((f) => {
      const fo = obj(f);
      const idx = obj(fo.index);
      const feat = arr(fo.features).map(obj).find((x) => x.$type === "app.bsky.richtext.facet#link");
      return { start: num(idx.byteStart), end: num(idx.byteEnd), uri: httpUrl(feat?.uri) };
    })
    .filter((l): l is { start: number; end: number; uri: string } => l.start !== undefined && l.end !== undefined && !!l.uri)
    .sort((a, b) => b.start - a.start);
  if (links.length === 0) return text;
  let buf = Buffer.from(text, "utf8");
  let lastStart = Infinity;
  for (const l of links) {
    if (l.start < 0 || l.end > buf.length || l.start >= l.end || l.end > lastStart) continue;
    const shown = buf.subarray(l.start, l.end).toString("utf8");
    // Only expand obviously-truncated display text, so a facet can't inject a different URL than it shows.
    const bareUri = l.uri.replace(/^https?:\/\//, "");
    const shownBare = shown.replace(/^https?:\/\//, "").replace(/(\.\.\.|…)$/, "");
    if (shown !== l.uri && bareUri.startsWith(shownBare) && shownBare.length > 0) {
      buf = Buffer.concat([buf.subarray(0, l.start), Buffer.from(l.uri, "utf8"), buf.subarray(l.end)]);
    }
    lastStart = l.start;
  }
  return buf.toString("utf8");
}

function mediaFromView(view: unknown): Media[] {
  const v = obj(view);
  switch (v.$type) {
    case "app.bsky.embed.images#view":
      return arr(v.images).flatMap((im): Media[] => {
        const i = obj(im);
        const url = httpUrl(i.fullsize);
        if (!url) return [];
        const ar = obj(i.aspectRatio);
        return [compact({ type: "image" as const, url, thumbUrl: httpUrl(i.thumb), alt: clean(str(i.alt), 5000), width: num(ar.width), height: num(ar.height) })];
      });
    case "app.bsky.embed.video#view": {
      // `url` is an HLS (.m3u8) playlist; Safari plays it natively, others need hls.js or link-out.
      const url = httpUrl(v.playlist);
      if (!url) return [];
      const ar = obj(v.aspectRatio);
      return [compact({ type: "video" as const, url, thumbUrl: httpUrl(v.thumbnail), alt: clean(str(v.alt), 5000), width: num(ar.width), height: num(ar.height) })];
    }
    case "app.bsky.embed.external#view": {
      const e = obj(v.external);
      const url = httpUrl(e.uri);
      if (!url) return [];
      return [compact({ type: "link" as const, url, title: clean(str(e.title), 1000), description: clean(str(e.description), 5000), thumbUrl: httpUrl(e.thumb) })];
    }
    default:
      return [];
  }
}

function quoteFromRecordView(rec: unknown, now: number): QuoteItem | undefined {
  const r = obj(rec);
  if (r.$type !== "app.bsky.embed.record#viewRecord") return undefined; // notFound / blocked / detached / feed generators…
  if (hasNoUnauthLabel(r.author)) return undefined;
  const uri = str(r.uri);
  const url = uri && postWebUrl(uri);
  if (!uri || !url) return undefined;
  const value = obj(r.value);
  const text = clean(expandLinks(str(value.text) ?? "", value.facets), 20_000);
  return compact({
    id: `bluesky:${uri}`,
    kind: "bluesky" as const,
    publishedAt: new Date(toPublished(value.createdAt, now, r.indexedAt)).toISOString(),
    url,
    author: author(r.author),
    text,
    media: arr(r.embeds).flatMap(mediaFromView),
  });
}

/** Pure: app.bsky.feed.getAuthorFeed response -> FeedItems. Skips replies, pins and opted-out authors. */
export function normalizeBlueskyFeed(raw: unknown, sourceId: string, now: number): FeedItem[] {
  const out: FeedItem[] = [];
  for (const entry of arr(obj(raw).feed)) {
    const e = obj(entry);
    const post = obj(e.post);
    const reason = obj(e.reason);
    const isRepost = reason.$type === "app.bsky.feed.defs#reasonRepost";
    if (e.reply !== undefined) continue; // replies (and reposts of replies) lack context
    if (reason.$type === "app.bsky.feed.defs#reasonPin") continue;
    if (reason.$type !== undefined && !isRepost) continue;
    if (hasNoUnauthLabel(post.author)) continue;
    if (isRepost && hasNoUnauthLabel(reason.by)) continue;

    const uri = str(post.uri);
    const url = uri && postWebUrl(uri);
    if (!uri || !url) continue;
    const record = obj(post.record);
    if (record.$type !== undefined && record.$type !== "app.bsky.feed.post") continue;

    const created = toPublished(record.createdAt, now, post.indexedAt);
    const indexed = toPublished(post.indexedAt, now, record.createdAt);
    // Repost appears in the feed when reposted; otherwise use the earlier of createdAt/indexedAt.
    const publishedAt = isRepost ? toPublished(reason.indexedAt, now, post.indexedAt) : Math.min(created, indexed);

    const embed = obj(post.embed);
    let media: Media[] = [];
    let quote: QuoteItem | undefined;
    if (embed.$type === "app.bsky.embed.record#view") {
      quote = quoteFromRecordView(embed.record, now);
    } else if (embed.$type === "app.bsky.embed.recordWithMedia#view") {
      media = mediaFromView(embed.media);
      quote = quoteFromRecordView(obj(embed.record).record, now);
    } else {
      media = mediaFromView(embed);
    }

    const repostUri = str(reason.uri);
    const byDid = str(obj(reason.by).did);
    const id = isRepost ? `bluesky:${repostUri ?? `repost/${byDid ?? "unknown"}/${uri}`}` : `bluesky:${uri}`;

    out.push(
      compact({
        id,
        sourceId,
        kind: "bluesky" as const,
        publishedAt: new Date(publishedAt).toISOString(),
        url,
        author: author(post.author),
        text: clean(expandLinks(str(record.text) ?? "", record.facets), 20_000),
        media,
        repostedBy: isRepost ? author(reason.by) : undefined,
        quote,
        kindData: compact({
          kind: "bluesky" as const,
          likeCount: num(post.likeCount),
          repostCount: num(post.repostCount),
          replyCount: num(post.replyCount),
        }),
      }),
    );
  }
  return out;
}

async function getJson(ctx: Parameters<Adapter["resolve"]>[1], url: string): Promise<Obj> {
  const res = await ctx.fetch(url, { accept: ["application/json"], maxBytes: 4 * 1024 * 1024 });
  return obj(JSON.parse(res.body));
}

export const blueskyAdapter: Adapter = {
  kind: "bluesky",
  ttlMs: 5 * 60_000,
  async resolve(input, ctx) {
    const actor = parseBlueskyInput(input);
    try {
      return profileToPreview(await getJson(ctx, `${APPVIEW}/app.bsky.actor.getProfile?actor=${encodeURIComponent(actor)}`));
    } catch (e) {
      if (e instanceof ResolveError) throw e;
      throw new ResolveError("Couldn't find that Bluesky account");
    }
  },
  async fetchItems(source, ctx) {
    const url = `${APPVIEW}/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(source.identifier)}&filter=posts_no_replies&limit=50`;
    return normalizeBlueskyFeed(await getJson(ctx, url), source.id, ctx.now());
  },
};
