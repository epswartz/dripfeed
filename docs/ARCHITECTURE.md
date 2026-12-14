# dripfeed v3 — architecture (living doc)

## Product
One single-column, strictly chronological feed (oldest unread first) merged from:
Bluesky profiles, YouTube channels, subreddits, and custom RSS/Atom feeds.
Limited scrollback (default 5 already-read posts, configurable). Save posts.
Accounts exist only for dripfeed profiles — no linking of third-party accounts;
every item links out to its source.

## Layout
- `shared/types.ts` — the contract (types + HTTP API). Both sides import it.
- `web/` — frontend. Owned by the UI workstream.
- `server/` — backend (auth, sources, feed aggregation, saves). Owned by the backend workstream.
- `docs/launch/` — launch-readiness checklist and findings.
- `legacy/` — v1 static GitHub Pages app, kept for reference.

## Hard rules (security)
- Feed content is untrusted. Server normalizes to plain text; UI never uses
  `innerHTML` / `dangerouslySetInnerHTML` on feed content.
- Only http(s) URLs cross the boundary.
- Custom RSS fetching is an SSRF vector: server must block private/loopback/link-local
  addresses (after DNS resolution), cap size/time, and limit redirects.
- Sessions via a vetted auth library; never hand-rolled crypto.

## Network note (dev sandbox)
The cloud dev sandbox could not reach bsky/youtube/reddit directly, so fixtures
under `web/src/fixtures/` are built from documented API shapes / public test
fixtures on GitHub. Swap for live data when network allows.
