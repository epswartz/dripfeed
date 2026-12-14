import { createHash } from "node:crypto";
import { parseFeed } from "feedsmith";
import { Parser } from "htmlparser2";
import type { Author, FeedItem, Media, SourcePreview } from "../../../shared/types.ts";
import type { Adapter, AdapterContext } from "./types.ts";
import { arr, clean, compact, firstImage, htmlToText, httpUrl, obj, plainTitle, ResolveError, str, toPublished, type Obj } from "./util.ts";

const FEED_TYPES = [
  "application/rss+xml",
  "application/atom+xml",
  "application/rdf+xml",
  "application/xml",
  "text/xml",
  "application/feed+json",
  "application/json",
  "text/plain", // a surprising number of feeds are served like this
];
const MAX_FEED_BYTES = 5 * 1024 * 1024;

/** Format-agnostic view of one entry, before normalization. */
interface RawEntry {
  guid?: string;
  link?: string;
  title?: string;
  titleIsHtml?: boolean;
  html?: string; // content or summary, HTML
  text?: string; // plain text content (JSON Feed content_text)
  date?: unknown;
  date2?: unknown;
  author?: string;
  image?: string;
}

interface RawFeed {
  title?: string;
  link?: string;
  icon?: string;
  entries: RawEntry[];
}

const first = <T>(x: unknown): T | undefined => arr(x)[0] as T | undefined;

function imageFromMedia(media: Obj): string | undefined {
  const thumb = str(obj(first(media.thumbnails)).url);
  if (thumb) return thumb;
  const content = arr(media.contents).map(obj).find((c) => str(c.medium) === "image" || /^image\//.test(str(c.type) ?? ""));
  if (content) return str(content.url);
  const group = obj(first(media.groups));
  return str(obj(first(group.thumbnails)).url);
}

/** Pure: feed text -> format-agnostic RawFeed. Throws on unrecognized input. */
export function readFeed(body: string): RawFeed {
  const parsed = parseFeed(body);
  const f = obj(parsed.feed);
  switch (parsed.format) {
    case "rss":
    case "rdf": {
      return {
        title: str(f.title),
        link: str(f.link),
        icon: str(obj(f.image).url),
        entries: arr(f.items).map(obj).map((i) => {
          const enclosure = arr(i.enclosures).map(obj).find((e) => /^image\//.test(str(e.type) ?? ""));
          const guid = obj(i.guid);
          return {
            guid: str(guid.value) ?? str(obj(i.rdf).about),
            link: str(i.link) ?? (guid.isPermaLink !== false ? str(guid.value) : undefined),
            title: str(i.title),
            html: str(obj(i.content).encoded) ?? str(i.description),
            date: i.pubDate ?? first(obj(i.dc).dates),
            author: str(first<string>(obj(i.dc).creators)) ?? str(obj(first(i.authors)).name) ?? (typeof first(i.authors) === "string" ? (first(i.authors) as string) : undefined),
            image: imageFromMedia(obj(i.media)) ?? str(enclosure?.url),
          };
        }),
      };
    }
    case "atom": {
      const alt = (links: unknown) => {
        const ls = arr(links).map(obj);
        return str((ls.find((l) => !l.rel || l.rel === "alternate") ?? ls[0])?.href);
      };
      const title = obj(f.title);
      return {
        title: title.type === "html" || title.type === "xhtml" ? htmlToText(str(title.value), 200) : str(title.value),
        link: alt(f.links),
        icon: str(f.icon) ?? str(f.logo),
        entries: arr(f.entries).map(obj).map((e) => {
          const t = obj(e.title);
          const content = obj(e.content);
          const summary = obj(e.summary);
          const isHtml = (o: Obj) => o.type === "html" || o.type === "xhtml";
          const pick = str(content.value) ? content : summary;
          const value = str(pick.value);
          return {
            guid: str(e.id),
            link: alt(e.links),
            title: str(t.value),
            titleIsHtml: isHtml(t),
            ...(isHtml(pick) || pick.type === undefined ? { html: value } : { text: value }),
            date: e.published,
            date2: e.updated,
            author: str(obj(first(e.authors)).name),
            image: imageFromMedia(obj(e.media)),
          };
        }),
      };
    }
    case "json": {
      return {
        title: str(f.title),
        link: str(f.home_page_url),
        icon: str(f.icon) ?? str(f.favicon),
        entries: arr(f.items).map(obj).map((i) => ({
          guid: str(i.id),
          link: str(i.url) ?? str(i.external_url),
          title: str(i.title),
          html: str(i.content_html) ?? (str(i.content_text) ? undefined : str(i.summary)),
          text: str(i.content_text),
          date: i.date_published,
          date2: i.date_modified,
          author: str(obj(first(i.authors)).name) ?? str(obj(i.author).name),
          image: str(i.image) ?? str(i.banner_image),
        })),
      };
    }
    default:
      throw new Error("unrecognized feed format");
  }
}

const hash = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 32);

/** Pure: feed body -> FeedItems. `feedUrl` is the canonical identifier and the base for relative links. */
export function normalizeRssFeed(body: string, feedUrl: string, sourceId: string, now: number): FeedItem[] {
  const feed = readFeed(body);
  const feedTitle = plainTitle(feed.title, 200);
  const home = httpUrl(feed.link, feedUrl) ?? new URL(feedUrl).origin;
  const out: FeedItem[] = [];
  for (const e of feed.entries.slice(0, 100)) {
    const url = httpUrl(e.link, feedUrl);
    if (!url) continue; // dripfeed always links out; an item with no http(s) link is unusable
    const key = e.guid ?? url;
    const text = e.html !== undefined ? htmlToText(e.html, 4000) : clean(e.text, 4000);
    const img = e.image ? { url: httpUrl(e.image, url) } : firstImage(e.html, url);
    const media: Media[] = img?.url ? [compact({ type: "image" as const, url: img.url, alt: "alt" in img ? (img.alt as string | undefined) : undefined })] : [];
    const author: Author = compact({ name: clean(e.author, 200) ?? feedTitle ?? new URL(feedUrl).hostname, url: home });
    out.push(
      compact({
        id: `rss:${hash(`${feedUrl}\n${key}`)}`,
        sourceId,
        kind: "rss" as const,
        publishedAt: new Date(toPublished(e.date, now, e.date2)).toISOString(),
        url,
        author,
        title: e.titleIsHtml ? htmlToText(e.title, 500) : plainTitle(e.title, 500),
        text,
        media,
        kindData: compact({ kind: "rss" as const, feedTitle }),
      }),
    );
  }
  return out;
}

/** Pure: find <link rel="alternate" type="application/rss+xml|atom+xml|feed+json"> in an HTML page. */
export function discoverFeedLink(html: string, base: string): string | undefined {
  let found: string | undefined;
  const parser = new Parser({
    onopentag(name, a) {
      if (found || name !== "link") return;
      const rel = (a.rel ?? "").toLowerCase().split(/\s+/);
      const type = (a.type ?? "").toLowerCase();
      if (rel.includes("alternate") && /^application\/(rss|atom|feed)\+(xml|json)$/.test(type)) found = httpUrl(a.href, base);
    },
  });
  parser.write(html.slice(0, 1_000_000));
  parser.end();
  return found;
}

function isHtml(contentType: string, body: string) {
  return contentType.startsWith("text/html") || /^\s*(<!doctype html|<html)/i.test(body.slice(0, 512));
}

async function fetchFeed(ctx: AdapterContext, url: string) {
  return ctx.fetch(url, { accept: [...FEED_TYPES, "text/html"], maxBytes: MAX_FEED_BYTES, timeoutMs: 10_000 });
}

export const rssAdapter: Adapter = {
  kind: "rss",
  ttlMs: 20 * 60_000,
  async resolve(input, ctx): Promise<SourcePreview> {
    const raw = input.trim();
    // Any explicit scheme other than http(s) (file:, javascript:, data:, gopher:…) is refused outright.
    // "host:8080/feed" is not a scheme (a digit follows the colon).
    if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(raw) && !/^https?:\/\//i.test(raw)) throw new ResolveError("Only http(s) feed URLs are allowed");
    const url = httpUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!url) throw new ResolveError("Enter an http(s) feed or website URL");
    let res;
    try {
      res = await fetchFeed(ctx, url);
      if (isHtml(res.contentType, res.body)) {
        const alt = discoverFeedLink(res.body, res.url);
        if (!alt) throw new ResolveError("No RSS/Atom feed found on that page");
        res = await fetchFeed(ctx, alt);
        if (isHtml(res.contentType, res.body)) throw new ResolveError("That link isn't a feed");
      }
    } catch (e) {
      if (e instanceof ResolveError) throw e;
      const code = (e as { code?: string }).code;
      throw new ResolveError(code === "blocked" || code === "bad_url" ? "That address isn't allowed" : "Couldn't fetch that feed");
    }
    let feed: RawFeed;
    try {
      feed = readFeed(res.body);
    } catch {
      throw new ResolveError("That URL isn't a valid RSS/Atom/JSON feed");
    }
    const finalUrl = res.url;
    return compact({
      kind: "rss" as const,
      identifier: finalUrl,
      displayName: plainTitle(feed.title, 200) ?? new URL(finalUrl).hostname,
      avatarUrl: httpUrl(feed.icon, finalUrl),
      homeUrl: httpUrl(feed.link, finalUrl) ?? new URL(finalUrl).origin,
    });
  },
  async fetchItems(source, ctx) {
    const res = await ctx.fetch(source.identifier, { accept: FEED_TYPES, maxBytes: MAX_FEED_BYTES, timeoutMs: 10_000 });
    return normalizeRssFeed(res.body, source.identifier, source.id, ctx.now());
  },
};
