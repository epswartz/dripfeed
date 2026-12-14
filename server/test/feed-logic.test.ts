import { describe, expect, it } from "vitest";
import type { FeedItem } from "../../shared/types.ts";
import { advanceWatermark, assignSortKeys, buildFeed, initialWatermark, INITIAL_BACKFILL_MS, type StoredItem, type Watermark } from "../src/feed/logic.ts";

const T0 = Date.parse("2026-12-10T00:00:00Z");
const H = 3600_000;
const item = (sourceId: string, id: string, at: number): StoredItem => ({
  sourceId,
  id,
  sortAt: at,
  item: { id, sourceId, kind: "rss", publishedAt: new Date(at).toISOString(), url: `https://x.example/${id}`, author: { name: "a" }, media: [] } as FeedItem,
});
const wm = (readAt: number, readId = ""): Watermark => ({ readAt, readId });

describe("buildFeed", () => {
  const items = [item("A", "a1", T0 + 1 * H), item("B", "b1", T0 + 2 * H), item("A", "a2", T0 + 3 * H), item("B", "b2", T0 + 4 * H), item("C", "c1", T0 + 5 * H)];

  it("merges sources oldest-unread-first, respecting per-source watermarks", () => {
    const f = buildFeed(items, new Map([["A", wm(T0 + 1 * H, "a1")], ["B", wm(0)]]), 10, 5);
    expect(f.items.map((i) => i.id)).toEqual(["b1", "a2", "b2"]); // C not followed
    expect(f.history.map((i) => i.id)).toEqual(["a1"]);
    expect(f.caughtUp).toBe(true); // nothing unread beyond `items`
    expect(buildFeed(items, new Map([["A", wm(0)], ["B", wm(0)]]), 2, 5).caughtUp).toBe(false);
  });

  it("limits items and scrollback; history ascending, most recent read last", () => {
    const f = buildFeed(items, new Map([["A", wm(T0 + 10 * H)], ["B", wm(T0 + 10 * H)]]), 10, 2);
    expect(f.items).toEqual([]);
    expect(f.caughtUp).toBe(true);
    expect(f.history.map((i) => i.id)).toEqual(["a2", "b2"]);
    expect(buildFeed(items, new Map([["A", wm(0)], ["B", wm(0)]]), 2, 5).items.map((i) => i.id)).toEqual(["a1", "b1"]);
    expect(buildFeed(items, new Map([["A", wm(T0 + 10 * H)]]), 10, 0).history).toEqual([]);
  });

  it("ties on time are broken by id deterministically", () => {
    const tie = [item("A", "z", T0), item("B", "m", T0), item("A", "a", T0)];
    expect(buildFeed(tie, new Map([["A", wm(0)], ["B", wm(0)]]), 10, 0).items.map((i) => i.id)).toEqual(["a", "m", "z"]);
  });

  it("adding a new source doesn't re-show or hide other sources' posts", () => {
    const before = buildFeed(items, new Map([["A", wm(T0 + 1 * H, "a1")], ["B", wm(T0 + 2 * H, "b1")]]), 10, 5);
    const after = buildFeed(items, new Map([["A", wm(T0 + 1 * H, "a1")], ["B", wm(T0 + 2 * H, "b1")], ["C", initialWatermark(T0 + 6 * H)]]), 10, 5);
    expect(after.items.filter((i) => i.sourceId !== "C")).toEqual(before.items);
    expect(after.items.map((i) => i.id)).toContain("c1"); // within backfill window
  });
});

describe("watermarks", () => {
  it("advance marks the item and everything older from that source, never backwards", () => {
    let w = wm(0);
    w = advanceWatermark(w, { sortAt: T0 + 3 * H, id: "a2" });
    expect(w).toEqual(wm(T0 + 3 * H, "a2"));
    expect(advanceWatermark(w, { sortAt: T0 + 1 * H, id: "a1" })).toEqual(w);
  });

  it("initial watermark backfills a fixed window", () => {
    expect(initialWatermark(T0)).toEqual(wm(T0 - INITIAL_BACKFILL_MS));
  });
});

describe("assignSortKeys (late arrivals are never skipped)", () => {
  const fi = (id: string, at: number) => ({ id, publishedAt: new Date(at).toISOString() }) as FeedItem;

  it("first fetch uses publishedAt", () => {
    expect(assignSortKeys([fi("a", T0), fi("b", T0 + H)], new Set(), undefined, T0 + 2 * H).map((x) => x.sortAt)).toEqual([T0, T0 + H]);
  });

  it("skips already-known items and keys late, back-dated items at first sight", () => {
    const now = T0 + 10 * H;
    const out = assignSortKeys([fi("old", T0), fi("late", T0 + H), fi("new", T0 + 9 * H)], new Set(["old"]), T0 + 5 * H, now);
    expect(out.map((x) => [x.item.id, x.sortAt])).toEqual([["late", now], ["new", T0 + 9 * H]]);
  });

  it("end to end: a late item behind the watermark still shows up unread", () => {
    const now = T0 + 10 * H;
    const stored = [item("A", "a1", T0 + 1 * H), item("A", "a2", T0 + 5 * H)];
    const w = new Map([["A", wm(T0 + 5 * H, "a2")]]); // user read everything
    const [late] = assignSortKeys([fi("late", T0 + 2 * H)], new Set(["a1", "a2"]), T0 + 5 * H, now);
    const f = buildFeed([...stored, { sourceId: "A", id: "late", sortAt: late!.sortAt, item: late!.item }], w, 10, 5);
    expect(f.items.map((i) => i.id)).toEqual(["late"]);
    expect(f.items[0]!.publishedAt).toBe(new Date(T0 + 2 * H).toISOString()); // real date preserved for display
  });
});
