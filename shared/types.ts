/**
 * dripfeed v3 — shared contract between web/ and server/.
 *
 * This file is the single source of truth for the shapes that cross the
 * HTTP boundary. Both packages import it by relative path / tsconfig alias.
 * Change it deliberately: both sides depend on it.
 */

export type SourceKind = "bluesky" | "youtube" | "reddit" | "rss";

/** A thing a dripfeed profile follows. */
export interface Source {
  id: string; // server-assigned, opaque
  kind: SourceKind;
  /**
   * Canonical identifier per kind:
   *  - bluesky: DID (did:plc:...) — handles change, DIDs don't
   *  - youtube: channel id (UC...)
   *  - reddit:  subreddit name without "r/" (lowercased)
   *  - rss:     absolute http(s) feed URL
   */
  identifier: string;
  displayName: string;
  avatarUrl?: string;
  /** Link out to the source's home on its own platform. */
  homeUrl: string;
  addedAt: string; // ISO 8601
}

/** Result of resolving user input ("@hank.bsky.social", "r/rust", a URL...) before following. */
export type SourcePreview = Omit<Source, "id" | "addedAt">;

export type Media =
  | { type: "image"; url: string; thumbUrl?: string; alt?: string; width?: number; height?: number }
  | { type: "video"; url: string; thumbUrl?: string; alt?: string; width?: number; height?: number; durationSec?: number }
  /** External link card (bluesky external embed, reddit link post, etc.) */
  | { type: "link"; url: string; title?: string; description?: string; thumbUrl?: string };

export interface Author {
  name: string;
  handle?: string;
  avatarUrl?: string;
  url?: string;
}

/**
 * One post/video/entry, normalized across all sources.
 *
 * SECURITY: no field ever contains HTML meant to be rendered. `text` is plain
 * text (the server strips/converts HTML). The UI must render it as text and
 * may only linkify URLs. All URLs are http(s) only — the server drops others.
 */
export interface FeedItem {
  /** Stable, globally unique: `${kind}:${nativeId}` */
  id: string;
  sourceId: string;
  kind: SourceKind;
  publishedAt: string; // ISO 8601
  /** Canonical link out to the item on its own platform. */
  url: string;
  author: Author;
  title?: string;
  text?: string;
  media: Media[];
  /** Bluesky repost / reddit crosspost attribution. */
  repostedBy?: Author;
  /** Quoted post (bluesky quote, reddit crosspost parent). One level deep only. */
  quote?: Omit<FeedItem, "quote" | "sourceId" | "kindData">;
  kindData?: KindData;
}

export type KindData =
  | { kind: "bluesky"; likeCount?: number; repostCount?: number; replyCount?: number }
  | { kind: "youtube"; videoId: string; isShort?: boolean; durationSec?: number; viewCount?: number }
  | { kind: "reddit"; subreddit: string; score?: number; commentCount?: number; flair?: string; nsfw?: boolean; spoiler?: boolean }
  | { kind: "rss"; feedTitle?: string };

export interface SavedItem {
  item: FeedItem; // snapshot at save time — survives the source disappearing
  savedAt: string;
}

export interface ProfileSettings {
  /** How many already-read posts you may scroll back through. Default 5. */
  scrollback: number;
}

/**
 * Feed semantics: strictly chronological, OLDEST UNREAD FIRST (dripfeed's
 * "you will eventually be caught up" model). Reading advances a per-source
 * watermark, so adding a new source doesn't re-show or hide other sources' posts.
 */
export interface FeedResponse {
  /** Ascending by the server's order key (≈ publishedAt; late-arriving items sort by first-seen so they are never hidden behind a watermark). */
  items: FeedItem[];
  /** The last `scrollback` already-read items, for scrolling up. Ascending. */
  history: FeedItem[];
  /** True when there are no unread items beyond those in `items`. */
  caughtUp: boolean;
  /** Per-source fetch failures, so the UI can show "couldn't reach r/foo". */
  errors: { sourceId: string; message: string }[];
}

/* ---------- HTTP API (all JSON, all under /api, cookie session auth) ----------
 *
 * Every non-GET request must send `X-Dripfeed-Client: web` and a trusted Origin (CSRF).
 * Errors are `ApiErrorBody`.
 *
 * POST   /api/auth/sign-up  CredentialsRequest -> MeResponse   (409 if taken)
 * POST   /api/auth/sign-in  CredentialsRequest -> MeResponse   (401 on bad credentials)
 * POST   /api/auth/sign-out                -> 204
 * GET    /api/me                         -> MeResponse | 401
 * PATCH  /api/me/settings   ProfileSettings (partial) -> ProfileSettings
 *
 * GET    /api/sources                    -> Source[]
 * POST   /api/sources/resolve { kind, input } -> SourcePreview   (400 if unresolvable)
 * POST   /api/sources        { kind, input } -> Source
 * DELETE /api/sources/:id                -> 204
 *
 * GET    /api/feed?limit=20              -> FeedResponse
 * POST   /api/feed/read     ReadRequest  -> 204   (marks each item + everything older from its source as read)
 *
 * GET    /api/saves                      -> SavedItem[]  (newest saved first)
 * POST   /api/saves         SaveRequest  -> SavedItem   (server stores its own copy; client content is ignored)
 * DELETE /api/saves/:itemId              -> 204
 */
export interface AddSourceRequest {
  kind: SourceKind;
  input: string;
}
export type ReadRequest = { itemId: string } | { itemIds: string[] }; // itemIds: 1–100
export interface SaveRequest {
  item: Pick<FeedItem, "id">; // only the id is read
}
export interface MeResponse {
  user: { id: string; email: string };
  settings: ProfileSettings;
}
export interface CredentialsRequest {
  email: string;
  password: string;
}
export interface ApiErrorBody {
  error: string;
  code?: string;
}
