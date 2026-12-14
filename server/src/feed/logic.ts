import type { FeedItem, FeedResponse } from "../../../shared/types.ts";

/**
 * Pure feed semantics (no I/O), unit-tested in test/feed-logic.test.ts.
 *
 * Every cached item has a fixed order key (sortAt ms, id). Per followed source a
 * user has a watermark (readAt, readId): an item is read iff its key <= watermark.
 */
export interface StoredItem {
  sourceId: string;
  id: string;
  sortAt: number;
  item: FeedItem;
}

export interface Watermark {
  readAt: number;
  readId: string;
}

/** How far back a brand-new follow starts (so following a channel doesn't dump months of backlog). */
export const INITIAL_BACKFILL_MS = 72 * 3600_000;

type Keyed = { sortAt: number; id: string };

export function compareKey(a: Keyed, b: Keyed): number {
  if (a.sortAt !== b.sortAt) return a.sortAt < b.sortAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

const wmKey = (w: Watermark): Keyed => ({ sortAt: w.readAt, id: w.readId });

export const isRead = (it: Keyed, wm: Watermark) => compareKey(it, wmKey(wm)) <= 0;

export function initialWatermark(now: number): Watermark {
  return { readAt: now - INITIAL_BACKFILL_MS, readId: "" };
}

/** Mark `target` and everything older from its source as read. Never moves backwards. */
export function advanceWatermark(wm: Watermark, target: Keyed): Watermark {
  return compareKey(target, wmKey(wm)) > 0 ? { readAt: target.sortAt, readId: target.id } : wm;
}

/**
 * Assign order keys to freshly fetched items of one source.
 * `known` = ids already cached; `maxKnownSortAt` = newest key already cached (or undefined if none).
 * New items dated at/before something we already had get keyed at `now` (late arrival).
 */
export function assignSortKeys(
  fetched: FeedItem[],
  known: Set<string>,
  maxKnownSortAt: number | undefined,
  now: number,
): { item: FeedItem; sortAt: number }[] {
  return fetched
    .filter((it) => !known.has(it.id))
    .map((item) => {
      const published = Math.min(Date.parse(item.publishedAt), now);
      const late = maxKnownSortAt !== undefined && published <= maxKnownSortAt;
      return { item, sortAt: late ? Math.max(now, maxKnownSortAt + 1) : published };
    });
}

/** Merge all followed sources into the oldest-unread-first feed + bounded scrollback. */
export function buildFeed(
  items: StoredItem[],
  watermarks: Map<string, Watermark>,
  limit: number,
  scrollback: number,
): Omit<FeedResponse, "errors"> {
  const unread: StoredItem[] = [];
  const read: StoredItem[] = [];
  for (const it of items) {
    const wm = watermarks.get(it.sourceId);
    if (!wm) continue; // not followed
    (isRead(it, wm) ? read : unread).push(it);
  }
  unread.sort(compareKey);
  read.sort((a, b) => compareKey(b, a));
  const history = scrollback > 0 ? read.slice(0, scrollback).reverse() : [];
  const out = (s: StoredItem): FeedItem => ({ ...s.item, sourceId: s.sourceId });
  // caughtUp: there is nothing unread beyond what's in `items` (web/ relies on this meaning).
  return { items: unread.slice(0, limit).map(out), history: history.map(out), caughtUp: unread.length <= limit };
}
