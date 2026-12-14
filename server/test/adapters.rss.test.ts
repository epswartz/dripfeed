import { describe, expect, it } from "vitest";
import { discoverFeedLink, normalizeRssFeed, rssAdapter } from "../src/adapters/rss.ts";
import { allStrings, assertValidItems, fakeFetch, fixture } from "./helpers.ts";

const NOW = Date.parse("2026-12-14T00:00:00Z");

describe("rss/atom/json feeds", () => {
  it("normalizes a real RSS 2.0 feed", () => {
    const items = normalizeRssFeed(fixture("rss-techcrunch.xml"), "https://techcrunch.com/feed/", "s", NOW);
    expect(items.length).toBe(20);
    assertValidItems(items);
    expect(items.every((i) => i.id.startsWith("rss:") && i.text === undefined || !/<[a-z]/i.test(i.text ?? ""))).toBe(true);
    expect(items[0]!.kindData).toMatchObject({ kind: "rss", feedTitle: "TechCrunch" });
  });

  const hostile = normalizeRssFeed(fixture("rss-hostile.xml"), "https://blog.example/feed.xml", "s", NOW);

  it("strips all HTML and drops scripts/styles/iframes", () => {
    const p = hostile[0]!;
    expect(p.text).toBe("Hello world\n\nclick\n\ntail");
    expect(p.title).toBe("XSS title");
    for (const s of allStrings(hostile)) {
      expect(s).not.toMatch(/<\s*(script|img|iframe|style|a|p|b)\b/i);
      expect(s).not.toMatch(/^javascript:|^data:/i);
    }
  });

  it("resolves relative links and picks the first real image (skipping tracking pixels)", () => {
    const p = hostile[0]!;
    expect(p.url).toBe("https://blog.example/posts/1");
    expect(p.media).toEqual([{ type: "image", url: "https://blog.example/images/hero.jpg", alt: "Hero" }]);
    expect(p.author).toMatchObject({ name: "Mallory" });
    expect(p.kindData).toMatchObject({ feedTitle: "Hostile Blog" });
  });

  it("drops items whose link is not http(s); ignores data: images; dateless items get fetch time", () => {
    expect(hostile.map((i) => i.url)).toEqual(["https://blog.example/posts/1", "https://blog.example/posts/3"]);
    const p3 = hostile[1]!;
    expect(p3.media).toEqual([]);
    expect(p3.text).toBe("plain & simple");
    expect(p3.publishedAt).toBe(new Date(NOW).toISOString());
  });

  it("ids are stable and scoped to the feed URL", () => {
    const again = normalizeRssFeed(fixture("rss-hostile.xml"), "https://blog.example/feed.xml", "s", NOW + 1000);
    expect(again.map((i) => i.id)).toEqual(hostile.map((i) => i.id));
    const other = normalizeRssFeed(fixture("rss-hostile.xml"), "https://mirror.example/feed.xml", "s", NOW);
    expect(other[0]!.id).not.toBe(hostile[0]!.id);
  });

  it("normalizes Atom", () => {
    const [e] = normalizeRssFeed(fixture("atom-sample.xml"), "https://atom.example/feed.xml", "s", NOW);
    expect(e).toMatchObject({
      url: "https://atom.example/2026/first",
      title: "First entry",
      text: "Full content",
      publishedAt: "2026-12-09T18:30:02.000Z",
      author: { name: "Eve" },
      media: [{ type: "image", url: "https://atom.example/2026/img/a.png", alt: "A" }],
      kindData: { kind: "rss", feedTitle: "Atom & Eve" },
    });
  });

  it("normalizes JSON Feed", () => {
    const [e] = normalizeRssFeed(fixture("jsonfeed.json"), "https://json.example/feed.json", "s", NOW);
    expect(e).toMatchObject({ title: "Hello", text: "Hi there", media: [{ type: "image", url: "https://json.example/1.png" }], author: { name: "Jay" } });
  });

  it("discovers the feed from an HTML page during resolve", async () => {
    expect(discoverFeedLink(fixture("blog-page.html"), "https://atom.example/")).toBe("https://atom.example/feed.xml");
    const fetch = fakeFetch({
      "https://atom.example/feed.xml": { body: fixture("atom-sample.xml"), contentType: "application/atom+xml" },
      "https://atom.example/": { body: fixture("blog-page.html"), contentType: "text/html; charset=utf-8" },
    });
    const p = await rssAdapter.resolve("atom.example/", { fetch, now: () => NOW });
    expect(p).toEqual({ kind: "rss", identifier: "https://atom.example/feed.xml", displayName: "Atom & Eve", avatarUrl: "https://atom.example/favicon.png", homeUrl: "https://atom.example/" });
  });

  it("rejects non-feeds and non-http inputs", async () => {
    const fetch = fakeFetch({ "https://x.example/": { body: "<html><body>no feed</body></html>", contentType: "text/html" } });
    await expect(rssAdapter.resolve("https://x.example/", { fetch, now: () => NOW })).rejects.toThrow(/No RSS/);
    await expect(rssAdapter.resolve("file:///etc/passwd", { fetch, now: () => NOW })).rejects.toThrow();
    await expect(rssAdapter.resolve("javascript:alert(1)", { fetch, now: () => NOW })).rejects.toThrow();
  });
});
