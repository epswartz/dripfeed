# web/ ↔ server/ contract notes

Written by the UI workstream. These are **proposals** for `shared/types.ts` and requests for
`server/`. The UI already works against the current contract. Each item says what the UI
does today.

## 1. Security headers the server should send

### Content-Security-Policy (for the HTML document)

Checked against the production build (Vite emits no inline scripts or styles): the feed,
sources, saved and settings screens, the NSFW reveal and the click-to-load YouTube embed
all run under this policy with **zero violations**, Trusted Types included.

```
Content-Security-Policy:
  default-src 'none';
  script-src 'self';
  style-src 'self';
  img-src 'self' https:;
  connect-src 'self';
  frame-src https://www.youtube-nocookie.com;
  font-src 'self';
  manifest-src 'self';
  base-uri 'none';
  form-action 'self';
  frame-ancestors 'none';
  object-src 'none';
  require-trusted-types-for 'script';
  trusted-types 'none';
  upgrade-insecure-requests
```

Notes:
- `img-src https:` is needed because RSS images come from arbitrary hosts. If the server
  later proxies or caches media (recommended for privacy), tighten this to `'self'` plus the
  proxy origin.
- `frame-src` is limited to the privacy-enhanced YouTube domain. The UI never auto-loads
  iframes. The embed loads only after the reader taps "Play here", and it is sandboxed
  (`allow-scripts allow-same-origin allow-presentation allow-popups`).
- `style-src 'self'` works because React sets `style={{…}}` through the CSSOM, which CSP
  does not block.
- Roll out as `Content-Security-Policy-Report-Only` first if you want a safety margin.

### Other headers

```
Referrer-Policy: strict-origin-when-cross-origin      # images/links also set no-referrer per element
X-Content-Type-Options: nosniff
Cross-Origin-Opener-Policy: same-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
Strict-Transport-Security: max-age=63072000; includeSubDomains
```
API responses: `Cache-Control: no-store`, `Content-Type: application/json`.

### CSRF

`HttpApiClient` sends `credentials: "include"` and a custom header, `X-Dripfeed-Client: web`,
on **every** request. Proposal: the server rejects any non-GET `/api/*` request that lacks
this header or does not have `Content-Type: application/json` (bodyless DELETEs only need the
header). It should also set the session cookie `HttpOnly; Secure; SameSite=Lax; Path=/`.
Serve the API same-origin under `/api`, with no CORS.

## 2. Proposed `shared/types.ts` additions

```ts
/** GET /api/me, and the response of sign-in/sign-up. The UI defines this locally as `Me`. */
export interface MeResponse {
  user: { id: string; email: string };
  settings: ProfileSettings;
}

/** Body of every non-2xx JSON response. `error` is user-presentable. */
export interface ApiErrorBody {
  error: string;
  code?: string; // e.g. "unresolvable_source", "already_following"
}

/** Auth (placeholder routes the UI uses now; rename freely once the auth lib is chosen):
 *  POST /api/auth/sign-up  { email, password } -> MeResponse   (409 if taken)
 *  POST /api/auth/sign-in  { email, password } -> MeResponse   (401 on bad creds)
 *  POST /api/auth/sign-out                     -> 204
 */
export interface CredentialsRequest { email: string; password: string }
```

The UI reads `error` from the JSON body and shows it as-is, falling back to "Request failed (status)".

## 3. Semantics to pin down

1. **`FeedResponse.caughtUp`.** The UI reads this as "there are no unread items beyond the
   ones in `items`". It shows the caught-up screen when the local queue is empty **and** the
   last response had `caughtUp: true`. Otherwise it fetches again when fewer than 5 unread
   items remain. Please confirm, and document it in the type.
2. **Mark-read with per-source watermarks.** The UI reads strictly in time order across
   sources. When the reader advances past several items, the UI sends one
   `POST /api/feed/read` for the **newest item per source** among them. That relies on
   "marks item + everything older from that source". Optional: accept `{ itemIds: string[] }`
   to batch these calls.
3. **Reposts.** For a Bluesky repost, `publishedAt` should be the **repost time**
   (`reason.indexedAt`), so the repost lands where it happened in the reader's day. Proposal:
   add `originalPublishedAt?: string` to `FeedItem` for display.
4. **Item IDs contain `:` and `/`** (`bluesky:at://did:plc:…/app.bsky.feed.post/…`, RSS GUID
   URLs). The UI uses `encodeURIComponent` in `DELETE /api/saves/:itemId`, so the server must
   decode the path segment. An alternative is an opaque, URL-safe id (for example
   base64url(sha256(kind:nativeId))) with the native id kept separately.
5. **`history` vs `limit`.** The UI assumes `history` is always the last
   `settings.scrollback` read items, whatever `limit` is. It trims locally as the reader
   advances. The server should validate `scrollback` as an integer from 0 to 100. The UI
   enforces the same range.

## 4. Normalization the UI relies on (server side)

- **Plain text only**, including in `title`, `author.name` and `media.*.title/description`.
  The UI never renders HTML. Strip RSS HTML to text, and keep paragraph breaks as `\n\n`.
  The UI uses `white-space: pre-wrap`.
- **Reddit selftext is Markdown.** Fixtures assume the server strips emphasis markers
  (`**`, `~~`) and keeps the text. Otherwise readers see literal asterisks. A safe Markdown
  subset rendered in the UI could come later. Please choose one and document it.
- **Bluesky link facets.** Bluesky shortens link text in posts (`example.com/some-pa...`), and
  the real URL lives only in the facets. Since `text` is plain, please **replace shortened
  link text with the full URL from the facet** so the UI can linkify it. Proposal for
  later: `links?: { start: number; end: number; url: string }[]` (UTF-16 offsets).
- **Only `http(s)` URLs**, absolute, with no userinfo. Resolve relative RSS links against
  the feed URL (the gulp releases feed uses `href="/gulpjs/…"`). The UI also checks this
  and renders anything else as plain text.
- **Upgrade `http://` media to `https://`, or drop it.** With the CSP above and mixed-content
  rules, http images will not load (heise's feed is all http).
- **Media dimensions.** Send `width`/`height` whenever known. The UI uses them to reserve
  space and avoid layout shift.
- **Missing alt text.** Leave `alt` undefined. Never invent it from the file name. The UI
  shows an ALT badge only when alt text exists.

## 5. Possible future contract changes

- **Content warnings across kinds.** NSFW and spoiler flags exist only on Reddit
  `kindData`. Bluesky has labels (`porn`, `sexual`, `nudity`, `graphic-media`) and RSS has
  none. Proposal: `contentWarning?: ("nsfw" | "spoiler" | "graphic")[]` on `FeedItem`. The
  UI's `SensitiveGate` is already generic.
- **YouTube.** The channel Atom feed (the realistic source) has no duration and no Shorts
  flag. `durationSec` and `isShort` need the Data API, or a `/shorts/` URL probe. The UI
  works without them: no duration badge, 16:9 frame.
- **`Source.lastError`** (or per-source health in `GET /api/sources`), so the Sources screen
  can show which sources are failing between feed loads.

## 6. Fixture provenance (web/src/fixtures/)

| Kind | Real (from public test fixtures) | Synthesized |
|---|---|---|
| YouTube | 2 videos from `mmcdole/gofeed` `testdata/samples/youtube_mediarss_atom10.xml` (ids, titles, descriptions, thumbnails, view counts, dates) | Short; channel avatars |
| Reddit | 2 r/AskReddit self posts from `praw-dev/praw` cassette `TestSubredditListings.test_hot.json` (text, flair, score, comments; re-dated) | image, link, spoiler, NSFW posts |
| RSS/Atom | Guardian x2 (`guardian.rss`), heise (`heise.atom`), gulp releases (`gulp-atom.atom`) from `rbren/rss-parser` `test/input/`, HTML stripped, re-dated | "Field Notes" blog (long text, hostile text, tricky URLs, image with alt); failing feed |
| Bluesky | Shapes only: `bluesky-social/atproto` `packages/bsky/tests/views/__snapshots__/author-feed.test.ts.snap` (its contents are placeholders) | all posts: text+emoji, images with and without alt, link card, quote, repost, RTL with no avatar |
