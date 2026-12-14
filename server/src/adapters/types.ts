import type { FeedItem, SourceKind, SourcePreview } from "../../../shared/types.ts";
import type { SafeFetch } from "../net/fetch.ts";

export interface AdapterContext {
  fetch: SafeFetch;
  now: () => number;
}

/** Minimal view of a stored source an adapter needs to fetch it. */
export interface SourceRef {
  id: string;
  kind: SourceKind;
  identifier: string;
  displayName: string;
}

export interface Adapter {
  kind: SourceKind;
  /** Cache TTL for this kind; N followers share one fetch per TTL. */
  ttlMs: number;
  /** Turn user input ("@alice.bsky.social", "r/rust", URL…) into a canonical preview. Throws ResolveError. */
  resolve(input: string, ctx: AdapterContext): Promise<SourcePreview>;
  /** Fetch + normalize recent items. Items are FeedItems with publishedAt already clamped. */
  fetchItems(source: SourceRef, ctx: AdapterContext): Promise<FeedItem[]>;
}

export type AdapterRegistry = Partial<Record<SourceKind, Adapter>>;
