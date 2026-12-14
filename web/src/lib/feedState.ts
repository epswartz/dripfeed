import type { FeedItem, FeedResponse } from "@shared/types";

/**
 * Client-side feed model.
 *
 *  history: already-read items you may scroll back through (ascending, at most `scrollback`)
 *  queue:   unread items, oldest first (ascending)
 *
 * Reading is monotonic: marking item X read moves X and everything before it
 * in the queue into history (the feed is strictly chronological, so anything
 * above X has been passed). History is then trimmed to the newest `scrollback`
 * items — that trim IS the scrollback limit.
 */
export interface FeedState {
  history: FeedItem[];
  queue: FeedItem[];
  scrollback: number;
  /** Server said there is nothing unread beyond what it returned. */
  serverCaughtUp: boolean;
  errors: FeedResponse["errors"];
}

export function clampScrollback(n: number): number {
  if (!Number.isFinite(n)) return 5;
  return Math.min(100, Math.max(0, Math.floor(n)));
}

const byTime = (a: FeedItem, b: FeedItem) =>
  Date.parse(a.publishedAt) - Date.parse(b.publishedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function trimHistory(history: FeedItem[], scrollback: number): FeedItem[] {
  return scrollback <= 0 ? [] : history.slice(-scrollback);
}

export function initFeedState(res: FeedResponse, scrollback: number): FeedState {
  const sb = clampScrollback(scrollback);
  const historyIds = new Set(res.history.map((i) => i.id));
  return {
    history: trimHistory([...res.history].sort(byTime), sb),
    queue: res.items.filter((i) => !historyIds.has(i.id)).sort(byTime),
    scrollback: sb,
    serverCaughtUp: res.caughtUp,
    errors: res.errors,
  };
}

/** Result of advancing: the new state plus the items that just became read. */
export interface ReadResult {
  state: FeedState;
  newlyRead: FeedItem[];
}

/** Mark `itemId` (and every queued item before it) read. No-op if not in queue. */
export function markReadThrough(state: FeedState, itemId: string): ReadResult {
  const idx = state.queue.findIndex((i) => i.id === itemId);
  if (idx < 0) return { state, newlyRead: [] };
  const newlyRead = state.queue.slice(0, idx + 1);
  return {
    newlyRead,
    state: {
      ...state,
      queue: state.queue.slice(idx + 1),
      history: trimHistory([...state.history, ...newlyRead], state.scrollback),
    },
  };
}

/** Merge a later page from the server. Never resurrects items the client already read. */
export function mergeFeedResponse(state: FeedState, res: FeedResponse, readIds: ReadonlySet<string>): FeedState {
  const known = new Set([...state.history, ...state.queue].map((i) => i.id));
  const fresh = res.items.filter((i) => !known.has(i.id) && !readIds.has(i.id));
  return {
    ...state,
    queue: [...state.queue, ...fresh].sort(byTime),
    serverCaughtUp: res.caughtUp,
    errors: res.errors,
  };
}

export function setScrollback(state: FeedState, n: number): FeedState {
  const sb = clampScrollback(n);
  return { ...state, scrollback: sb, history: trimHistory(state.history, sb) };
}

export function isCaughtUp(state: FeedState): boolean {
  return state.queue.length === 0 && state.serverCaughtUp;
}
