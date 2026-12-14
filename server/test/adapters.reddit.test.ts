import { describe, expect, it } from "vitest";
import { createRedditAdapter, normalizeRedditAtom, normalizeRedditListing, parseSubredditInput } from "../src/adapters/reddit.ts";
import { ResolveError } from "../src/adapters/util.ts";
import { allStrings, assertValidItems, fakeFetch, fixture, fixtureJson } from "./helpers.ts";

const NOW = Date.parse("2026-12-14T00:00:00Z");

describe("reddit", () => {
  it("normalizes a real listing", () => {
    const items = normalizeRedditListing(fixtureJson("reddit-new.json"), "s", NOW);
    expect(items.length).toBe(26);
    assertValidItems(items);
    const img = items.find((i) => i.media[0]?.type === "image")!;
    expect(img.url).toMatch(/^https:\/\/www\.reddit\.com\/r\/funny\/comments\//);
    expect(img.kindData).toMatchObject({ kind: "reddit", subreddit: "funny" });
  });

  const items = normalizeRedditListing(fixtureJson("reddit-edge-cases.json"), "s", NOW);
  const get = (n: string) => items.find((i) => i.id === `reddit:t3_${n}`)!;

  it("decodes entities to plain text (rendered as text, so <script> is inert)", () => {
    expect(get("self1").title).toBe("Rust & you: <script>alert(1)</script>");
    expect(get("self1").text).toBe("Body with markdown & entities");
    expect(get("self1").kindData).toMatchObject({ flair: "Discussion", score: 10, commentCount: 2, nsfw: false });
  });

  it("Markdown selftext becomes plain text; raw HTML stays inert text; links keep their URL", async () => {
    const { markdownToText } = await import("../src/adapters/util.ts");
    expect(markdownToText("**bold** and ~~gone~~ and *it*\n\n# Heading\n\n- one\n- two")).toBe("bold and gone and it\n\nHeading\n\n * one\n * two");
    expect(markdownToText("see [the docs](https://docs.rs/x) now")).toBe("see the docs (https://docs.rs/x) now");
    expect(markdownToText("<script>alert(1)</script> hi")).toBe("<script>alert(1)</script> hi");
    expect(markdownToText("[x](javascript:alert(1))")).not.toMatch(/javascript:/);
  });

  it("galleries, videos, crossposts", () => {
    expect(get("gal1").media).toEqual([
      { type: "image", url: "https://preview.redd.it/m1.jpg?width=640&s=abc", alt: "first", width: 640, height: 480 },
      { type: "image", url: "https://preview.redd.it/m2.jpg?width=10&s=def", width: 10, height: 10 },
    ]);
    expect(get("vid1").media[0]).toMatchObject({ type: "video", url: "https://v.redd.it/vid1/DASH_720.mp4?source=fallback", durationSec: 12, thumbUrl: "https://external-preview.redd.it/p.jpg?auto=webp&s=1" });
    const xp = get("xp1");
    expect(xp.quote).toMatchObject({ id: "reddit:t3_orig", title: "original", url: "https://www.reddit.com/r/programming/comments/orig/o/" });
    expect(xp.quote!.media[0]).toMatchObject({ type: "link", url: "https://blog.example/post" });
    expect(xp.kindData).toMatchObject({ nsfw: true, spoiler: true });
  });

  it("drops javascript: URLs and non-post children", () => {
    expect(get("link1").media).toEqual([]);
    expect(allStrings(items).some((s) => s.startsWith("javascript:"))).toBe(false);
    expect(items.length).toBe(5);
    assertValidItems(items);
  });

  it("normalizes the Atom (.rss) fallback to plain text", () => {
    const [it0] = normalizeRedditAtom(fixture("reddit-new.rss"), "s", "rust", NOW);
    expect(it0).toMatchObject({ id: "reddit:t3_abc", title: "Hello thread", text: "Hello & welcome", author: { name: "u/ferris" }, media: [{ type: "image", url: "https://i.redd.it/x.jpg" }] });
    expect(JSON.stringify(it0)).not.toMatch(/onerror|<img|submitted by/);
  });

  it("parses subreddit input", () => {
    expect(parseSubredditInput("r/Rust")).toBe("rust");
    expect(parseSubredditInput("/r/rust")).toBe("rust");
    expect(parseSubredditInput("https://old.reddit.com/r/rust/top")).toBe("rust");
    expect(() => parseSubredditInput("r/../../x")).toThrow(ResolveError);
  });

  it("sends a descriptive User-Agent and falls back to .rss when .json is refused", async () => {
    const seen: Record<string, string | undefined> = {};
    const base = fakeFetch({ "https://www.reddit.com/r/rust/new/.rss": { body: fixture("reddit-new.rss"), contentType: "application/atom+xml" }, "https://www.reddit.com/r/rust/new.json": { status: 403 } });
    const fetch = Object.assign(async (u: string, o?: Parameters<typeof base>[1]) => {
      seen[u] = o?.headers?.["user-agent"];
      return base(u, o);
    }, {});
    const items = await createRedditAdapter("https://example.org").fetchItems({ id: "s", kind: "reddit", identifier: "rust", displayName: "r/rust" }, { fetch, now: () => NOW });
    expect(items).toHaveLength(1);
    expect(Object.values(seen).every((ua) => ua === "web:dripfeed:3.0 (+https://example.org)")).toBe(true);
  });
});
