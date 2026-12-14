import type {
  AddSourceRequest,
  FeedItem,
  FeedResponse,
  ProfileSettings,
  ReadRequest,
  SavedItem,
  SaveRequest,
  Source,
  SourcePreview,
} from "@shared/types";
import { ApiError, type ApiClient, type Credentials, type Me } from "./ApiClient";

/** Talks to the real backend. Cookie session auth → credentials: "include". */
export class HttpApiClient implements ApiClient {
  private readonly base: string;

  constructor(base = "/api") {
    this.base = base.replace(/\/+$/, "");
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    // Custom header: forces a CORS preflight for cross-site requests, so the
    // server can reject mutating requests without it (CSRF defence; see CONTRACT_NOTES.md).
    const headers: Record<string, string> = { Accept: "application/json", "X-Dripfeed-Client": "web" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        method,
        headers,
        credentials: "include",
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, "Can't reach dripfeed. Check your connection.");
    }
    if (res.status === 204) return undefined as T;
    const isJson = res.headers.get("content-type")?.includes("application/json") ?? false;
    const data: unknown = isJson ? await res.json().catch(() => undefined) : undefined;
    if (!res.ok) {
      const msg =
        data && typeof data === "object" && "error" in data && typeof data.error === "string"
          ? data.error
          : `Request failed (${res.status})`;
      throw new ApiError(res.status, msg);
    }
    return data as T;
  }

  async getMe(): Promise<Me | null> {
    try {
      return await this.request<Me>("GET", "/me");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  }
  updateSettings(patch: Partial<ProfileSettings>) {
    return this.request<ProfileSettings>("PATCH", "/me/settings", patch);
  }

  // Placeholder auth routes — see CONTRACT_NOTES.md.
  signIn(creds: Credentials) {
    return this.request<Me>("POST", "/auth/sign-in", creds);
  }
  signUp(creds: Credentials) {
    return this.request<Me>("POST", "/auth/sign-up", creds);
  }
  signOut() {
    return this.request<void>("POST", "/auth/sign-out");
  }

  listSources() {
    return this.request<Source[]>("GET", "/sources");
  }
  resolveSource(req: AddSourceRequest) {
    return this.request<SourcePreview>("POST", "/sources/resolve", req);
  }
  addSource(req: AddSourceRequest) {
    return this.request<Source>("POST", "/sources", req);
  }
  removeSource(id: string) {
    return this.request<void>("DELETE", `/sources/${encodeURIComponent(id)}`);
  }

  getFeed(limit = 20) {
    return this.request<FeedResponse>("GET", `/feed?limit=${encodeURIComponent(limit)}`);
  }
  markRead(itemId: string) {
    const body: ReadRequest = { itemId };
    return this.request<void>("POST", "/feed/read", body);
  }

  listSaves() {
    return this.request<SavedItem[]>("GET", "/saves");
  }
  save(item: FeedItem) {
    const body: SaveRequest = { item };
    return this.request<SavedItem>("POST", "/saves", body);
  }
  unsave(itemId: string) {
    return this.request<void>("DELETE", `/saves/${encodeURIComponent(itemId)}`);
  }
}
