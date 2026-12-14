import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { serveStatic } from "@hono/node-server/serve-static";
import { createAdapters } from "./adapters/index.ts";
import type { AdapterRegistry } from "./adapters/types.ts";
import { createAuth } from "./auth.ts";
import type { Config } from "./config.ts";
import type { DB } from "./db/client.ts";
import { FeedService } from "./feed/service.ts";
import { apiCsrf, apiHeaders, webHeaders } from "./http.ts";
import { createSafeFetch, HostLimiter, type SafeFetch } from "./net/fetch.ts";
import { apiRoutes } from "./routes/api.ts";
import { authErrorBody, authFacade } from "./routes/auth.ts";

export interface AppDeps {
  cfg: Config;
  db: DB;
  /** Injected in tests (fixtures); defaults to the real adapters. */
  adapters?: AdapterRegistry;
  /** Injected in tests; defaults to the SSRF-guarded fetcher. */
  fetch?: SafeFetch;
  now?: () => number;
}

export function createApp({ cfg, db, adapters, fetch, now = Date.now }: AppDeps) {
  const trusted = [new URL(cfg.BASE_URL).origin, ...cfg.TRUSTED_ORIGINS];
  const auth = createAuth(db, cfg);
  const safeFetch =
    fetch ??
    createSafeFetch({
      userAgent: `dripfeed/3.0 (+${cfg.UPSTREAM_CONTACT})`,
      // Politeness: Reddit asks for <= ~1 req/s unauthenticated; others get light spacing.
      limiter: new HostLimiter({ "reddit.com": 1500, "youtube.com": 250, "bsky.app": 100 }),
    });
  const svc = new FeedService(db, adapters ?? createAdapters(cfg), { fetch: safeFetch, now });

  const app = new Hono();
  app.use("/api/*", apiHeaders, bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "body too large" }, 413) }));
  app.get("/api/health", (c) => c.json({ ok: true }));
  // CSRF gate for EVERY state-changing /api request, auth included (Better Auth adds its own checks).
  app.use("/api/*", apiCsrf(trusted));
  app.route("/api/auth", authFacade(auth, svc));
  app.on(["GET", "POST"], "/api/auth/*", async (c) => normalizeAuthResponse(await auth.handler(c.req.raw)));
  app.route("/api", apiRoutes(auth, svc));
  app.all("/api/*", (c) => c.json({ error: "not found" }, 404));

  if (cfg.WEB_DIST) {
    app.use("*", webHeaders);
    app.use("*", serveStatic({ root: cfg.WEB_DIST }));
    app.get("*", serveStatic({ root: cfg.WEB_DIST, path: "index.html" })); // SPA fallback
  }
  return { app, auth, svc };
}

/**
 * For Better Auth's native endpoints: errors become our `{ error, code }` shape,
 * and the session token it echoes in sign-in/up bodies is dropped (the browser
 * only needs the httpOnly cookie; page JS never gets the token).
 */
async function normalizeAuthResponse(res: Response): Promise<Response> {
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) return res;
  if (!res.ok) {
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    return new Response(JSON.stringify(await authErrorBody(res)), { status: res.status, headers });
  }
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(text, res);
  }
  if (body && typeof body === "object" && "token" in body) delete (body as { token?: unknown }).token;
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify(body), { status: res.status, statusText: res.statusText, headers });
}
