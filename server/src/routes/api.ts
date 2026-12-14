import { Hono, type Context } from "hono";
import type { z } from "zod";
import type { Auth } from "../auth.ts";
import { ResolveError } from "../adapters/util.ts";
import { FeedService, LimitError, NotFoundError, publicError } from "../feed/service.ts";
import { rateLimit } from "../http.ts";
import { AddSourceSchema, FeedQuerySchema, ReadSchema, SaveSchema, SettingsPatchSchema } from "../validation.ts";

type Env = { Variables: { userId: string; email: string } };

async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S> | Response> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ error: "invalid JSON" }, 400);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "invalid request", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
  return parsed.data;
}

export function apiRoutes(auth: Auth, svc: FeedService) {
  const api = new Hono<Env>();

  // Every route below requires a session; userId always comes from the session, never the request.
  api.use("*", async (c, next) => {
    const s = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!s) return c.json({ error: "unauthorized" }, 401);
    c.set("userId", s.user.id);
    c.set("email", s.user.email);
    c.header("cache-control", "no-store");
    return next();
  });

  const upstreamLimit = rateLimit({ windowMs: 60_000, max: 20, key: (c) => `up:${c.get("userId")}` });
  const feedLimit = rateLimit({ windowMs: 60_000, max: 60, key: (c) => `feed:${c.get("userId")}` });

  api.get("/me", (c) => c.json({ user: { id: c.get("userId"), email: c.get("email") }, settings: svc.getSettings(c.get("userId")) }));

  api.patch("/me/settings", async (c) => {
    const b = await body(c, SettingsPatchSchema);
    if (b instanceof Response) return b;
    return c.json(svc.updateSettings(c.get("userId"), b));
  });

  api.get("/sources", (c) => c.json(svc.listSources(c.get("userId"))));

  api.post("/sources/resolve", upstreamLimit, async (c) => {
    const b = await body(c, AddSourceSchema);
    if (b instanceof Response) return b;
    try {
      return c.json(await svc.resolve(b.kind, b.input));
    } catch (e) {
      return c.json({ error: publicError(e) }, 400);
    }
  });

  api.post("/sources", upstreamLimit, async (c) => {
    const b = await body(c, AddSourceSchema);
    if (b instanceof Response) return b;
    try {
      return c.json(await svc.follow(c.get("userId"), b.kind, b.input), 201);
    } catch (e) {
      if (e instanceof LimitError) return c.json({ error: e.message }, 409);
      return c.json({ error: publicError(e) }, 400);
    }
  });

  api.delete("/sources/:id", (c) => {
    svc.unfollow(c.get("userId"), c.req.param("id"));
    return c.body(null, 204);
  });

  api.get("/feed", feedLimit, async (c) => {
    const q = FeedQuerySchema.safeParse({ limit: c.req.query("limit") ?? undefined });
    if (!q.success) return c.json({ error: "invalid limit" }, 400);
    return c.json(await svc.feed(c.get("userId"), q.data.limit));
  });

  api.post("/feed/read", async (c) => {
    const b = await body(c, ReadSchema);
    if (b instanceof Response) return b;
    svc.markRead(c.get("userId"), "itemId" in b ? [b.itemId] : b.itemIds);
    return c.body(null, 204);
  });

  api.get("/saves", (c) => c.json(svc.listSaves(c.get("userId"))));

  api.post("/saves", async (c) => {
    const b = await body(c, SaveSchema);
    if (b instanceof Response) return b;
    return c.json(svc.save(c.get("userId"), b.item.id), 201);
  });

  // Item ids contain "/" and ":" (e.g. bluesky:at://did/…); clients must encodeURIComponent.
  api.delete("/saves/:itemId{.+}", (c) => {
    svc.unsave(c.get("userId"), c.req.param("itemId"));
    return c.body(null, 204);
  });

  api.onError((e, c) => {
    if (e instanceof NotFoundError) return c.json({ error: e.message }, 404);
    if (e instanceof LimitError) return c.json({ error: e.message }, 409);
    if (e instanceof ResolveError) return c.json({ error: e.message }, 400);
    console.error(e);
    return c.json({ error: "internal error" }, 500);
  });

  return api;
}
