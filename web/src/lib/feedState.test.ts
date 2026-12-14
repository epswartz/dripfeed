import { describe, expect, it } from "vitest";
import type { FeedItem, FeedResponse } from "@shared/types";
import { clampScrollback, initFeedState, isCaughtUp, markReadThrough, mergeFeedResponse, setScrollback } from "./feedState";

const item = (n: number, sourceId = "s1"): FeedItem => ({
  id: `rss:${n}`,
  sourceId,
  kind: "rss",
  publishedAt: new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString(),
  url: `https://example.com/${n}`,
  author: { name: "x" },
  media: [],
});
const res = (items: FeedItem[], history: FeedItem[] = [], caughtUp = false): FeedResponse => ({ items, history, caughtUp, errors: [] });
const ids = (xs: FeedItem[]) => xs.map((i) => i.id);

describe("feed scrollback", () => {
  it("keeps only the last N history items on init", () => {
    const s = initFeedState(res([item(10)], [1, 2, 3, 4, 5, 6, 7].map((n) => item(n))), 5);
    expect(ids(s.history)).toEqual(ids([3, 4, 5, 6, 7].map((n) => item(n))));
    expect(ids(s.queue)).toEqual(["rss:10"]);
  });

  it("sorts unread oldest-first regardless of server order", () => {
    const s = initFeedState(res([item(3), item(1, "s2"), item(2)]), 5);
    expect(ids(s.queue)).toEqual(["rss:1", "rss:2", "rss:3"]);
  });

  it("reading moves the item (and everything before it) into history, trimmed to N", () => {
    let s = initFeedState(res([4, 5, 6, 7].map((n) => item(n)), [1, 2, 3].map((n) => item(n))), 3);
    const r = markReadThrough(s, "rss:5");
    expect(ids(r.newlyRead)).toEqual(["rss:4", "rss:5"]);
    s = r.state;
    expect(ids(s.history)).toEqual(["rss:3", "rss:4", "rss:5"]);
    expect(ids(s.queue)).toEqual(["rss:6", "rss:7"]);
  });

  it("is a no-op for items not in the queue (e.g. already-read history)", () => {
    const s = initFeedState(res([item(2)], [item(1)]), 5);
    const r = markReadThrough(s, "rss:1");
    expect(r.state).toBe(s);
    expect(r.newlyRead).toEqual([]);
  });

  it("scrollback 0 means no history at all", () => {
    const s = initFeedState(res([item(2), item(3)], [item(1)]), 0);
    expect(s.history).toEqual([]);
    expect(markReadThrough(s, "rss:2").state.history).toEqual([]);
  });

  it("shrinking scrollback trims history immediately; growing it doesn't invent items", () => {
    const s = initFeedState(res([], [1, 2, 3, 4, 5].map((n) => item(n))), 5);
    expect(ids(setScrollback(s, 2).history)).toEqual(["rss:4", "rss:5"]);
    expect(setScrollback(setScrollback(s, 2), 10).history).toHaveLength(2);
  });

  it("clamps silly scrollback values", () => {
    expect(clampScrollback(-3)).toBe(0);
    expect(clampScrollback(2.7)).toBe(2);
    expect(clampScrollback(1e9)).toBe(100);
    expect(clampScrollback(Number.NaN)).toBe(5);
  });

  it("merging a later page never resurrects locally-read items and dedupes", () => {
    let s = initFeedState(res([item(1), item(2)]), 5);
    const r = markReadThrough(s, "rss:1");
    s = r.state;
    // Server hasn't processed the read yet and returns rss:1 again, plus new items.
    s = mergeFeedResponse(s, res([item(1), item(2), item(3)], [], true), new Set(["rss:1"]));
    expect(ids(s.queue)).toEqual(["rss:2", "rss:3"]);
    expect(s.serverCaughtUp).toBe(true);
  });

  it("is caught up only when the queue is empty and the server says so", () => {
    let s = initFeedState(res([item(1)], [], true), 5);
    expect(isCaughtUp(s)).toBe(false);
    s = markReadThrough(s, "rss:1").state;
    expect(isCaughtUp(s)).toBe(true);
    expect(isCaughtUp(initFeedState(res([], [], false), 5))).toBe(false);
  });
});
