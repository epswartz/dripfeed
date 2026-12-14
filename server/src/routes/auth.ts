import { Hono, type Context } from "hono";
import { z } from "zod";
import type { Auth } from "../auth.ts";
import type { FeedService } from "../feed/service.ts";

/**
 * Thin facade over Better Auth with the routes and shapes web/ uses:
 *   POST /api/auth/sign-up  { email, password } -> MeResponse   (409 if taken)
 *   POST /api/auth/sign-in  { email, password } -> MeResponse   (401 on bad creds)
 *   POST /api/auth/sign-out                     -> 204
 * Each call is forwarded as a real request to Better Auth's own endpoint, so
 * hashing, cookies, its CSRF checks and its rate limits all still apply.
 * Better Auth's native endpoints (/api/auth/sign-in/email, …) stay mounted too.
 */
const Credentials = z.object({ email: z.email().max(254), password: z.string().min(1).max(256) });

/** Headers Better Auth needs from the original request (cookies, origin, client IP…). */
function forwardHeaders(c: Context): Headers {
  const h = new Headers();
  for (const [k, v] of c.req.raw.headers) {
    if (k === "content-length" || k === "content-type") continue;
    h.set(k, v);
  }
  h.set("content-type", "application/json");
  return h;
}

/** Map Better Auth's `{ code, message }` errors to our `{ error, code }` shape. */
export async function authErrorBody(res: Response): Promise<{ error: string; code?: string }> {
  const data = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
  return { error: data.message || `Request failed (${res.status})`, ...(data.code ? { code: data.code.toLowerCase() } : {}) };
}

export function authFacade(auth: Auth, svc: FeedService) {
  const r = new Hono();

  const credentialed = (path: "/sign-up/email" | "/sign-in/email") => async (c: Context) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: "invalid JSON" }, 400);
    }
    const parsed = Credentials.safeParse(raw);
    if (!parsed.success) return c.json({ error: "Enter a valid email and password", code: "invalid_request" }, 400);
    const body = path === "/sign-up/email" ? { ...parsed.data, name: "" } : parsed.data;
    const url = new URL(c.req.url);
    url.pathname = `/api/auth${path}`;
    const res = await auth.handler(new Request(url, { method: "POST", headers: forwardHeaders(c), body: JSON.stringify(body) }));

    if (!res.ok) {
      const err = await authErrorBody(res);
      let status = res.status;
      if (err.code?.startsWith("user_already_exists")) status = 409;
      else if (err.code === "invalid_email_or_password") status = 401;
      return c.json(err, status as 400);
    }
    const data = (await res.json()) as { user: { id: string; email: string } };
    for (const cookie of res.headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
    return c.json({ user: { id: data.user.id, email: data.user.email }, settings: svc.getSettings(data.user.id) });
  };

  r.post("/sign-up", credentialed("/sign-up/email"));
  r.post("/sign-in", credentialed("/sign-in/email"));
  r.post("/sign-out", async (c) => {
    const url = new URL(c.req.url);
    const res = await auth.handler(new Request(url, { method: "POST", headers: forwardHeaders(c), body: "{}" }));
    for (const cookie of res.headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
    return c.body(null, 204);
  });
  return r;
}
