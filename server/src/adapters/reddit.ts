import { decodeHTML } from "entities";
import { parseFeed } from "feedsmith";
import type { FeedItem, Media, SourcePreview } from "../../../shared/types.ts";
import type { Adapter, AdapterContext } from "./types.ts";
import { arr, clean, compact, firstImage, htmlToText, httpUrl, isObj, markdownToText, num, obj, ResolveError, str, toPublished, type Obj } from "./util.ts";

const SUB_RE = /^[A-Za-z0-9][A-Za-z0-9_]{1,20}$/;
type QuoteItem = NonNullable<FeedItem["quote"]>;

export function parseSubredditInput(input: string): string {
  let s = input.trim();
  const m = /^(?:https?:\/\/)?(?:(?:www|old|new|np)\.)?reddit\.com\/r\/([^/?#]+)/i.exec(s);
  if (m) s = m[1]!;
  s = s.replace(/^\/?r\//i, "");
  if (!SUB_RE.test(s)) throw new ResolveError("not a valid subreddit name");
  return s.toLowerCase();
}

/** Reddit JSON HTML-escapes &, <, > in strings (incl. URLs). */
const unescape = (s: string | undefined) => (s === undefined ? undefined : decodeHTML(s));
const rurl = (s: unknown) => httpUrl(unescape(str(s)));

function redditMedia(d: Obj): Media[] {
  const preview = obj(arr(obj(d.preview).images)[0]);
  const previewSrc = obj(preview.source);
  const thumbUrl = rurl(previewSrc.url) ?? rurl(d.thumbnail);
  if (d.is_gallery === true) {
    const meta = obj(d.media_metadata);
    return arr(obj(d.gallery_data).items).flatMap((it): Media[] => {
      const m = obj(meta[str(obj(it).media_id) ?? ""]);
      const s = obj(m.s);
      const url = rurl(s.u) ?? rurl(s.gif);
      if (!url || m.status === "failed") return [];
      return [compact({ type: "image" as const, url, alt: clean(unescape(str(obj(it).caption)), 1000), width: num(s.x), height: num(s.y) })];
    });
  }
  const video = obj(obj(d.secure_media ?? d.media).reddit_video);
  if (d.is_video === true && isObj(video)) {
    const url = rurl(video.fallback_url);
    if (url) return [compact({ type: "video" as const, url, thumbUrl, width: num(video.width), height: num(video.height), durationSec: num(video.duration) })];
  }
  const dest = rurl(d.url_overridden_by_dest ?? d.url);
  if (d.post_hint === "image" && dest) {
    return [compact({ type: "image" as const, url: dest, thumbUrl, width: num(previewSrc.width), height: num(previewSrc.height) })];
  }
  if (d.is_self !== true && dest && !/^https?:\/\/(www\.)?reddit\.com\//.test(dest)) {
    return [compact({ type: "link" as const, url: dest, title: clean(str(d.domain), 200), thumbUrl })];
  }
  return [];
}

function redditPost(d: Obj, now: number): QuoteItem | undefined {
  const name = str(d.name);
  const permalink = str(d.permalink);
  if (!name || !/^t3_[a-z0-9]+$/.test(name) || !permalink?.startsWith("/r/")) return undefined;
  const author = str(d.author);
  return compact({
    id: `reddit:${name}`,
    kind: "reddit" as const,
    publishedAt: new Date(toPublished(typeof d.created_utc === "number" ? d.created_utc * 1000 : undefined, now)).toISOString(),
    url: `https://www.reddit.com${permalink}`,
    author: compact({
      name: author ? `u/${author}` : "[deleted]",
      url: author && author !== "[deleted]" ? `https://www.reddit.com/user/${encodeURIComponent(author)}` : undefined,
    }),
    title: clean(unescape(str(d.title)), 500),
    text: markdownToText(unescape(str(d.selftext))),
    media: redditMedia(d),
  });
}

/** Pure: /r/{sub}/new.json listing -> FeedItems. */
export function normalizeRedditListing(raw: unknown, sourceId: string, now: number): FeedItem[] {
  const out: FeedItem[] = [];
  for (const child of arr(obj(obj(raw).data).children)) {
    const c = obj(child);
    if (c.kind !== "t3") continue;
    const d = obj(c.data);
    const base = redditPost(d, now);
    if (!base) continue;
    const parent = obj(arr(d.crosspost_parent_list)[0]);
    const quote = Object.keys(parent).length ? redditPost(parent, now) : undefined;
    out.push(
      compact({
        ...base,
        sourceId,
        quote,
        kindData: compact({
          kind: "reddit" as const,
          subreddit: str(d.subreddit) ?? "",
          score: num(d.score),
          commentCount: num(d.num_comments),
          flair: clean(unescape(str(d.link_flair_text)), 200),
          nsfw: typeof d.over_18 === "boolean" ? d.over_18 : undefined,
          spoiler: typeof d.spoiler === "boolean" ? d.spoiler : undefined,
        }),
      }),
    );
  }
  return out;
}

/** Pure: /r/{sub}/new/.rss (Atom) -> FeedItems. Fallback when .json is refused. */
export function normalizeRedditAtom(xml: string, sourceId: string, subreddit: string, now: number): FeedItem[] {
  const parsed = parseFeed(xml);
  if (parsed.format !== "atom") throw new Error("Reddit feed was not Atom");
  const out: FeedItem[] = [];
  for (const e of arr(parsed.feed.entries).map(obj)) {
    const id = str(e.id);
    const link = httpUrl(str(obj(arr(e.links)[0]).href));
    if (!id || !/^t3_[a-z0-9]+$/.test(id) || !link) continue;
    const html = str(obj(e.content).value);
    const text = htmlToText(html, 10_000)
      ?.split("\n")
      .filter((l) => !/^\s*submitted by\b/i.test(l) && !/^\s*\[link\]\s*\[comments\]\s*$/i.test(l))
      .join("\n");
    const img = firstImage(html, link);
    const authorName = str(obj(arr(e.authors)[0]).name)?.replace(/^\/u\//, "");
    out.push(
      compact({
        id: `reddit:${id}`,
        sourceId,
        kind: "reddit" as const,
        publishedAt: new Date(toPublished(e.published, now, e.updated)).toISOString(),
        url: link,
        author: compact({ name: authorName ? `u/${authorName}` : "reddit", url: authorName ? `https://www.reddit.com/user/${encodeURIComponent(authorName)}` : undefined }),
        title: clean(str(obj(e.title).value), 500),
        text: clean(text, 10_000),
        media: img ? [{ type: "image" as const, url: img.url }] : [],
        kindData: { kind: "reddit" as const, subreddit },
      }),
    );
  }
  return out;
}

export function createRedditAdapter(contact: string): Adapter {
  // Reddit requires a unique, descriptive UA: <platform>:<app id>:<version> (by …)
  const headers = { "user-agent": `web:dripfeed:3.0 (+${contact})` };
  const json = (ctx: AdapterContext, url: string) =>
    ctx.fetch(url, { accept: ["application/json"], maxBytes: 4 * 1024 * 1024, headers }).then((r) => JSON.parse(r.body) as unknown);

  return {
    kind: "reddit",
    ttlMs: 15 * 60_000,
    async resolve(input, ctx): Promise<SourcePreview> {
      const name = parseSubredditInput(input);
      let about: Obj;
      try {
        about = obj(obj(await json(ctx, `https://www.reddit.com/r/${name}/about.json`)).data);
      } catch {
        throw new ResolveError("Couldn't reach that subreddit");
      }
      const canonical = str(about.display_name);
      if (!canonical || canonical.toLowerCase() !== name) throw new ResolveError("Subreddit not found");
      return compact({
        kind: "reddit" as const,
        identifier: name,
        displayName: `r/${canonical}`,
        avatarUrl: rurl(about.community_icon) ?? rurl(about.icon_img),
        homeUrl: `https://www.reddit.com/r/${canonical}/`,
      });
    },
    async fetchItems(source, ctx) {
      const now = ctx.now();
      try {
        return normalizeRedditListing(await json(ctx, `https://www.reddit.com/r/${source.identifier}/new.json?limit=50&raw_json=0`), source.id, now);
      } catch (jsonErr) {
        try {
          const res = await ctx.fetch(`https://www.reddit.com/r/${source.identifier}/new/.rss`, {
            accept: ["application/atom+xml", "application/xml", "text/xml"],
            maxBytes: 4 * 1024 * 1024,
            headers,
          });
          return normalizeRedditAtom(res.body, source.id, source.identifier, now);
        } catch {
          throw jsonErr;
        }
      }
    },
  };
}
