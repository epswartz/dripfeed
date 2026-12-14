# dripfeed v3

One calm, chronological, single-column feed merged from Bluesky profiles, YouTube
channels, subreddits and custom RSS/Atom feeds, with limited scrollback and saved posts.

- `web/` — React + Vite frontend. `cd web && npm ci && npm run dev` (fake API by default).
- `server/` — Hono + Better Auth + Drizzle/SQLite. `cd server && npm install && npm run dev` (:8787).
  Run both and set `VITE_API=http` to use the real server through Vite's proxy.
- `shared/types.ts` — the API contract.
- `docs/` — [architecture](docs/ARCHITECTURE.md), [backend decisions](docs/BACKEND.md),
  [launch checklist](docs/launch/CHECKLIST.md).
- `legacy/` — the v1 Bluesky-only static app.
