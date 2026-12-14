import { and, asc, desc, eq, inArray, lt, max, notInArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { FeedItem, FeedResponse, ProfileSettings, SavedItem, Source, SourceKind, SourcePreview } from "../../../shared/types.ts";
import type { AdapterContext, AdapterRegistry } from "../adapters/types.ts";
import { httpsMedia, ResolveError } from "../adapters/util.ts";
import type { DB } from "../db/client.ts";
import * as t from "../db/schema.ts";
import { UpstreamError } from "../net/fetch.ts";
import { FeedItemSchema } from "../validation.ts";
import { advanceWatermark, assignSortKeys, buildFeed, initialWatermark, type StoredItem, type Watermark } from "./logic.ts";

export class NotFoundError extends Error {}
export class LimitError extends Error {}

const RETENTION_MS = 45 * 24 * 3600_000;
const FAILURE_BACKOFF_MS = 2 * 60_000;
const MAX_SOURCES_PER_USER = 300;
const MAX_SAVES_PER_USER = 5000;
const DEFAULT_SETTINGS: ProfileSettings = { scrollback: 5 };

type SourceRow = typeof t.source.$inferSelect;

export function publicError(e: unknown): string {
  if (e instanceof ResolveError) return e.message;
  if (e instanceof UpstreamError) {
    switch (e.code) {
      case "timeout":
        return "timed out";
      case "bad_status":
        return e.status === 404 ? "not found" : e.status === 403 || e.status === 429 ? "upstream refused the request" : `upstream error (HTTP ${e.status})`;
      case "blocked":
      case "bad_url":
        return "address not allowed";
      case "too_large":
        return "feed too large";
      case "bad_content_type":
        return "not a feed";
      default:
        return "couldn't reach source";
    }
  }
  return "couldn't read source";
}

export class FeedService {
  private inflight = new Map<string, Promise<void>>();

  constructor(
    private readonly db: DB,
    private readonly adapters: AdapterRegistry,
    private readonly ctx: AdapterContext,
  ) {}

  private adapter(kind: SourceKind) {
    const a = this.adapters[kind];
    if (!a) throw new ResolveError(`${kind} sources are currently unavailable`);
    return a;
  }

  /* ---------------- sources ---------------- */

  resolve(kind: SourceKind, input: string): Promise<SourcePreview> {
    return this.adapter(kind).resolve(input, this.ctx);
  }

  listSources(userId: string): Source[] {
    return this.db
      .select({ s: t.source, addedAt: t.subscription.addedAt })
      .from(t.subscription)
      .innerJoin(t.source, eq(t.source.id, t.subscription.sourceId))
      .where(eq(t.subscription.userId, userId))
      .orderBy(asc(t.subscription.addedAt))
      .all()
      .map(({ s, addedAt }) => toSource(s, addedAt));
  }

  /** Re-resolves server-side (never trusts a client preview), dedupes globally, subscribes. Idempotent. */
  async follow(userId: string, kind: SourceKind, input: string): Promise<Source> {
    const raw = await this.resolve(kind, input);
    const preview = { ...raw, ...(raw.avatarUrl ? { avatarUrl: httpsMedia(raw.avatarUrl) } : {}) };
    const now = this.ctx.now();
    const src = this.db
      .insert(t.source)
      .values({ id: randomUUID(), ...preview, avatarUrl: preview.avatarUrl ?? null, createdAt: now })
      .onConflictDoUpdate({
        target: [t.source.kind, t.source.identifier],
        set: { displayName: preview.displayName, avatarUrl: preview.avatarUrl ?? null, homeUrl: preview.homeUrl },
      })
      .returning()
      .get();

    const existing = this.db
      .select()
      .from(t.subscription)
      .where(and(eq(t.subscription.userId, userId), eq(t.subscription.sourceId, src.id)))
      .get();
    if (existing) return toSource(src, existing.addedAt);

    const count = this.db.select({ n: sql<number>`count(*)` }).from(t.subscription).where(eq(t.subscription.userId, userId)).get()?.n ?? 0;
    if (count >= MAX_SOURCES_PER_USER) throw new LimitError(`You can follow at most ${MAX_SOURCES_PER_USER} sources`);

    // Populate the cache before setting the watermark so the backfill window is meaningful.
    await this.refresh(src, false).catch(() => undefined);
    const wm = initialWatermark(this.ctx.now());
    this.db
      .insert(t.subscription)
      .values({ userId, sourceId: src.id, addedAt: now, readAt: wm.readAt, readId: wm.readId })
      .onConflictDoNothing()
      .run();
    return toSource(this.db.select().from(t.source).where(eq(t.source.id, src.id)).get() ?? src, now);
  }

  unfollow(userId: string, sourceId: string): void {
    const res = this.db
      .delete(t.subscription)
      .where(and(eq(t.subscription.userId, userId), eq(t.subscription.sourceId, sourceId)))
      .run();
    if (res.changes === 0) throw new NotFoundError("source not found");
    // Garbage-collect sources nobody follows (cascades to cached items).
    this.db
      .delete(t.source)
      .where(and(eq(t.source.id, sourceId), sql`not exists (select 1 from ${t.subscription} where ${t.subscription.sourceId} = ${sourceId})`))
      .run();
  }

  /* ---------------- fetching / cache ---------------- */

  /** Fetch one source unless fresh. Concurrent callers share one in-flight fetch. */
  refresh(src: SourceRow, force: boolean): Promise<void> {
    const adapter = this.adapters[src.kind];
    if (!adapter) return Promise.resolve();
    const now = this.ctx.now();
    if (!force) {
      if (src.fetchedAt && now - src.fetchedAt < adapter.ttlMs) return Promise.resolve();
      if (src.lastError && src.attemptedAt && now - src.attemptedAt < FAILURE_BACKOFF_MS) return Promise.resolve();
    }
    const running = this.inflight.get(src.id);
    if (running) return running;
    const p = (async () => {
      try {
        const items = await adapter.fetchItems(src, this.ctx);
        this.storeItems(src.id, items);
        this.db.update(t.source).set({ fetchedAt: this.ctx.now(), attemptedAt: this.ctx.now(), lastError: null }).where(eq(t.source.id, src.id)).run();
      } catch (e) {
        this.db.update(t.source).set({ attemptedAt: this.ctx.now(), lastError: publicError(e) }).where(eq(t.source.id, src.id)).run();
        throw e;
      } finally {
        this.inflight.delete(src.id);
      }
    })();
    this.inflight.set(src.id, p);
    return p;
  }

  /** Validate + insert new items, refresh mutable fields of known ones, prune old ones. */
  storeItems(sourceId: string, fetched: FeedItem[]): void {
    const now = this.ctx.now();
    const valid: FeedItem[] = [];
    for (const it of fetched) {
      const parsed = FeedItemSchema.safeParse(upgradeMedia({ ...it, sourceId }));
      if (parsed.success) valid.push(parsed.data as FeedItem);
    }
    this.db.transaction((tx) => {
      const knownRows = valid.length
        ? tx.select({ id: t.item.id }).from(t.item).where(and(eq(t.item.sourceId, sourceId), inArray(t.item.id, valid.map((v) => v.id)))).all()
        : [];
      const known = new Set(knownRows.map((r) => r.id));
      const maxKnown = tx.select({ m: max(t.item.sortAt) }).from(t.item).where(eq(t.item.sourceId, sourceId)).get()?.m ?? undefined;
      for (const { item, sortAt } of assignSortKeys(valid, known, maxKnown ?? undefined, now)) {
        tx.insert(t.item).values({ sourceId, id: item.id, sortAt, data: JSON.stringify(item), firstSeenAt: now }).onConflictDoNothing().run();
      }
      for (const item of valid.filter((v) => known.has(v.id))) {
        // Counts/edits change; order key does not.
        tx.update(t.item).set({ data: JSON.stringify(item) }).where(and(eq(t.item.sourceId, sourceId), eq(t.item.id, item.id))).run();
      }
      // Prune only items upstream no longer returns, so they can't "reappear" as new.
      const keep = valid.map((v) => v.id);
      tx.delete(t.item)
        .where(and(eq(t.item.sourceId, sourceId), lt(t.item.firstSeenAt, now - RETENTION_MS), keep.length ? notInArray(t.item.id, keep) : sql`1=1`))
        .run();
    });
  }

  /* ---------------- feed ---------------- */

  async feed(userId: string, limit: number): Promise<FeedResponse> {
    const subs = this.db
      .select({ s: t.source, readAt: t.subscription.readAt, readId: t.subscription.readId })
      .from(t.subscription)
      .innerJoin(t.source, eq(t.source.id, t.subscription.sourceId))
      .where(eq(t.subscription.userId, userId))
      .all();

    // Refresh stale sources, but never hold the response hostage to a slow upstream.
    const deadline = new Promise((r) => setTimeout(r, 12_000).unref());
    await Promise.race([Promise.allSettled(subs.map(({ s }) => this.refresh(s, false))), deadline]);

    const watermarks = new Map<string, Watermark>(subs.map((r) => [r.s.id, { readAt: r.readAt, readId: r.readId }]));
    const ids = [...watermarks.keys()];
    const rows = ids.length ? this.db.select().from(t.item).where(inArray(t.item.sourceId, ids)).all() : [];
    const items: StoredItem[] = rows.map((r) => ({ sourceId: r.sourceId, id: r.id, sortAt: r.sortAt, item: JSON.parse(r.data) as FeedItem }));
    const settings = this.getSettings(userId);

    const errors = ids.length
      ? this.db
          .select({ id: t.source.id, err: t.source.lastError })
          .from(t.source)
          .where(inArray(t.source.id, ids))
          .all()
          .filter((r) => r.err)
          .map((r) => ({ sourceId: r.id, message: r.err! }))
      : [];
    return { ...buildFeed(items, watermarks, limit, settings.scrollback), errors };
  }

  /** Items with this id in sources the user follows (authz boundary for read + save). */
  private findFollowedItem(userId: string, itemId: string) {
    return this.db
      .select({ item: t.item, readAt: t.subscription.readAt, readId: t.subscription.readId })
      .from(t.item)
      .innerJoin(t.subscription, and(eq(t.subscription.sourceId, t.item.sourceId), eq(t.subscription.userId, userId)))
      .where(eq(t.item.id, itemId))
      .all();
  }

  /** Accepts several ids (the UI sends the newest read item per source). 404 only if none match. */
  markRead(userId: string, itemIds: string[]): void {
    const hits = itemIds.flatMap((id) => this.findFollowedItem(userId, id));
    if (hits.length === 0) throw new NotFoundError("item not found");
    for (const h of hits) {
      const cur = this.db
        .select({ readAt: t.subscription.readAt, readId: t.subscription.readId })
        .from(t.subscription)
        .where(and(eq(t.subscription.userId, userId), eq(t.subscription.sourceId, h.item.sourceId)))
        .get();
      if (!cur) continue;
      const next = advanceWatermark(cur, h.item);
      this.db
        .update(t.subscription)
        .set(next)
        .where(and(eq(t.subscription.userId, userId), eq(t.subscription.sourceId, h.item.sourceId)))
        .run();
    }
  }

  /* ---------------- saves ---------------- */

  listSaves(userId: string): SavedItem[] {
    return this.db
      .select()
      .from(t.save)
      .where(eq(t.save.userId, userId))
      .orderBy(desc(t.save.savedAt))
      .all()
      .map((r) => ({ item: JSON.parse(r.data) as FeedItem, savedAt: new Date(r.savedAt).toISOString() }));
  }

  /** Snapshot the SERVER's copy of the item; the client body only supplies the id. */
  save(userId: string, itemId: string): SavedItem {
    const existing = this.db.select().from(t.save).where(and(eq(t.save.userId, userId), eq(t.save.itemId, itemId))).get();
    if (existing) return { item: JSON.parse(existing.data) as FeedItem, savedAt: new Date(existing.savedAt).toISOString() };
    const hit = this.findFollowedItem(userId, itemId)[0];
    if (!hit) throw new NotFoundError("item not found in your feed");
    const count = this.db.select({ n: sql<number>`count(*)` }).from(t.save).where(eq(t.save.userId, userId)).get()?.n ?? 0;
    if (count >= MAX_SAVES_PER_USER) throw new LimitError(`You can save at most ${MAX_SAVES_PER_USER} posts`);
    const item: FeedItem = { ...(JSON.parse(hit.item.data) as FeedItem), sourceId: hit.item.sourceId };
    const savedAt = this.ctx.now();
    this.db.insert(t.save).values({ userId, itemId, savedAt, data: JSON.stringify(item) }).onConflictDoNothing().run();
    return { item, savedAt: new Date(savedAt).toISOString() };
  }

  unsave(userId: string, itemId: string): void {
    const res = this.db.delete(t.save).where(and(eq(t.save.userId, userId), eq(t.save.itemId, itemId))).run();
    if (res.changes === 0) throw new NotFoundError("save not found");
  }

  /* ---------------- settings ---------------- */

  getSettings(userId: string): ProfileSettings {
    const row = this.db.select().from(t.settings).where(eq(t.settings.userId, userId)).get();
    return row ? { scrollback: row.scrollback } : { ...DEFAULT_SETTINGS };
  }

  updateSettings(userId: string, patch: Partial<ProfileSettings>): ProfileSettings {
    const next = { ...this.getSettings(userId), ...patch };
    this.db
      .insert(t.settings)
      .values({ userId, scrollback: next.scrollback })
      .onConflictDoUpdate({ target: t.settings.userId, set: { scrollback: next.scrollback } })
      .run();
    return next;
  }
}

/** http:// images/thumbnails/avatars -> https:// (links out are left alone). */
function upgradeMedia<T extends FeedItem | NonNullable<FeedItem["quote"]>>(it: T): T {
  const author = (a: FeedItem["author"]) => ({ ...a, ...(a.avatarUrl ? { avatarUrl: httpsMedia(a.avatarUrl) } : {}) });
  const media = it.media.map((m) => {
    const out = { ...m, ...(m.thumbUrl ? { thumbUrl: httpsMedia(m.thumbUrl) } : {}) };
    if (m.type === "image") out.url = httpsMedia(m.url)!;
    return out;
  });
  const res = { ...it, author: author(it.author), media, ...(it.repostedBy ? { repostedBy: author(it.repostedBy) } : {}) };
  if ("quote" in it && it.quote) (res as FeedItem).quote = upgradeMedia(it.quote);
  return res;
}

function toSource(s: SourceRow, addedAt: number): Source {
  return {
    id: s.id,
    kind: s.kind,
    identifier: s.identifier,
    displayName: s.displayName,
    ...(s.avatarUrl ? { avatarUrl: s.avatarUrl } : {}),
    homeUrl: s.homeUrl,
    addedAt: new Date(addedAt).toISOString(),
  };
}
