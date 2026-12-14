import type { MiddlewareHandler } from "hono";
import { secureHeaders } from "hono/secure-headers";

/**
 * CSRF for every state-changing /api request (Better Auth additionally checks
 * its own endpoints):
 *  1. the custom header `X-Dripfeed-Client: web` is required — browsers can't
 *     send it cross-site without a CORS preflight, which we never grant;
 *  2. Origin must be in the trusted list, or — if a browser omitted Origin —
 *     Sec-Fetch-Site must be same-origin;
 *  3. requests with a body must be application/json;
 *  4. session cookies are SameSite=Lax + httpOnly (set by Better Auth).
 */
export function apiCsrf(trustedOrigins: string[]): MiddlewareHandler {
  const allowed = new Set(trustedOrigins);
  return async (c, next) => {
    if (/^(GET|HEAD|OPTIONS)$/.test(c.req.method)) return next();
    if (c.req.header("x-dripfeed-client") !== "web") return c.json({ error: "missing client header", code: "csrf" }, 403);
    const origin = c.req.header("origin");
    const site = c.req.header("sec-fetch-site");
    const ok = origin ? allowed.has(origin) : site === "same-origin";
    if (!ok) return c.json({ error: "cross-origin request rejected", code: "csrf" }, 403);
    // Anything that declares a content type or carries a body must be JSON; bodyless POST/DELETE is fine.
    const len = c.req.header("content-length");
    const ctype = c.req.header("content-type");
    const hasBody = (len !== undefined && len !== "0") || c.req.header("transfer-encoding") !== undefined;
    if ((ctype !== undefined || hasBody) && !/^application\/json\b/i.test(ctype ?? "")) {
      return c.json({ error: "content-type must be application/json" }, 415);
    }
    return next();
  };
}

/**
 * Small fixed-window limiter for expensive API calls (anything that makes the
 * server fetch upstream). Keyed by user id. In-memory: fine for one instance.
 */
export function rateLimit(opts: { windowMs: number; max: number; key: (c: Parameters<MiddlewareHandler>[0]) => string }): MiddlewareHandler {
  const hits = new Map<string, { n: number; reset: number }>();
  return async (c, next) => {
    const now = Date.now();
    const k = opts.key(c);
    let h = hits.get(k);
    if (!h || h.reset <= now) {
      h = { n: 0, reset: now + opts.windowMs };
      hits.set(k, h);
      if (hits.size > 10_000) for (const [kk, v] of hits) if (v.reset <= now) hits.delete(kk);
    }
    if (++h.n > opts.max) {
      c.header("retry-after", String(Math.ceil((h.reset - now) / 1000)));
      return c.json({ error: "too many requests" }, 429);
    }
    return next();
  };
}

/** API responses: nothing may be rendered or framed. */
export const apiHeaders = secureHeaders({
  contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] },
  crossOriginResourcePolicy: "same-origin",
  referrerPolicy: "no-referrer",
  crossOriginOpenerPolicy: "same-origin",
  strictTransportSecurity: "max-age=63072000; includeSubDomains",
  xFrameOptions: "DENY",
});

/**
 * The web app (if served by this process). This is the policy web/ was verified
 * against (web/CONTRACT_NOTES.md): no inline script/style, Trusted Types on,
 * images from any https host, only the privacy-enhanced YouTube embed framed.
 */
const WEB_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' https:",
  "connect-src 'self'",
  "frame-src https://www.youtube-nocookie.com",
  "font-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
  "upgrade-insecure-requests",
].join("; ");

export const webHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  c.header("content-security-policy", WEB_CSP);
  c.header("referrer-policy", "strict-origin-when-cross-origin");
  c.header("x-content-type-options", "nosniff");
  c.header("x-frame-options", "DENY");
  c.header("cross-origin-opener-policy", "same-origin");
  c.header("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()");
  c.header("strict-transport-security", "max-age=63072000; includeSubDomains");
};
