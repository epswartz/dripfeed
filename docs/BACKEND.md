# dripfeed v3 — backend (`server/`)

## Decision

**One Node 22 process: Hono 4 (HTTP) + Better Auth 1.7 (accounts and sessions) + Drizzle ORM over SQLite (better-sqlite3) + Zod 4 (validation) + undici (outbound HTTP behind our SSRF guard).** It is deployed as one container with a persistent volume (Fly.io or any container host) and serves `web/dist` from the same origin.

| Concern | Choice | Why |
|---|---|---|
| Auth | **Better Auth** (email + password) | A maintained library, not hand-written code. It handles scrypt hashing, session tokens, signed httpOnly cookies, Origin / Fetch-Metadata CSRF checks on its own endpoints, and DB-backed rate limits. Lucia was deprecated, and Clerk or Supabase Auth would add a second vendor for one form. |
| HTTP | **Hono 4.13** | Small, built on web standards, with built-in `secureHeaders` and `bodyLimit`. Hono 5.0 shipped 2026-12-08, so we stay on the mature 4.x line and move to 5 later. |
| DB | **Drizzle + SQLite**, SQL migrations in `server/drizzle/` | Typed schema and query builder with no string SQL. SQLite costs nothing to run on one box, and Drizzle can move to Postgres if we ever need it. |
| Validation | **Zod 4** at every boundary | Request bodies and query strings are validated, and every normalized `FeedItem` is checked again against a Zod mirror of `shared/types.ts` before it is cached. |
| Feeds | **feedsmith** (RSS / Atom / RDF / JSON Feed), **html-to-text** + **htmlparser2** (HTML to plain text, first `<img>`), **entities** | Vetted parsers. We never parse HTML with regexes and never pass HTML through. |
| SSRF | **ipaddr.js** range classification + undici `connect.lookup` hook | We resolve DNS once, refuse the request if *any* address is non-public, and connect to that exact address, so DNS rebinding has no window to exploit. |

**Why not Cloudflare Workers + D1?** It is the cheapest option, but Workers cannot pin DNS or inspect the address a `fetch` connects to, so our SSRF guard would depend on the platform's behaviour. Reddit and YouTube also often block Cloudflare's egress IPs.
**Why not Supabase (Auth + RLS)?** RLS is excellent, but the feed fetcher (CORS proxy, SSRF guard) would still need a server. That means two systems for a small app.

**Tradeoffs we accept:**
- It runs as a single instance. The in-flight fetch dedupe, the per-host politeness limiter and the API rate limiter all live in memory. Better Auth's limiter is stored in the DB.
- SQLite runs on one volume, so backups need Litestream or volume snapshots.
- To scale out you would need Postgres (a Drizzle dialect swap plus regenerated migrations) and a shared limiter.

## Running it

```sh
cd server && npm install && npm run dev     # http://127.0.0.1:8787, creates server/.env with a random dev secret
npm run check                               # typecheck + tests
```

For the UI in dev, have Vite proxy `/api` to `http://127.0.0.1:8787`. The browser's Origin will be `http://localhost:5173`, which is already in `TRUSTED_ORIGINS` in `.env.example`. With the proxy the cookie is same-origin, so no CORS is configured anywhere.

### Deploying

You need:
1. **Env:** `NODE_ENV=production`, `BASE_URL=https://<domain>` (it must be https; this turns on `Secure` and `__Secure-` cookies), `BETTER_AUTH_SECRET` (`openssl rand -base64 32`, stored as a platform secret and never in the repo), `DATABASE_PATH=/data/dripfeed.db` on a persistent volume, `CLIENT_IP_HEADER` (`fly-client-ip` on Fly, `cf-connecting-ip` behind Cloudflare; otherwise auth rate limits share one bucket), `WEB_DIST` if this process serves the UI, and `UPSTREAM_CONTACT` (a URL or email for upstream User-Agents).
2. **Build:** `docker build -f server/Dockerfile .` from the repo root. Migrations run automatically at boot.
3. **Hosting:** one small machine plus a 1 GB volume should cost a few dollars a month. TLS terminates at the platform proxy.
4. **Egress** to `public.api.bsky.app`, `www.youtube.com`, and arbitrary hosts for custom RSS. Do **not** put an outbound HTTP proxy in front of the fetcher. The SSRF guard checks the address the socket connects to, and a proxy would bypass that.

## Security model (what is enforced where)

- **Sessions.** Better Auth issues httpOnly, `SameSite=Lax` cookies (with `Secure` in prod), valid for 30 days and sliding daily. We strip the session token that Better Auth echoes in sign-in/up JSON bodies, so page JS never sees it.
- **CSRF.** These rules apply to every non-GET `/api/*` request, including auth.
  - The request must carry **`X-Dripfeed-Client: web`**. A cross-site page can only send a custom header after a CORS preflight, and we never grant CORS.
  - It must also carry an `Origin` from the trusted list, or `Sec-Fetch-Site: same-origin` if no Origin is sent.
  - Any request with a Content-Type or a body must be `application/json`. Bodyless POST/DELETE is allowed.
  - Better Auth also runs its own Origin and Fetch-Metadata checks.
- **Rate limits.**
  - Better Auth: sign-in 5/min/IP, sign-up 5/h/IP, change-password 5/min, delete-user 3/min, everything else 60/min.
  - Our API: anything that triggers upstream fetches (`/sources`, `/sources/resolve`) is limited to 20/min/user, and `/feed` to 60/min/user.
- **Authorization.** `userId` always comes from the session.
  - Sources are global and deduplicated. A user's access goes through `subscription(userId, sourceId)`.
  - Reads and saves only resolve items in sources the caller follows.
  - Saves and settings are keyed by `(userId, …)`.
  - Tests check that user B cannot list, read, save or unfollow anything of user A's.
- **SSRF.** Every upstream request, including Bluesky, YouTube and Reddit, goes through `src/net/fetch.ts`:
  - http(s) only, no credentials in the URL, ports 80/443/8080/8443 only.
  - DNS-pinned public-unicast check. It blocks loopback, RFC1918, link-local (including the 169.254.169.254 metadata address), CGNAT, ULA `fc00::/7`, IPv4-mapped / NAT64 / 6to4 / Teredo, multicast and reserved ranges. For IPv6, only `2000::/3` is allowed.
  - Manual redirects, at most 3, each re-validated.
  - A 10 s total deadline and a cap on decoded body size (5 MB), enforced while streaming, so gzip bombs are covered.
  - A content-type allowlist.
- **Content.** Adapters emit plain text only (html-to-text, which drops script, style, iframe and img). Reddit Markdown is rendered by `marked`, with raw HTML escaped and non-http link targets dropped, and then goes through the same html-to-text step. http:// image, thumbnail and avatar URLs are upgraded to https://. Every URL goes through an http(s)-only filter, and every item is Zod-validated before it is cached. Saves snapshot the **server's** cached copy; the client body supplies only `item.id`.
- **Headers.**
  - API responses: CSP `default-src 'none'; frame-ancestors 'none'`, `nosniff`, `X-Frame-Options: DENY`, HSTS, `Cache-Control: no-store`.
  - The web app, when served here, gets exactly the policy web/ verified (`web/CONTRACT_NOTES.md`): `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https:; connect-src 'self'; frame-src https://www.youtube-nocookie.com; font-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; require-trusted-types-for 'script'; trusted-types 'none'; upgrade-insecure-requests`. It also gets COOP `same-origin`, a Permissions-Policy, HSTS, `nosniff` and a strict-origin referrer policy.
- **Secrets.** Only `.env.example` is committed. Config is validated by Zod at boot, and the server refuses to start without a secret of at least 32 characters, or with a non-https `BASE_URL` in production.
- **Known moderate `npm audit` finding:** esbuild ≤0.24 inside the **dev-only** `drizzle-kit`. It is not shipped at runtime.

## Feed semantics

- **Caching.** Sources are global and keyed by `(kind, identifier)`, so N users following r/foo trigger 1 upstream fetch per TTL. The TTLs are Bluesky 5 min, YouTube 15 min, Reddit 15 min and RSS 20 min. Concurrent refreshes share one in-flight promise. After a failed fetch we wait 2 min before retrying. Per-host spacing is Reddit 1.5 s, YouTube 250 ms and Bluesky 100 ms.
- **Order.** Each cached item gets a fixed order key `sortAt` the first time we see it. This is normally `publishedAt`, clamped to ≤ now so a future-dated post can't jump the watermark. **Late arrivals** are the exception: an item dated before something we already had from that source (slow RSS, indexing lag) is keyed at its first-seen time instead. This guarantees it is never silently skipped behind a watermark. Its displayed `publishedAt` stays the real date.
- **Watermarks.** Each `(user, source)` has a watermark `(readAt, readId)`, and an item is read iff its `(sortAt, id)` ≤ that watermark. `POST /feed/read` only moves the watermark forward. A new follow starts with a **72 h backfill**, so following a channel doesn't dump months of backlog.
- **The feed response.** `GET /feed` returns:
  - unread items ascending, up to `limit`;
  - the last `scrollback` read items as `history`, regardless of `limit`;
  - **`caughtUp`, meaning there is nothing unread beyond `items`** (the meaning web/ relies on);
  - `errors[]`, holding each source's last fetch error as a user-safe message.

  The response waits for stale sources for at most 12 s.
- **Marking read.** `POST /feed/read` takes `{ itemId }`, or `{ itemIds: string[] }` (1–100) as a batch. It returns 404 only if none of the ids is in a source you follow.

## Adapters (`src/adapters/*`, each with a pure `normalize…` function and its tests)

- **Bluesky.**
  - Uses `public.api.bsky.app` `getProfile` and `getAuthorFeed?filter=posts_no_replies`, and stores the DID.
  - Skips replies and pins.
  - Reposts are dated at repost time and get id `bluesky:<repost at-uri>`.
  - Quotes come from `record` / `recordWithMedia`; blocked or not-found quotes are dropped.
  - Handles images, external cards and video (`url` is the HLS `.m3u8` playlist).
  - Link facets expand truncated URLs, but only when the visible text is a prefix of the target.
  - **Authors labelled `!no-unauthenticated` are skipped** (posts, reposts and quotes), and following them is refused, because dripfeed is a logged-out viewer.
- **YouTube.**
  - Uses the channel Atom feed. `@handle`, `/c/`, `/user/` and video URLs are resolved through the page's canonical `/channel/UC…` link, with an `SOCS` consent cookie to get past the EU interstitial.
  - **Shorts** are detected from the undocumented per-channel Shorts playlist feed (`playlist_id=UUSH…`), one extra request per refresh. A 404 means "no Shorts". If that request fails for another reason, `isShort` is left undefined.
  - Duration is not available from RSS.
- **Reddit — behind `REDDIT_ENABLED` (off by default).**
  - ⚠️ Unauthenticated access is reportedly gone or going: logged-out `.json` has reportedly returned 403 since about May 2026, subreddit RSS was reportedly shut down on 2026-11-13, and new API access is closed.
  - Reddit's Data API terms require OAuth and a descriptive User-Agent (`web:dripfeed:3.0 (+contact)`, which we send). OAuth clients get about 100 QPM, and unauthenticated access is far lower or blocked.
  - The adapter (`new.json` first, `.rss` Atom as fallback) is fully implemented and tested against fixtures. **Turn it on only after verifying it from production egress.** Getting approved OAuth API access is the only durable path.
- **RSS / Atom / RDF / JSON Feed.**
  - Uses feedsmith.
  - If you give it an HTML page, it finds the `<link rel="alternate">` feed (one hop).
  - Item ids are `rss:<sha256(feedUrl + guid|link)>`.
  - Relative links are resolved, and items without an http(s) link are dropped.
  - The first image comes from `media:*`, then an image enclosure, then the first `<img>` that isn't a 1×1 pixel. `data:` URLs are dropped.

## Auth endpoints (under `/api/auth`)

These routes match `web/src/api/HttpApiClient.ts`. They are a thin facade in `src/routes/auth.ts`: each call is forwarded as a real request to Better Auth, so hashing, cookies, rate limits and its CSRF checks all still apply.

- `POST /api/auth/sign-up` `{ email, password }` → `{ user: { id, email }, settings }`. The password must be 10–256 characters. Returns 409 if the email is taken and 400 if the input is invalid.
- `POST /api/auth/sign-in` `{ email, password }` → the same shape, or 401 `{ error, code: "invalid_email_or_password" }`.
- `POST /api/auth/sign-out` (no body) → 204, and the cookie is cleared.

Better Auth's native endpoints remain available for future features, under the same CSRF rules. Their errors are normalized to `{ error, code }`. They include `GET /api/auth/get-session`, `POST /api/auth/change-password` `{ currentPassword, newPassword }`, and `POST /api/auth/delete-user` `{ password }`.

## API notes for the UI

- Errors look like `{ error: string, code?: string }`, and `error` is fit to show to users. Validation errors also carry `issues[]`. Status codes: 400 for invalid or unresolvable input, 401, 403 for CSRF, 404 for something not found or not yours, 409 when a limit is hit, 413, 415, 429 (with `Retry-After`).
- `POST /api/sources` and `POST /api/saves` return **201**. Both are idempotent: following or saving something twice returns the existing record.
- **Item ids contain `:` and `/`** (`bluesky:at://did:plc:…/app.bsky.feed.post/…`), so use `encodeURIComponent` for `DELETE /api/saves/:itemId`.
- `POST /api/saves` only needs `{ item: { id } }`, and the item must be in a source you follow. The full FeedItem is accepted but ignored.
- Bluesky `video` media `url` is HLS. Safari plays it natively. The adopted CSP has no `media-src`, so under that policy the UI should link out, or the CSP gains `media-src https: blob:` and `connect-src https://video.bsky.app` for hls.js. For YouTube `video` media, `url` is the watch or shorts page. To embed, build `https://www.youtube-nocookie.com/embed/<kindData.videoId>`.
- Reddit media URLs (`v.redd.it`, `preview.redd.it`) may refuse hotlinking.

## Stubbed / not done

- Email verification and password reset need an email provider. These are TODOs in `src/auth.ts`, so for now anyone can register any email address.
- There is no image proxy. The UI loads remote images directly (`img-src https:`), which leaks viewer IPs to the hosts serving those images.
- There is no background poller: refreshes happen on demand when someone loads the feed.
- Nothing was exercised against live Bluesky, YouTube or Reddit, because the sandbox blocks them. All tests use fixtures. Real samples came from public repos' test fixtures: a getAuthorFeed sample, feedjira's YouTube and TechCrunch feeds, and quicktype's Reddit listing. Edge cases are hand-built from documented shapes.

## Contract proposals (`shared/types.ts`)

1. **Feed order.** Change "`items`: ascending by publishedAt" to "ascending by the server's order key". Late-arriving items can appear after newer-dated ones; this is how we guarantee they aren't lost.
2. **`caughtUp`.** Document it as "there are no unread items beyond those in `items`". This is implemented and matches what web/ expects.
3. **`ReadRequest`.** Add `| { itemIds: string[] }`. This is implemented: 1–100 ids, applied as "each id plus everything older from its source".
4. **Auth and shapes.** This is web/'s proposal, and the server implements it.
   - Add `MeResponse { user: { id, email }; settings }`. It is returned by `GET /api/me`, sign-in and sign-up.
   - Add `ApiErrorBody { error: string; code?: string }`.
   - Add `CredentialsRequest { email, password }`.
   - Routes: `POST /api/auth/sign-up` (409 if taken), `POST /api/auth/sign-in` (401), `POST /api/auth/sign-out` (204).
   - Document that every non-GET request must carry the `X-Dripfeed-Client: web` header.
5. **`Source.identifier` for rss.** Change "absolute https feed URL" to "absolute http(s)", because many feeds are http-only.
6. **`SaveRequest`.** Make it `{ item: Pick<FeedItem, "id"> }`, so it is obvious that client content isn't trusted.
7. **Optional additions.** These are not implemented yet; each is cheap to add once agreed.
   - `FeedItem.originalPublishedAt` for reposts. Reposts already use the repost time as `publishedAt`.
   - `FeedItem.contentWarning?: ("nsfw" | "spoiler" | "graphic")[]`. This would map Bluesky's `porn`/`sexual`/`nudity`/`graphic-media` labels and Reddit's nsfw/spoiler flags.
   - `Source.lastError` in `GET /api/sources`. Today it is only reported in `FeedResponse.errors`.
   - `KindData.bluesky.quoteCount`.
   - Media `format?: "hls" | "mp4" | "page"`.
   - `ProfileSettings.backfillHours`.
   - `links?: {start, end, url}[]` facets. Today the server expands truncated link text in `text` instead.
