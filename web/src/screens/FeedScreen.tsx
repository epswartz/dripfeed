import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FeedItem, Source } from "@shared/types";
import { Post } from "../components/Post";
import {
  initFeedState,
  isCaughtUp,
  markReadThrough,
  mergeFeedResponse,
  setScrollback,
  type FeedState,
} from "../lib/feedState";
import { href, usePrefersReducedMotion } from "../lib/router";
import { useApp } from "../state/AppContext";
import { ScreenHeading } from "./ScreenHeading";

const PAGE = 20;
const REFILL_BELOW = 5;

export function FeedScreen() {
  const { api, me, announce, toggleSave } = useApp();
  const scrollbackSetting = me?.settings.scrollback ?? 5;
  const reducedMotion = usePrefersReducedMotion();

  const [feed, setFeed] = useState<FeedState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const feedRef = useRef<FeedState | null>(null);
  feedRef.current = feed;
  const readIds = useRef(new Set<string>());
  const fetching = useRef(false);
  const nodes = useRef(new Map<string, HTMLElement>());
  const didInitialScroll = useRef(false);

  /* ---------- loading ---------- */

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [res, srcs] = await Promise.all([api.getFeed(PAGE), api.listSources()]);
      setSources(srcs);
      setFeed(initFeedState(res, scrollbackSetting));
      setCheckedAt(new Date());
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Couldn't load your feed.");
    }
    // scrollbackSetting is applied separately below; don't refetch on change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setFeed((f) => (f ? setScrollback(f, scrollbackSetting) : f));
  }, [scrollbackSetting]);

  const fetchMore = useCallback(async () => {
    if (fetching.current) return;
    fetching.current = true;
    try {
      const res = await api.getFeed(PAGE);
      setFeed((f) => (f ? mergeFeedResponse(f, res, readIds.current) : f));
      setCheckedAt(new Date());
    } catch {
      /* keep what we have; the caught-up block offers a retry */
    } finally {
      fetching.current = false;
    }
  }, [api]);

  // Keep a small buffer of unread items.
  useEffect(() => {
    if (feed && !feed.serverCaughtUp && feed.queue.length < REFILL_BELOW) void fetchMore();
  }, [feed, fetchMore]);

  /* ---------- reading ---------- */

  const markRead = useCallback(
    (itemId: string) => {
      const cur = feedRef.current;
      if (!cur) return;
      const { state, newlyRead } = markReadThrough(cur, itemId);
      if (!newlyRead.length) return;
      feedRef.current = state;
      setFeed(state);
      // Server marks "item + everything older from that source": send the newest per source.
      const newestPerSource = new Map<string, FeedItem>();
      for (const it of newlyRead) {
        readIds.current.add(it.id);
        newestPerSource.set(it.sourceId, it);
      }
      for (const it of newestPerSource.values()) {
        api.markRead(it.id).catch(() => announce("Couldn't sync your reading position. It will retry on the next post."));
      }
    },
    [api, announce],
  );

  // Mark read when a post scrolls fully above the sticky header. A scroll check
  // (rather than IntersectionObserver) also catches posts skipped by a big jump.
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const cur = feedRef.current;
      if (!cur || !didInitialScroll.current) return;
      const headerBottom = (document.querySelector(".app-header") as HTMLElement | null)?.getBoundingClientRect().bottom ?? 0;
      // At the very bottom of the page the last posts can never scroll past the
      // header, so there "fully on screen" counts as read.
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const limit = atBottom ? window.innerHeight : headerBottom + 1;
      let lastPassed: string | undefined;
      for (const it of cur.queue) {
        const el = nodes.current.get(it.id);
        if (!el) break;
        if (el.getBoundingClientRect().bottom <= limit) lastPassed = it.id;
        else break;
      }
      if (lastPassed) markRead(lastPassed);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [markRead]);

  const queueIds = useMemo(() => new Set(feed?.queue.map((i) => i.id)), [feed]);
  const setNode = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) nodes.current.set(id, el);
      else if (nodes.current.get(id)) nodes.current.delete(id);
    },
    [],
  );

  // On first load, start the reader at the oldest unread post (scrollback sits above).
  useEffect(() => {
    if (!feed || didInitialScroll.current) return;
    didInitialScroll.current = true;
    const first = feed.queue[0];
    if (first && feed.history.length) {
      requestAnimationFrame(() => nodes.current.get(first.id)?.scrollIntoView({ block: "start" }));
    }
  }, [feed]);

  /* ---------- keyboard ---------- */

  const list = useMemo(() => (feed ? [...feed.history, ...feed.queue] : []), [feed]);

  const focusItem = useCallback(
    (id: string | undefined) => {
      if (!id) {
        const end = document.getElementById("feed-end");
        end?.focus({ preventScroll: true });
        end?.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
        return;
      }
      const el = nodes.current.get(id);
      if (!el) return;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
    },
    [reducedMotion],
  );

  const currentFocusId = () => (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-item-id]")?.dataset.itemId;

  /**
   * j / Next. From the keyboard with nothing focused, first jump to the current post.
   * The Next button always means "done with this one": it reads the current post.
   */
  const next = useCallback((fromButton = false) => {
    const cur = feedRef.current;
    if (!cur) return;
    const all = [...cur.history, ...cur.queue];
    let focusedId = currentFocusId();
    if (!focusedId && fromButton) focusedId = cur.queue[0]?.id;
    const idx = focusedId ? all.findIndex((i) => i.id === focusedId) : -1;
    if (idx < 0) {
      // Nothing focused: go to the current (oldest unread) post.
      focusItem(cur.queue[0]?.id);
      return;
    }
    const target = all[idx + 1];
    // Advancing past an unread post reads it.
    if (focusedId && cur.queue.some((q) => q.id === focusedId)) markRead(focusedId);
    focusItem(target?.id);
  }, [focusItem, markRead]);


  const prev = useCallback(() => {
    const cur = feedRef.current;
    if (!cur) return;
    const all = [...cur.history, ...cur.queue];
    const focusedId = currentFocusId();
    const idx = focusedId ? all.findIndex((i) => i.id === focusedId) : all.length;
    const target = all[idx - 1];
    if (target) focusItem(target.id);
    else if (idx === 0) announce(cur.history.length ? "That's as far back as your scrollback goes." : "Nothing earlier.");
  }, [focusItem, announce]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true], iframe")) return;
      const onArticle = t.matches("article[data-item-id]");
      const k = e.key;
      if (k === "j" || (onArticle && k === "ArrowDown")) {
        e.preventDefault();
        next();
      } else if (k === "k" || (onArticle && k === "ArrowUp")) {
        e.preventDefault();
        prev();
      } else if (k === "s" || k === "o") {
        const id = currentFocusId();
        const item = list.find((i) => i.id === id);
        if (!item) return;
        e.preventDefault();
        if (k === "s") void toggleSave(item);
        else window.open(item.url, "_blank", "noopener,noreferrer");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, list, toggleSave]);

  /* ---------- render ---------- */

  const sourceName = (id: string) => sources.find((s) => s.id === id)?.displayName ?? "A source";
  const visibleErrors = feed?.errors.filter((e) => !dismissed.has(e.sourceId)) ?? [];

  if (loadError) {
    return (
      <section className="screen" aria-labelledby="feed-h">
        <ScreenHeading id="feed-h">Feed</ScreenHeading>
        <div className="banner banner-error" role="alert">
          <p>{loadError}</p>
          <button type="button" className="button" onClick={() => void load()}>
            Try again
          </button>
        </div>
      </section>
    );
  }
  if (!feed) {
    return (
      <section className="screen" aria-labelledby="feed-h" aria-busy="true">
        <ScreenHeading id="feed-h" hidden>
          Feed
        </ScreenHeading>
        <div className="skeleton-list" aria-label="Loading your feed">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton-card" />
          ))}
        </div>
      </section>
    );
  }

  const caughtUp = isCaughtUp(feed);
  const firstUnread = feed.queue[0]?.id;

  return (
    <section className="screen feed" aria-labelledby="feed-h">
      <ScreenHeading id="feed-h" hidden>
        Feed
      </ScreenHeading>

      {visibleErrors.length > 0 && (
        <div className="banners" role="status">
          {visibleErrors.map((e) => (
            <div key={e.sourceId} className="banner banner-warn">
              <p>
                <strong>
                  <bdi>{sourceName(e.sourceId)}</bdi>:
                </strong>{" "}
                {e.message}
              </p>
              <button
                type="button"
                className="icon-button"
                aria-label={`Dismiss notice about ${sourceName(e.sourceId)}`}
                onClick={() => setDismissed((d) => new Set(d).add(e.sourceId))}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {sources.length === 0 ? (
        <div className="empty-state">
          <h2>Nothing to read yet</h2>
          <p>Follow a Bluesky profile, YouTube channel, subreddit or feed to get started.</p>
          <a className="button button-primary" href={href("sources")}>
            Add sources
          </a>
        </div>
      ) : null}

      {feed.history.length > 0 && (
        <p className="scrollback-note">
          Scrollback: your last {feed.history.length === 1 ? "read post" : `${feed.history.length} read posts`}
          {feed.scrollback > 0 ? ` (limit ${feed.scrollback})` : ""}
        </p>
      )}

      <div className="feed-list" role="feed" aria-busy={refreshing} aria-label="Posts, oldest first">
        {list.map((item) => (
          <Fragment key={item.id}>
            {item.id === firstUnread && feed.history.length > 0 ? (
              <div className="unread-divider" role="separator" aria-label="Unread posts start here">
                <span>Unread</span>
              </div>
            ) : null}
            <Post
              ref={setNode(item.id)}
              item={item}
              state={queueIds.has(item.id) ? (item.id === firstUnread ? "current" : "unread") : "read"}
            />
          </Fragment>
        ))}
      </div>

      <div id="feed-end" className="feed-end" tabIndex={-1} aria-live="polite">
        {caughtUp ? (
          <div className="caught-up">
            <svg aria-hidden="true" viewBox="0 0 48 48" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="24" cy="24" r="20" />
              <path d="M15 24.5l6 6 12-13" />
            </svg>
            <h2>You're caught up.</h2>
            <p>That's everything from the {sources.length === 1 ? "source" : `${sources.length} sources`} you follow. What you do now is up to you.</p>
            {checkedAt ? <p className="muted">Checked at {checkedAt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</p> : null}
            <div className="caught-up-actions">
              <button
                type="button"
                className="button"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  await fetchMore();
                  setRefreshing(false);
                }}
              >
                {refreshing ? "Checking…" : "Check again"}
              </button>
              <a className="button button-quiet" href={href("saved")}>
                Saved posts
              </a>
            </div>
          </div>
        ) : (
          <p className="muted loading-more">Loading more…</p>
        )}
      </div>

      {!caughtUp && firstUnread ? (
        <div className="next-bar">
          <button type="button" className="button button-primary next-button" onClick={() => next(true)} aria-keyshortcuts="j">
            Next
            <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 5v14M6 13l6 6 6-6" />
            </svg>
          </button>
        </div>
      ) : null}
      <p className="kbd-hint">
        <kbd>j</kbd>/<kbd>k</kbd> next/previous · <kbd>s</kbd> save · <kbd>o</kbd> open
      </p>
    </section>
  );
}
