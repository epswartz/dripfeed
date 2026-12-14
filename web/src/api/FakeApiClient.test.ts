import { describe, expect, it } from "vitest";
import { FakeApiClient, resolveFake } from "./FakeApiClient";

describe("FakeApiClient", () => {
  const api = () => new FakeApiClient({ latencyMs: 0, rebaseNewestAgoMs: null, preRead: 0 });

  it("serves the feed oldest-first and advances per-source watermarks", async () => {
    const c = api();
    const first = await c.getFeed(50);
    const times = first.items.map((i) => Date.parse(i.publishedAt));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(first.errors.length).toBeGreaterThan(0); // simulated failing source

    const target = first.items[3]!;
    await c.markRead(target.id);
    const second = await c.getFeed(50);
    expect(second.items.find((i) => i.id === target.id)).toBeUndefined();
    // Items from OTHER sources older than target stay unread (per-source watermark).
    const otherOlder = first.items.slice(0, 3).filter((i) => i.sourceId !== target.sourceId);
    for (const o of otherOlder) expect(second.items.some((i) => i.id === o.id)).toBe(true);
    expect(second.history.map((i) => i.id)).toContain(target.id);
  });

  it("respects scrollback in history", async () => {
    const c = api();
    const { items } = await c.getFeed(50);
    for (const it of items.slice(0, 10)) await c.markRead(it.id);
    await c.updateSettings({ scrollback: 2 });
    expect((await c.getFeed()).history).toHaveLength(2);
  });

  it("resolves inputs per kind and rejects bad ones", () => {
    expect(resolveFake("reddit", "r/Rust").identifier).toBe("rust");
    expect(resolveFake("bluesky", "@alice.bsky.social").homeUrl).toBe("https://bsky.app/profile/alice.bsky.social");
    expect(() => resolveFake("rss", "http://insecure.test/feed")).toThrow();
    expect(() => resolveFake("rss", "javascript:alert(1)")).toThrow();
  });
});
