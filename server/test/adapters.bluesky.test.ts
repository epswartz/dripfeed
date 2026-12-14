import { describe, expect, it } from "vitest";
import { blueskyAdapter, expandLinks, normalizeBlueskyFeed, parseBlueskyInput, profileToPreview } from "../src/adapters/bluesky.ts";
import { ResolveError } from "../src/adapters/util.ts";
import { assertValidItems, fakeFetch, fixture, fixtureJson } from "./helpers.ts";

const NOW = Date.parse("2026-12-14T00:00:00Z");

describe("bluesky: real-shaped author feed fixture", () => {
  const items = normalizeBlueskyFeed(fixtureJson("bluesky-author-feed.json"), "src1", NOW);
  it("skips the pinned post and keeps the rest", () => {
    expect(items.map((i) => i.id)).not.toContain("bluesky:at://did:plc:exampleauthor/app.bsky.feed.post/pinned");
    expect(items.length).toBe(8);
    assertValidItems(items);
  });
  it("maps images with alt, videos, external cards", () => {
    const img = items.find((i) => i.id.endsWith("/image-alt"))!;
    expect(img.media).toEqual([{ type: "image", url: "https://media.example.test/full/0.jpg", thumbUrl: "https://media.example.test/thumb/0.jpg", alt: "A described image" }]);
    const vid = items.find((i) => i.id.endsWith("/video"))!;
    expect(vid.media[0]).toMatchObject({ type: "video", url: "https://video.example.test/playlist.m3u8", width: 1280, height: 720, alt: "A described clip" });
    const link = items.find((i) => i.id.endsWith("/link"))!;
    expect(link.media[0]).toMatchObject({ type: "link", url: "https://example.com/story", title: "A story" });
  });
  it("builds web URLs, authors and counts", () => {
    const p = items.find((i) => i.id.endsWith("/facet"))!;
    expect(p.url).toBe("https://bsky.app/profile/did:plc:exampleauthor/post/facet");
    expect(p.author).toMatchObject({ name: "Example Person", handle: "@example.test" });
    expect(p.kindData).toMatchObject({ kind: "bluesky", replyCount: 2 });
  });
  it("maps a repost with a quote", () => {
    const rp = items.find((i) => i.repostedBy)!;
    expect(rp).toBeDefined();
    expect(rp.quote ?? rp.text).toBeDefined();
  });
});

describe("bluesky: edge cases", () => {
  const items = normalizeBlueskyFeed(fixtureJson("bluesky-edge-cases.json"), "src1", NOW);
  const byRkey = (r: string) => items.find((i) => i.url.endsWith(`/post/${r}`) && !i.repostedBy);

  it("skips replies", () => expect(byRkey("reply")).toBeUndefined());

  it("skips posts by authors labelled !no-unauthenticated, even when reposted", () => {
    expect(items.some((i) => i.author.handle === "@hidden.test")).toBe(false);
    expect(items.some((i) => i.url.includes("did:plc:hhhhhhhhhhhhhhhhhhhhhhhh"))).toBe(false);
  });

  it("drops a quote whose author is labelled !no-unauthenticated but keeps the post", () => {
    const p = byRkey("quote-hidden")!;
    expect(p).toBeDefined();
    expect(p.quote).toBeUndefined();
    expect(JSON.stringify(p)).not.toContain("secret");
  });

  it("drops blocked/not-found quotes", () => expect(byRkey("quote-blocked")!.quote).toBeUndefined());

  it("reposts are dated at repost time, with a unique id and attribution", () => {
    const rp = items.find((i) => i.repostedBy)!;
    expect(rp.id).toBe("bluesky:at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/app.bsky.feed.repost/rp1");
    expect(rp.publishedAt).toBe("2026-12-10T10:03:00.000Z");
    expect(rp.author.name).toBe("Bob");
    expect(rp.repostedBy).toMatchObject({ name: "Alice", handle: "@alice.test" });
  });

  it("recordWithMedia: images + quote (with external card), javascript: URLs dropped", () => {
    const p = byRkey("rwm")!;
    expect(p.media).toEqual([{ type: "image", url: "https://cdn.bsky.app/f.jpg", thumbUrl: "https://cdn.bsky.app/t.jpg", alt: "cat", width: 4, height: 3 }]);
    expect(p.quote).toMatchObject({ id: "bluesky:at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/app.bsky.feed.post/q1", text: "quoted text", author: { name: "Bob" } });
    expect(p.quote!.media[0]).toMatchObject({ type: "link", url: "https://news.example/story" });
  });

  it("clamps future-dated posts to indexedAt", () => {
    expect(byRkey("future")!.publishedAt).toBe("2026-12-10T10:09:00.000Z");
  });

  it("expands truncated link facets but never swaps in a different URL", () => {
    expect(byRkey("facet")!.text).toBe("read this: https://example.com/a-very-long-path/that/was/truncated ok");
    expect(byRkey("lying-facet")!.text).toBe("see example.com");
    expect(byRkey("plain")!.text).toBe("hello 🌍 world");
  });

  it("all items satisfy the contract", () => assertValidItems(items));
});

describe("bluesky: input + profile", () => {
  it("parses handles, DIDs and profile URLs", () => {
    expect(parseBlueskyInput("@Hank.bsky.social")).toBe("hank.bsky.social");
    expect(parseBlueskyInput("hank")).toBe("hank.bsky.social");
    expect(parseBlueskyInput("https://bsky.app/profile/did:plc:aaaaaaaaaaaaaaaaaaaaaaaa")).toBe("did:plc:aaaaaaaaaaaaaaaaaaaaaaaa");
    expect(() => parseBlueskyInput("not a handle!")).toThrow(ResolveError);
    expect(() => parseBlueskyInput("../../etc")).toThrow(ResolveError);
  });
  it("stores the DID as identifier", () => {
    expect(profileToPreview(fixtureJson("bluesky-profile.json"))).toEqual({
      kind: "bluesky",
      identifier: "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa",
      displayName: "Alice",
      avatarUrl: "https://cdn.bsky.app/img/avatar/a.jpg",
      homeUrl: "https://bsky.app/profile/did:plc:aaaaaaaaaaaaaaaaaaaaaaaa",
    });
  });
  it("refuses to follow !no-unauthenticated accounts", async () => {
    const fetch = fakeFetch({ "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile": { body: fixture("bluesky-profile-no-unauth.json"), contentType: "application/json" } });
    await expect(blueskyAdapter.resolve("hidden.test", { fetch, now: () => NOW })).rejects.toThrow(/logged-out/);
  });
  it("fetches getAuthorFeed by DID without replies", async () => {
    const fetch = fakeFetch({ "https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed": { body: fixture("bluesky-edge-cases.json"), contentType: "application/json" } });
    const items = await blueskyAdapter.fetchItems({ id: "s", kind: "bluesky", identifier: "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa", displayName: "A" }, { fetch, now: () => NOW });
    expect(fetch.calls[0]).toContain("actor=did%3Aplc%3Aaaaaaaaaaaaaaaaaaaaaaaaa");
    expect(fetch.calls[0]).toContain("filter=posts_no_replies");
    expect(items.length).toBeGreaterThan(0);
  });
  it("expandLinks ignores out-of-range facets", () => {
    expect(expandLinks("short", [{ index: { byteStart: 2, byteEnd: 999 }, features: [{ $type: "app.bsky.richtext.facet#link", uri: "https://x.example" }] }])).toBe("short");
  });
});
