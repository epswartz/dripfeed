import type {
  AddSourceRequest,
  FeedItem,
  FeedResponse,
  ProfileSettings,
  SavedItem,
  Source,
  SourcePreview,
} from "@shared/types";

/** GET /api/me body. Not (yet) exported from shared/types.ts — see CONTRACT_NOTES.md. */
export interface Me {
  user: { id: string; email: string };
  settings: ProfileSettings;
}

export interface Credentials {
  email: string;
  password: string;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Mirrors the HTTP API documented in shared/types.ts. The UI only talks to
 * this interface, so it can run against FakeApiClient before the server exists.
 */
export interface ApiClient {
  /** Resolves to null when not signed in (HTTP 401). */
  getMe(): Promise<Me | null>;
  updateSettings(patch: Partial<ProfileSettings>): Promise<ProfileSettings>;

  /** Auth endpoints are placeholders until server/ picks its auth library. */
  signIn(creds: Credentials): Promise<Me>;
  signUp(creds: Credentials): Promise<Me>;
  signOut(): Promise<void>;

  listSources(): Promise<Source[]>;
  resolveSource(req: AddSourceRequest): Promise<SourcePreview>;
  addSource(req: AddSourceRequest): Promise<Source>;
  removeSource(id: string): Promise<void>;

  getFeed(limit?: number): Promise<FeedResponse>;
  markRead(itemId: string): Promise<void>;

  listSaves(): Promise<SavedItem[]>;
  save(item: FeedItem): Promise<SavedItem>;
  unsave(itemId: string): Promise<void>;
}
