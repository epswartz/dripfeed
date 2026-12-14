import { beforeEach, describe, expect, it } from "vitest";
import type { FeedResponse, SavedItem, Source } from "../../shared/types.ts";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { openDb } from "../src/db/client.ts";
import { fakeFetch, fixture } from "./helpers.ts";

const ORIGIN = "http://localhost:8787";
const NOW = Date.parse("2026-12-10T12:00:00Z");

function setup(extraEnv: Record<string, string> = {}) {
  const cfg = loadConfig({ NODE_ENV: "test", BETTER_AUTH_SECRET: "x".repeat(40), BASE_URL: ORIGIN, DATABASE_PATH: ":memory:", ...extraEnv });
  const db = openDb(":memory:");
  const fetch = fakeFetch({
    "https://blog.example/feed.xml": { body: fixture("rss-hostile.xml"), contentType: "application/rss+xml" },
    "https://atom.example/feed.xml": { body: fixture("atom-sample.xml"), contentType: "application/atom+xml" },
    "https://techcrunch.example/feed": { body: fixture("rss-techcrunch.xml"), contentType: "application/rss+xml" },
    "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile": { body: fixture("bluesky-profile.json"), contentType: "application/json" },
    "https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed": { body: fixture("bluesky-edge-cases.json"), contentType: "application/json" },
  });
  const { app } = createApp({ cfg, db, fetch, now: () => NOW });
  return { app, fetch };
}

type App = ReturnType<typeof setup>["app"];

const WEB = { origin: ORIGIN, "content-type": "application/json", "x-dripfeed-client": "web" };
const PW = "correct horse battery staple";

async function signUp(app: App, email: string) {
  const res = await app.request("/api/auth/sign-up", { method: "POST", headers: WEB, body: JSON.stringify({ email, password: PW }) });
  expect(res.status).toBe(200);
  const setCookie = res.headers.getSetCookie();
  expect(setCookie.join(";")).toMatch(/HttpOnly/i);
  expect(setCookie.join(";")).toMatch(/SameSite=Lax/i);
  const body = (await res.json()) as Record<string, unknown>;
  expect(body.token).toBeUndefined(); // session token never exposed to page JS
  expect(body).toMatchObject({ user: { email }, settings: { scrollback: 5 } });
  return setCookie.map((c) => c.split(";")[0]).join("; ");
}

function client(app: App, cookie: string) {
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method,
      headers: { cookie, origin: ORIGIN, "x-dripfeed-client": "web", ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  return {
    cookie,
    call,
    get: async <T>(p: string) => {
      const r = await call("GET", p);
      expect(r.status).toBe(200);
      return (await r.json()) as T;
    },
  };
}

describe("API", () => {
  let app: App;
  let fetch: ReturnType<typeof setup>["fetch"];
  let A: ReturnType<typeof client>;
  let B: ReturnType<typeof client>;

  beforeEach(async () => {
    ({ app, fetch } = setup());
    A = client(app, await signUp(app, "a@example.com"));
    B = client(app, await signUp(app, "b@example.com"));
  });

  it("requires a session", async () => {
    for (const p of ["/api/me", "/api/feed", "/api/sources", "/api/saves"]) {
      expect((await app.request(p)).status).toBe(401);
    }
  });

  it("GET /api/me returns user + default settings; PATCH validates", async () => {
    const me = await A.get<{ user: { email: string }; settings: { scrollback: number } }>("/api/me");
    expect(me).toMatchObject({ user: { email: "a@example.com" }, settings: { scrollback: 5 } });
    expect((await A.call("PATCH", "/api/me/settings", { scrollback: 2 })).status).toBe(200);
    expect((await A.call("PATCH", "/api/me/settings", { scrollback: -1 })).status).toBe(400);
    expect((await A.call("PATCH", "/api/me/settings", { scrollback: 1, isAdmin: true })).status).toBe(400);
    expect((await B.get<{ settings: { scrollback: number } }>("/api/me")).settings.scrollback).toBe(5);
  });

  it("follow -> feed -> read -> history, oldest unread first", async () => {
    const r = await A.call("POST", "/api/sources", { kind: "rss", input: "https://blog.example/feed.xml" });
    expect(r.status).toBe(201);
    const src = (await r.json()) as Source;
    expect(src).toMatchObject({ kind: "rss", identifier: "https://blog.example/feed.xml", displayName: "Hostile Blog" });

    expect((await A.get<FeedResponse>("/api/feed?limit=1")).caughtUp).toBe(false); // more unread beyond `items`
    let feed = await A.get<FeedResponse>("/api/feed");
    expect(feed.items.map((i) => i.url)).toEqual(["https://blog.example/posts/1", "https://blog.example/posts/3"]);
    expect(feed.items.every((i) => i.sourceId === src.id)).toBe(true);
    expect(feed.caughtUp).toBe(true); // nothing unread beyond these two

    expect((await A.call("POST", "/api/feed/read", { itemId: feed.items[0]!.id })).status).toBe(204);
    feed = await A.get<FeedResponse>("/api/feed");
    expect(feed.items.map((i) => i.url)).toEqual(["https://blog.example/posts/3"]);
    expect(feed.history.map((i) => i.url)).toEqual(["https://blog.example/posts/1"]);

    await A.call("POST", "/api/feed/read", { itemId: feed.items[0]!.id });
    feed = await A.get<FeedResponse>("/api/feed");
    expect(feed).toMatchObject({ items: [], caughtUp: true });
  });

  it("N users following the same source share one source and one upstream fetch", async () => {
    const a = (await (await A.call("POST", "/api/sources", { kind: "rss", input: "https://blog.example/feed.xml" })).json()) as Source;
    const b = (await (await B.call("POST", "/api/sources", { kind: "rss", input: "https://blog.example/feed.xml" })).json()) as Source;
    expect(a.id).toBe(b.id);
    await A.get("/api/feed");
    await B.get("/api/feed");
    // resolve(A) + initial fetch + resolve(B); feed calls hit the TTL cache.
    expect(fetch.calls.filter((u) => u === "https://blog.example/feed.xml").length).toBe(3);
  });

  it("authz: B cannot see, read, save, or unfollow A's things", async () => {
    const src = (await (await A.call("POST", "/api/sources", { kind: "rss", input: "https://blog.example/feed.xml" })).json()) as Source;
    const itemId = (await A.get<FeedResponse>("/api/feed")).items[0]!.id;
    expect((await A.call("POST", "/api/saves", { item: { id: itemId } })).status).toBe(201);

    expect(await B.get<Source[]>("/api/sources")).toEqual([]);
    expect((await B.get<FeedResponse>("/api/feed")).items).toEqual([]);
    expect(await B.get<SavedItem[]>("/api/saves")).toEqual([]);
    expect((await B.call("DELETE", `/api/sources/${src.id}`)).status).toBe(404);
    expect((await B.call("POST", "/api/feed/read", { itemId })).status).toBe(404);
    expect((await B.call("POST", "/api/saves", { item: { id: itemId } })).status).toBe(404);
    expect((await B.call("DELETE", `/api/saves/${encodeURIComponent(itemId)}`)).status).toBe(404);

    // A's state is untouched.
    expect((await A.get<Source[]>("/api/sources")).map((s) => s.id)).toEqual([src.id]);
    expect((await A.get<SavedItem[]>("/api/saves")).map((s) => s.item.id)).toEqual([itemId]);
    expect((await A.get<FeedResponse>("/api/feed")).items[0]!.id).toBe(itemId);
  });

  it("saves snapshot the server's copy, never client-supplied content", async () => {
    await A.call("POST", "/api/sources", { kind: "rss", input: "https://blog.example/feed.xml" });
    const real = (await A.get<FeedResponse>("/api/feed")).items[0]!;
    const evil = { ...real, text: "<img src=x onerror=alert(1)>", url: "javascript:alert(1)" };
    const saved = (await (await A.call("POST", "/api/saves", { item: evil })).json()) as SavedItem;
    expect(saved.item.text).toBe(real.text);
    expect(saved.item.url).toBe(real.url);
    // Saves survive unfollowing.
    await A.call("DELETE", `/api/sources/${real.sourceId}`);
    expect((await A.get<SavedItem[]>("/api/saves"))[0]!.item.id).toBe(real.id);
    expect((await A.call("POST", "/api/saves", { item: { id: "rss:does-not-exist" } })).status).toBe(404);
  });

  it("item ids with slashes (bluesky at:// URIs) work in DELETE /api/saves/:itemId", async () => {
    const r = await A.call("POST", "/api/sources", { kind: "bluesky", input: "@alice.test" });
    expect(r.status).toBe(201);
    const items = (await A.get<FeedResponse>("/api/feed")).items;
    const bsky = items.find((i) => i.id.startsWith("bluesky:at://"))!;
    expect(bsky).toBeDefined();
    expect((await A.call("POST", "/api/saves", { item: { id: bsky.id } })).status).toBe(201);
    expect((await A.call("DELETE", `/api/saves/${encodeURIComponent(bsky.id)}`)).status).toBe(204);
    expect(await A.get<SavedItem[]>("/api/saves")).toEqual([]);
  });

  it("unfollow removes the source's items from the feed (other sources unaffected)", async () => {
    const s1 = (await (await A.call("POST", "/api/sources", { kind: "rss", input: "https://blog.example/feed.xml" })).json()) as Source;
    await A.call("POST", "/api/sources", { kind: "rss", input: "https://atom.example/feed.xml" });
    expect((await A.get<FeedResponse>("/api/feed")).items.length).toBe(3);
    expect((await A.call("DELETE", `/api/sources/${s1.id}`)).status).toBe(204);
    const feed = await A.get<FeedResponse>("/api/feed");
    expect(feed.items.map((i) => i.url)).toEqual(["https://atom.example/2026/first"]);
  });

  it("auth facade: sign-in / duplicate sign-up / bad password / sign-out", async () => {
    const dup = await app.request("/api/auth/sign-up", { method: "POST", headers: WEB, body: JSON.stringify({ email: "a@example.com", password: PW }) });
    expect(dup.status).toBe(409);
    expect(((await dup.json()) as { error: string }).error).toBeTruthy();
    const bad = await app.request("/api/auth/sign-in", { method: "POST", headers: WEB, body: JSON.stringify({ email: "a@example.com", password: "nope nope nope" }) });
    expect(bad.status).toBe(401);
    expect(await bad.json()).toMatchObject({ error: expect.any(String), code: "invalid_email_or_password" });
    const short = await app.request("/api/auth/sign-up", { method: "POST", headers: WEB, body: JSON.stringify({ email: "c@example.com", password: "short" }) });
    expect(short.status).toBe(400);
    expect(await short.json()).toMatchObject({ error: expect.any(String) });

    const ok = await app.request("/api/auth/sign-in", { method: "POST", headers: WEB, body: JSON.stringify({ email: "a@example.com", password: PW }) });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ user: { email: "a@example.com" }, settings: { scrollback: 5 } });
    const cookie = ok.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const C = client(app, cookie);
    expect((await C.call("GET", "/api/me")).status).toBe(200);
    // UI's sign-out sends no body and no content-type.
    const out = await app.request("/api/auth/sign-out", { method: "POST", headers: { cookie, origin: ORIGIN, "x-dripfeed-client": "web" } });
    expect(out.status).toBe(204);
    expect((await C.call("GET", "/api/me")).status).toBe(401);
  });

  it("CSRF: requires X-Dripfeed-Client on every non-GET /api request, auth included", async () => {
    const noHeader = await app.request("/api/me/settings", { method: "PATCH", headers: { cookie: A.cookie, origin: ORIGIN, "content-type": "application/json" }, body: "{}" });
    expect(noHeader.status).toBe(403);
    const signIn = await app.request("/api/auth/sign-in", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ email: "a@example.com", password: PW }) });
    expect(signIn.status).toBe(403);
    const native = await app.request("/api/auth/sign-in/email", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ email: "a@example.com", password: PW }) });
    expect(native.status).toBe(403);
    expect((await A.call("DELETE", "/api/saves/x", undefined, { "x-dripfeed-client": "" })).status).toBe(403);
  });

  it("batch read via { itemIds }", async () => {
    await A.call("POST", "/api/sources", { kind: "rss", input: "https://blog.example/feed.xml" });
    await A.call("POST", "/api/sources", { kind: "rss", input: "https://atom.example/feed.xml" });
    const ids = (await A.get<FeedResponse>("/api/feed")).items.map((i) => i.id);
    expect(ids.length).toBe(3);
    expect((await A.call("POST", "/api/feed/read", { itemIds: ids })).status).toBe(204);
    expect(await A.get<FeedResponse>("/api/feed")).toMatchObject({ items: [], caughtUp: true });
    expect((await A.call("POST", "/api/feed/read", { itemIds: [] })).status).toBe(400);
  });

  it("upgrades http:// media to https://", async () => {
    await A.call("POST", "/api/sources", { kind: "rss", input: "https://techcrunch.example/feed" });
    const feed = await A.get<FeedResponse>("/api/feed?limit=100");
    const media = [...feed.items, ...feed.history].flatMap((i) => i.media);
    expect(media.length).toBeGreaterThan(0);
    expect(media.every((m) => m.type !== "image" || m.url.startsWith("https://"))).toBe(true);
  });

  it("CSRF: rejects foreign/missing Origin and non-JSON bodies", async () => {
    expect((await A.call("PATCH", "/api/me/settings", { scrollback: 1 }, { origin: "https://evil.example" })).status).toBe(403);
    const noOrigin = await app.request("/api/me/settings", { method: "PATCH", headers: { cookie: A.cookie, "content-type": "application/json", "x-dripfeed-client": "web" }, body: "{}" });
    expect(noOrigin.status).toBe(403);
    const sameOriginNoHeader = await app.request("/api/me/settings", {
      method: "PATCH",
      headers: { cookie: A.cookie, "content-type": "application/json", "sec-fetch-site": "same-origin", "x-dripfeed-client": "web" },
      body: "{}",
    });
    expect(sameOriginNoHeader.status).toBe(200);
    const crossSiteNoOrigin = await app.request("/api/me/settings", {
      method: "PATCH",
      headers: { cookie: A.cookie, "content-type": "application/json", "sec-fetch-site": "cross-site", "x-dripfeed-client": "web" },
      body: "{}",
    });
    expect(crossSiteNoOrigin.status).toBe(403);
    const r = await app.request("/api/me/settings", {
      method: "PATCH",
      headers: { cookie: A.cookie, origin: ORIGIN, "x-dripfeed-client": "web", "content-type": "text/plain" },
      body: JSON.stringify({ scrollback: 1 }),
    });
    expect(r.status).toBe(415);
  });

  it("validates inputs and reports disabled kinds", async () => {
    expect((await A.call("POST", "/api/sources", { kind: "myspace", input: "x" })).status).toBe(400);
    expect((await A.call("POST", "/api/sources", { kind: "rss", input: "" })).status).toBe(400);
    const red = await A.call("POST", "/api/sources/resolve", { kind: "reddit", input: "r/rust" });
    expect(red.status).toBe(400);
    expect(((await red.json()) as { error: string }).error).toMatch(/unavailable/);
    expect((await A.call("GET", "/api/feed?limit=1000")).status).toBe(400);
  });

  it("SSRF: custom RSS to internal addresses is refused (real guarded fetcher)", async () => {
    const cfg = loadConfig({ NODE_ENV: "test", BETTER_AUTH_SECRET: "x".repeat(40), BASE_URL: ORIGIN });
    const { app: realApp } = createApp({ cfg, db: openDb(":memory:") });
    const C = client(realApp, await signUp(realApp, "c@example.com"));
    for (const input of ["http://127.0.0.1/feed", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://localhost/feed", "file:///etc/passwd"]) {
      const r = await C.call("POST", "/api/sources/resolve", { kind: "rss", input });
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: string }).error).toMatch(/isn't allowed|http\(s\)/);
    }
  });

  it("security headers on API responses", async () => {
    const r = await A.call("GET", "/api/me");
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("auth rate limiting", () => {
  it("limits sign-in attempts per IP", async () => {
    process.env.DRIPFEED_TEST_RATE_LIMIT = "1";
    try {
      const { app } = setup();
      const statuses: number[] = [];
      for (let i = 0; i < 8; i++) {
        const r = await app.request("/api/auth/sign-in", {
          method: "POST",
          headers: { ...WEB, "x-forwarded-for": "203.0.113.9" },
          body: JSON.stringify({ email: "nobody@example.com", password: "wrong password!!" }),
        });
        statuses.push(r.status);
      }
      expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
      expect(statuses.slice(5)).toContain(429);
    } finally {
      delete process.env.DRIPFEED_TEST_RATE_LIMIT;
    }
  });
});
