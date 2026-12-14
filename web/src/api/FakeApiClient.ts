import type {
  AddSourceRequest,
  FeedItem,
  FeedResponse,
  ProfileSettings,
  SavedItem,
  Source,
  SourceKind,
  SourcePreview,
} from "@shared/types";
import { allFixtureItems, failingSourceIds, fixtureSources } from "../fixtures";
import { ApiError, type ApiClient, type Credentials, type Me } from "./ApiClient";

export interface FakeApiOptions {
  /** Mean simulated latency; each call jitters ±50%. */
  latencyMs?: number;
  signedIn?: boolean;
  /** Report fetch errors for `failingSourceIds`. */
  simulateErrors?: boolean;
  /** How many of the oldest fixture items start out already read (to populate scrollback). */
  preRead?: number;
  /** Shift fixture timestamps so the newest item is this many ms old. null = keep as-is. */
  rebaseNewestAgoMs?: number | null;
  now?: () => number;
}

const clone = <T>(v: T): T => structuredClone(v);

/**
 * In-memory backend backed by fixtures. Implements the documented semantics:
 * per-source read watermarks, oldest-unread-first, history = last N read.
 */
export class FakeApiClient implements ApiClient {
  private readonly latency: number;
  private readonly simulateErrors: boolean;
  private me: Me | null;
  private sources: Source[];
  private items: FeedItem[];
  /** sourceId → publishedAt (ms) of the newest read item. */
  private watermarks = new Map<string, number>();
  private saves: SavedItem[] = [];
  private nextId = 1;

  constructor(opts: FakeApiOptions = {}) {
    this.latency = opts.latencyMs ?? 250;
    this.simulateErrors = opts.simulateErrors ?? true;
    const now = opts.now ?? Date.now;
    this.me = opts.signedIn === false ? null : this.makeMe("reader@example.com");
    this.sources = clone(fixtureSources);
    this.items = clone(allFixtureItems);

    const rebase = opts.rebaseNewestAgoMs === undefined ? 10 * 60_000 : opts.rebaseNewestAgoMs;
    if (rebase !== null && this.items.length) {
      const newest = Math.max(...this.items.map((i) => Date.parse(i.publishedAt)));
      const shift = now() - rebase - newest;
      const move = (iso: string) => new Date(Date.parse(iso) + shift).toISOString();
      for (const it of this.items) {
        it.publishedAt = move(it.publishedAt);
        if (it.quote) it.quote.publishedAt = move(it.quote.publishedAt);
      }
    }
    const preRead = opts.preRead ?? 4;
    for (const it of this.items.slice(0, preRead)) this.advanceWatermark(it);
  }

  private makeMe(email: string): Me {
    return { user: { id: "user_1", email }, settings: { scrollback: 5 } };
  }

  private async delay<T>(fn: () => T): Promise<T> {
    const ms = this.latency * (0.5 + Math.random());
    await new Promise((r) => setTimeout(r, ms));
    return fn();
  }

  private requireAuth(): Me {
    if (!this.me) throw new ApiError(401, "Not signed in");
    return this.me;
  }

  private advanceWatermark(item: FeedItem) {
    const t = Date.parse(item.publishedAt);
    const cur = this.watermarks.get(item.sourceId) ?? -Infinity;
    if (t > cur) this.watermarks.set(item.sourceId, t);
  }

  private isRead(item: FeedItem): boolean {
    return Date.parse(item.publishedAt) <= (this.watermarks.get(item.sourceId) ?? -Infinity);
  }

  private followedItems(): FeedItem[] {
    const followed = new Set(this.sources.map((s) => s.id));
    return this.items.filter((i) => followed.has(i.sourceId));
  }

  /* ---- me / auth ---- */

  getMe() {
    return this.delay(() => (this.me ? clone(this.me) : null));
  }

  updateSettings(patch: Partial<ProfileSettings>) {
    return this.delay(() => {
      const me = this.requireAuth();
      if (patch.scrollback !== undefined) {
        const n = patch.scrollback;
        if (!Number.isInteger(n) || n < 0 || n > 100) throw new ApiError(400, "Scrollback must be a whole number from 0 to 100.");
        me.settings.scrollback = n;
      }
      return clone(me.settings);
    });
  }

  signIn({ email, password }: Credentials) {
    return this.delay(() => {
      if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new ApiError(400, "Enter a valid email address.");
      if (password === "wrong" || password.length < 1) throw new ApiError(401, "Email or password is incorrect.");
      this.me = this.makeMe(email);
      return clone(this.me);
    });
  }

  signUp({ email, password }: Credentials) {
    return this.delay(() => {
      if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new ApiError(400, "Enter a valid email address.");
      if (password.length < 12) throw new ApiError(400, "Use at least 12 characters for your password.");
      if (email === "taken@example.com") throw new ApiError(409, "That email already has a dripfeed profile.");
      this.me = this.makeMe(email);
      return clone(this.me);
    });
  }

  signOut() {
    return this.delay(() => {
      this.me = null;
    });
  }

  /* ---- sources ---- */

  listSources() {
    return this.delay(() => {
      this.requireAuth();
      return clone(this.sources);
    });
  }

  resolveSource(req: AddSourceRequest) {
    return this.delay(() => {
      this.requireAuth();
      return resolveFake(req.kind, req.input);
    });
  }

  addSource(req: AddSourceRequest) {
    return this.delay(() => {
      this.requireAuth();
      const preview = resolveFake(req.kind, req.input);
      if (this.sources.some((s) => s.kind === preview.kind && s.identifier === preview.identifier)) {
        throw new ApiError(409, `You already follow ${preview.displayName}.`);
      }
      const source: Source = { ...preview, id: `src_new_${this.nextId++}`, addedAt: new Date().toISOString() };
      this.sources.push(source);
      return clone(source);
    });
  }

  removeSource(id: string) {
    return this.delay(() => {
      this.requireAuth();
      const before = this.sources.length;
      this.sources = this.sources.filter((s) => s.id !== id);
      if (this.sources.length === before) throw new ApiError(404, "Source not found.");
    });
  }

  /* ---- feed ---- */

  getFeed(limit = 20): Promise<FeedResponse> {
    return this.delay(() => {
      const me = this.requireAuth();
      const all = this.followedItems();
      const unread = all.filter((i) => !this.isRead(i));
      const read = all.filter((i) => this.isRead(i));
      const errors = this.simulateErrors
        ? this.sources
            .filter((s) => failingSourceIds.has(s.id))
            .map((s) => ({ sourceId: s.id, message: `Couldn't reach ${s.displayName} (HTTP 503). We'll keep trying.` }))
        : [];
      const n = Math.max(0, me.settings.scrollback);
      return clone({
        items: unread.slice(0, limit),
        history: n ? read.slice(-n) : [],
        caughtUp: unread.length <= limit,
        errors,
      });
    });
  }

  markRead(itemId: string) {
    return this.delay(() => {
      this.requireAuth();
      const item = this.items.find((i) => i.id === itemId);
      if (!item) throw new ApiError(404, "Item not found.");
      this.advanceWatermark(item);
    });
  }

  /* ---- saves ---- */

  listSaves() {
    return this.delay(() => {
      this.requireAuth();
      return clone(this.saves);
    });
  }

  save(item: FeedItem) {
    return this.delay(() => {
      this.requireAuth();
      const existing = this.saves.find((s) => s.item.id === item.id);
      if (existing) return clone(existing);
      const saved: SavedItem = { item: clone(item), savedAt: new Date().toISOString() };
      this.saves.unshift(saved);
      return clone(saved);
    });
  }

  unsave(itemId: string) {
    return this.delay(() => {
      this.requireAuth();
      this.saves = this.saves.filter((s) => s.item.id !== itemId);
    });
  }
}

/** Very small imitation of server-side resolution, enough to exercise the UI. */
export function resolveFake(kind: SourceKind, rawInput: string): SourcePreview {
  const input = rawInput.trim();
  if (!input) throw new ApiError(400, "Enter something to look up.");
  if (/notfound|doesnotexist/i.test(input)) throw new ApiError(400, `We couldn't find “${input}”.`);
  switch (kind) {
    case "bluesky": {
      const handle = input
        .replace(/^https?:\/\/bsky\.app\/profile\//i, "")
        .replace(/^@/, "")
        .replace(/\/.*$/, "")
        .toLowerCase();
      if (!/^(did:plc:[a-z2-7]{24}|[a-z0-9-]+(\.[a-z0-9-]+)+)$/.test(handle)) {
        throw new ApiError(400, "That doesn't look like a Bluesky handle (e.g. alice.bsky.social).");
      }
      const did = handle.startsWith("did:") ? handle : `did:plc:${fakeHash(handle, 24)}`;
      const name = handle.startsWith("did:") ? "Bluesky user" : handle.split(".")[0]!;
      return {
        kind,
        identifier: did,
        displayName: name.charAt(0).toUpperCase() + name.slice(1),
        homeUrl: `https://bsky.app/profile/${handle}`,
      };
    }
    case "youtube": {
      const m =
        input.match(/(UC[\w-]{22})/) ??
        input.match(/youtube\.com\/@([\w.-]+)/i) ??
        input.match(/^@([\w.-]+)$/);
      if (!m) throw new ApiError(400, "Paste a channel URL, @handle, or channel id (UC…).");
      const id = m[1]!.startsWith("UC") ? m[1]! : `UC${fakeHash(m[1]!, 22)}`;
      return {
        kind,
        identifier: id,
        displayName: m[1]!.startsWith("UC") ? "YouTube channel" : m[1]!,
        homeUrl: `https://www.youtube.com/channel/${id}`,
      };
    }
    case "reddit": {
      const m = input.match(/(?:^|reddit\.com\/|^\/)?r\/([A-Za-z0-9_]{2,21})\/?$/) ?? input.match(/^([A-Za-z0-9_]{2,21})$/);
      if (!m) throw new ApiError(400, "Enter a subreddit like r/rust.");
      const name = m[1]!;
      return { kind, identifier: name.toLowerCase(), displayName: `r/${name}`, homeUrl: `https://www.reddit.com/r/${name}/` };
    }
    case "rss": {
      let u: URL;
      try {
        u = new URL(input);
      } catch {
        throw new ApiError(400, "Enter the full feed URL, starting with https://");
      }
      if (u.protocol !== "https:") throw new ApiError(400, "Only https:// feeds are supported.");
      return { kind, identifier: u.href, displayName: u.hostname.replace(/^www\./, ""), homeUrl: u.origin + "/" };
    }
  }
}

function fakeHash(s: string, len: number): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let h = 2166136261;
  let out = "";
  for (let i = 0; out.length < len; i++) {
    h ^= s.charCodeAt(i % s.length) + i;
    h = Math.imul(h, 16777619) >>> 0;
    out += alphabet[h % alphabet.length];
  }
  return out;
}
