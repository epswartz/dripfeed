# dripfeed v3 — launch-readiness checklist

Status as of 2026-12-14. Scope: the v3 web app (`web/` React+Vite, `server/` Hono + better-auth + SQLite/drizzle) as described in `docs/ARCHITECTURE.md` and `shared/types.ts`.

Severity: **[Blocker]** must be resolved (or the feature cut) before public launch. **[Should]** do before launch or within the first weeks. **[Nice]** worth doing, not gating.

> **Research caveat.** The research sandbox could not fetch `support.reddithelp.com`, `docs.bsky.app`, or Reddit itself. Reddit facts below come from search results, mostly secondary reporting (CPO Magazine, AlternativeTo, Feeder, and others), which disagree on some dates. Every item marked *(verify)* must be checked against the primary page by a human before launch.

---

## Product risks (answers here may change the product)

1. **Reddit as a source may not be viable at all.** Secondary reports say Reddit:
   - closed self-service API keys on 2025-11-11 under its **Responsible Builder Policy**, so every app now needs approval and commercial use needs a separate written agreement;
   - blocked logged-out `.json` access around 2026-05-28 (403 even with a good User-Agent);
   - shut down **subreddit RSS feeds on 2026-11-13**, which now return an empty "Not Found" feed;
   - stopped taking **new API access requests on 2026-10-31**;
   - plans to cut off unregistered apps on 2027-01-12 and end remaining public access in March 2027.

   If these reports are right, a new app like dripfeed has **no permitted way to fetch subreddits** today. Scraping logged-out HTML or using a logged-in session would break Reddit's terms. Decision needed: drop Reddit from v3 launch, ship it as "coming soon", or find out whether an approval path still exists. Sources: [CPO Magazine](https://www.cpomagazine.com/digital/reddits-2026-api-changes-what-enterprise-data-and-privacy-teams-need-to-know/), [AlternativeTo](https://alternativeto.net/news/2026/10/reddit-is-killing-rss-feeds-and-restricting-access-to-old-reddit-blames-ai-scrapping-bots/), [Feeder KB](https://feeder.co/knowledge-base/rss-feed-creation/reddit-rss-shutdown/), [Responsible Builder Policy (Reddit Help)](https://support.reddithelp.com/hc/en-us/articles/42728983564564) *(verify all)*.
2. **Reddit's terms require syncing deletions, which conflicts with saved snapshots.** Reddit's Data API terms require you to remove content that was deleted on Reddit. `SavedItem` is a snapshot that "survives the source disappearing", which may not be allowed for Reddit content (and see the Bluesky point below). Source: [Reddit Data API Terms](https://redditinc.com/policies/data-api-terms) *(verify)*.
3. **YouTube channel RSS has no official API contract.** `youtube.com/feeds/videos.xml?channel_id=…` is undocumented, returns only the latest 15 videos, and has had reported intermittent 404s. YouTube's ToS bans automated access "except as expressly permitted". The sanctioned alternative is the YouTube Data API, which brings quotas, a Google Cloud project, the API Services ToS, a 30-day data refresh/delete rule, and possibly an API compliance audit. Decide which route to use, because it determines how YouTube items are cached and saved. Sources: [YouTube ToS](https://www.youtube.com/static?template=terms), [YouTube API Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [Google AI forum 404 report](https://discuss.ai.google.dev/t/youtube-rss-feed-endpoint-returns-404-errors/113379).
4. **Bluesky's `!no-unauthenticated` label versus saved snapshots.** dripfeed reads Bluesky without a Bluesky login, so from Bluesky's point of view its users are logged-out viewers. Bluesky asks apps to respect this label wherever they show content to logged-out users. Bluesky account deletions also don't reach third-party copies automatically. Decide whether to hide labeled accounts (or refuse to follow them) and whether saved Bluesky posts must be purged when the original is deleted. Sources: [Bluesky visibility preferences](https://bsky.network/docs/about-bluesky-content/visibility-preferences/), [Bluesky Developer Guidelines](https://docs.bsky.app/docs/support/developer-guidelines).
5. **Saved snapshots of full third-party content make dripfeed a host, not just a link-out reader.** Storing media and text indefinitely raises copyright/DMCA exposure and conflicts with the platform deletion rules above. Consider saving only a reference (URL + title + a short excerpt) and re-fetching on view.

## Blockers summary

1. **Decide Reddit's fate** (drop, defer, or obtain approval) and remove any unauthenticated `.json`/RSS/HTML scraping code paths. *(Product risk 1)*
2. **Decide the YouTube route** (channel RSS vs Data API) and document compliance. *(Product risk 3)*
3. **SSRF protection on custom RSS**, verified by tests (DNS-rebinding-safe IP checks on every hop, redirect cap, size/time caps).
4. **XSS: feed content is plain text only.** No `innerHTML`, http(s)-only URLs, strict CSP.
5. **Auth hardening**: better-auth config review, CSRF/Origin checks, login/reset rate limits, secure cookies.
6. **Hand-audit generated code** (see the "Vibe-coded app" section) before trusting it with users' emails.
7. **Privacy policy + Terms of Service** published, plus working **account deletion**.
8. **Password reset email that actually arrives** (SPF/DKIM/DMARC on a transactional provider).
9. **Backups of the SQLite DB** with a tested restore.
10. **Saved-post retention policy** that matches platform deletion rules. *(Product risks 2, 4, 5)*

---

## 1. Third-party terms & API policies

### Bluesky / AT Protocol
- [ ] **[Blocker]** Read and comply with the Bluesky Developer Guidelines; apps that ignore known ToS/Community Guideline violations can lose access. Source: [Developer Guidelines](https://docs.bsky.app/docs/support/developer-guidelines)
- [ ] **[Should]** Use `public.api.bsky.app`, the cached public AppView, for unauthenticated reads. No numeric limits are published; back off on 429 and contact Bluesky if throttled. Source: [Rate limits](https://docs.bsky.app/docs/advanced-guides/rate-limits)
- [ ] **[Should]** Batch requests (`getAuthorFeed` per DID, cached server-side with per-source TTL) and send an identifying User-Agent with a contact URL. Source: [Rate limits](https://docs.bsky.app/docs/advanced-guides/rate-limits)
- [ ] **[Should]** Honor `!no-unauthenticated` (hide the account or refuse the follow) and keep that content out of search indexes. Source: [Visibility preferences](https://bsky.network/docs/about-bluesky-content/visibility-preferences/)
- [ ] **[Should]** Apply moderation labels (porn/sexual/nudity/graphic-media/`!hide`/`!warn`): blur or hide by default. Source: [Labels & moderation](https://docs.bsky.app/docs/advanced-guides/moderation)
- [ ] **[Should]** Handle deleted posts and accounts (deactivated/taken down DIDs): drop them from cache and decide what happens to saved copies. Source: [Bluesky ToS](https://bsky.social/about/support/tos)
- [ ] **[Nice]** Store DIDs rather than handles (already in the contract) and re-resolve handles for display.

### Reddit (see Product risk 1; most items only matter if Reddit stays)
- [ ] **[Blocker]** Confirm on primary pages whether a new non-commercial app can still get Data API access. If not, remove Reddit from the launch UI and the `SourceKind` used by `resolve`. Source: [Responsible Builder Policy](https://support.reddithelp.com/hc/en-us/articles/42728983564564), [CPO Magazine](https://www.cpomagazine.com/digital/reddits-2026-api-changes-what-enterprise-data-and-privacy-teams-need-to-know/)
- [ ] **[Blocker]** Do not ship logged-out `.json`, `.rss` or HTML scraping. It is blocked (403 / empty feed) and against the terms. Source: [Feeder KB](https://feeder.co/knowledge-base/rss-feed-creation/reddit-rss-shutdown/), [dev.to report](https://dev.to/tonywangca/why-reddit-blocked-unauthenticated-json-in-2026-and-how-to-still-get-reddit-data-58b9)
- [ ] **[Should]** If approved: use OAuth and a descriptive User-Agent `platform:app_id:version (by /u/username)`, and never spoof it. Source: [Reddit API wiki (GitHub)](https://github.com/reddit/reddit/wiki/api)
- [ ] **[Should]** If approved: stay under the published rate limit (widely cited as 100 QPM per OAuth client, averaged over 10 min) and read the `X-Ratelimit-*` headers. Source: [Reddit Data API Wiki](https://support.reddithelp.com/hc/en-us/articles/16160319875092) *(verify)*
- [ ] **[Should]** If approved: confirm "free hobby app" counts as non-commercial (ads, donations and a paid tier may not), and delete content removed on Reddit. Source: [Reddit Data API Terms](https://redditinc.com/policies/data-api-terms)
- [ ] **[Should]** NSFW: respect `over_18` (already `kindData.nsfw`), hide by default, and require an 18+ opt-in. Source: [Reddit Data API Terms](https://redditinc.com/policies/data-api-terms)

### YouTube
- [ ] **[Blocker]** Choose and document the ingestion route: channel RSS (undocumented, 15-item cap, ToS grey area) or Data API v3 (sanctioned, quota-limited). Source: [YouTube ToS](https://www.youtube.com/static?template=terms), [Developer Policies](https://developers.google.com/youtube/terms/developer-policies)
- [ ] **[Should]** If using the Data API: accept the API Services ToS, follow branding guidelines (YouTube attribution and links back), refresh or delete stored API data within 30 days, and link to Google's privacy policy in yours. Source: [API Services ToS](https://developers.google.com/youtube/terms/api-services-terms-of-service), [Developer Policies guide](https://developers.google.com/youtube/terms/developer-policies-guide), [Branding](https://developers.google.com/youtube/terms/branding-guidelines)
- [ ] **[Should]** If embedding playback, use only the official IFrame player: viewport at least 200×200 (480×270 recommended for 16:9), send a valid Referer, no autoplay until more than 50% is visible. Otherwise just link out. Source: [Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality)
- [ ] **[Should]** Show thumbnails from `i.ytimg.com` as served (don't re-host or modify them), always linked to the video. Source: [Developer Policies](https://developers.google.com/youtube/terms/developer-policies)
- [ ] **[Nice]** Detect Shorts (`isShort`) and offer to hide them.

### Custom RSS / copyright
- [ ] **[Should]** Show excerpts, not full articles: truncate `text` (for example to about 300 chars) and always link to the canonical URL. Full-text republishing of copyrighted feeds is riskier under fair use. Source: [US Copyright Office — Fair Use](https://www.copyright.gov/fair-use/)
- [ ] **[Should]** Decide between hotlinking and proxying images. Hotlinking leaks user IPs/Referer to publishers and breaks on hotlink protection. Proxying makes dripfeed a re-host (SSRF + DMCA surface + bandwidth). If proxying: cap size, strip EXIF, apply the SSRF rules, and set a short cache. Source: [OWASP SSRF Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- [ ] **[Should]** Be a polite fetcher: honor `ETag`/`Last-Modified`, `Cache-Control`, `<ttl>`/`sy:updatePeriod` and 429/`Retry-After`; use a User-Agent with a contact URL; set a minimum poll interval per feed regardless of how many users follow it. Source: [RSS Advisory Board best practices](https://www.rssboard.org/rss-profile)
- [ ] **[Nice]** Keep a per-domain blocklist, and drop feeds that 404/410 for N days.

## 2. Security

### Must-verify architecture rules (from `docs/ARCHITECTURE.md`)
- [ ] **[Blocker]** SSRF: resolve DNS, block private/loopback/link-local/CGNAT/ULA/IPv4-mapped-IPv6/metadata (`169.254.169.254`, `fd00:ec2::254`) ranges, and **pin the resolved IP for the connection** (undici custom `connect`/lookup) so DNS rebinding can't bypass the check. Re-check every redirect hop (max 3), allow only http(s) on 80/443, and cap body size (for example 2 MB) and total time (for example 10 s). Add tests for each bypass (`0x7f.1`, `[::ffff:127.0.0.1]`, decimal IPs, redirect to localhost). Source: [OWASP SSRF Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html), [OWASP Top 10:2025 A01](https://owasp.org/Top10/2025/)
- [ ] **[Blocker]** XSS: grep `web/` for `innerHTML`, `dangerouslySetInnerHTML`, `href={` with unvalidated input, and `javascript:`. The server must drop non-http(s) URLs in every `Media`/`Author`/`url` field, including the `quote` level. Linkify only with an allowlisted scheme. Source: [OWASP XSS Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
- [ ] **[Blocker]** `POST /api/saves` takes a client-supplied `FeedItem`. The server must re-fetch or re-validate it and never store the client's text/URLs verbatim (stored-XSS / content-spoofing vector). Source: `shared/types.ts`; [OWASP ASVS 5.0 V1/V2 validation](https://owasp.org/www-project-application-security-verification-standard/)
- [ ] **[Should]** Strict CSP: `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`, with `img-src` limited to the hosts you allow (or the image proxy). Add `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and HSTS. Source: [OWASP Secure Headers](https://owasp.org/www-project-secure-headers/), [MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP)
- [ ] **[Should]** XML parsing: make sure `fast-xml-parser`/`feedsmith` do not expand external entities or unbounded entity chains (XXE / billion laughs), and cap item count per feed. Source: [OWASP XXE Prevention](https://cheatsheetseries.owasp.org/cheatsheets/XML_External_Entity_Prevention_Cheat_Sheet.html)

### Auth & sessions (better-auth)
- [ ] **[Blocker]** Review the better-auth config: secret from env (at least 32 random bytes), `trustedOrigins` set, cookies `Secure; HttpOnly; SameSite=Lax`, session expiry + rotation, sessions invalidated on password change/reset. Source: [better-auth security docs](https://www.better-auth.com/docs/reference/security), [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [ ] **[Blocker]** CSRF: every state-changing `/api` route (POST/PATCH/DELETE, including the non-auth routes in Hono) checks `Origin` or uses a CSRF token. SameSite alone is not enough for older browsers or same-site subdomains. Source: [OWASP CSRF Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [ ] **[Blocker]** Rate limit sign-in, sign-up and password-reset per IP and per account. Use generic "invalid email or password" and "if that account exists, we sent an email" messages so attackers can't enumerate accounts. Source: [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [ ] **[Should]** Passwords: minimum 8 characters, allow at least 64, no composition rules, check against breached lists (HIBP k-anonymity); the library's default hash (scrypt/argon2) is fine. Source: [NIST SP 800-63B](https://pages.nist.gov/800-63-4/sp800-63b.html), [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [ ] **[Should]** Make reset tokens single-use and short-lived (under 1 hour), and verify email before sending anything else. Source: [OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- [ ] **[Should]** Access control: every `/api/sources/:id`, `/api/saves/:itemId` and `/api/feed/read` query is scoped to `session.userId` (IDOR test per route). Source: [OWASP Top 10:2025 A01 Broken Access Control](https://owasp.org/Top10/2025/)
- [ ] **[Nice]** Optional TOTP/passkeys (better-auth plugins).

### Abuse & resource limits
- [ ] **[Should]** Rate limit `POST /api/sources/resolve` and `POST /api/sources`; these make the server fetch arbitrary URLs (SSRF amplification / free-proxy abuse). Cap sources per user (for example 200) and saves per user. Source: [OWASP API Security Top 10 — API4 Unrestricted Resource Consumption](https://owasp.org/API-Security/editions/2023/en/0xa4-unrestricted-resource-consumption/)
- [ ] **[Should]** Validate every request body with zod, including size limits on JSON bodies.
- [ ] **[Should]** Error handling: no stack traces to clients, fail closed. Source: [OWASP Top 10:2025 A10 Mishandling of Exceptional Conditions](https://owasp.org/Top10/2025/)

### Supply chain & secrets
- [ ] **[Should]** Turn on `npm audit` in CI plus Dependabot/Renovate. Commit lockfiles (already present). Source: [OWASP Top 10:2025 A03 Software Supply Chain Failures](https://owasp.org/Top10/2025/)
- [ ] **[Should]** Check that every dependency exists and is the intended package (AI-suggested names can be typosquats / "slopsquatting"), and look at download counts and maintainers. Source: [OWASP Top 10:2025 A03](https://owasp.org/Top10/2025/)
- [ ] **[Blocker]** Keep secrets out of git: `.env` gitignored, run a secret scan over history (gitleaks / GitHub secret scanning), prod secrets only in the host's secret store. Source: [OWASP Secrets Management](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)
- [ ] **[Nice]** Run through OWASP ASVS 5.0 Level 1 as a structured self-audit. Source: [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/)

### Vibe-coded app: audit by hand before trusting generated code
- [ ] **[Blocker]** Read every route handler and confirm it checks the session and scopes by user ID. Generated code often forgets authz on "obvious" routes (DELETE, PATCH).
- [ ] **[Blocker]** Read the SSRF guard line by line and run the bypass tests yourself. Generated guards often check the hostname string instead of the resolved IP, or check once but connect again with a fresh DNS lookup.
- [ ] **[Blocker]** Search for hand-rolled crypto/tokens (`Math.random`, custom hashing, JWT-by-hand). Everything must come from better-auth or `crypto.randomBytes`.
- [ ] **[Should]** Search for disabled safety: `rejectUnauthorized: false`, `cors({ origin: '*', credentials: true })`, `eval`, `new Function`, string-built SQL (drizzle `sql.raw`), and debug endpoints left mounted.
- [ ] **[Should]** Check that tests assert behavior and are not just snapshots of current output. Add negative tests (wrong user, bad URL, oversized feed).
- [ ] **[Should]** Check for invented APIs: confirm that each library call (better-auth options, undici dispatcher hooks, feedsmith functions) exists in the installed version's docs.
- [ ] **[Should]** Check logging: no request bodies, passwords, reset tokens or session cookies in logs.
- [ ] **[Nice]** Run a second-opinion review (`/security-review`, Semgrep OWASP ruleset) and an external pen-test-lite (OWASP ZAP baseline scan). Source: [ZAP baseline](https://www.zaproxy.org/docs/docker/baseline-scan/)

## 3. Privacy & legal

- [ ] **[Blocker]** Publish a privacy policy covering: what is stored (email, password hash, sources followed, read watermarks, saves, IP/logs), why, how long, processors (host, email provider, error tracker), user rights, and contact. If using the YouTube Data API, link to the Google Privacy Policy. Source: [GDPR Art. 13](https://gdpr-info.eu/art-13-gdpr/), [YouTube Developer Policies](https://developers.google.com/youtube/terms/developer-policies)
- [ ] **[Blocker]** Publish Terms of Service: acceptable use (no abusive feeds), content belongs to third parties, no warranty, right to terminate, age minimum, governing law. Source: [Bluesky Dev Guidelines (ties your app to Bluesky's ToS)](https://docs.bsky.app/docs/support/developer-guidelines)
- [ ] **[Blocker]** Self-serve account deletion that hard-deletes email, sources, saves and sessions (backups expire on a stated schedule). Source: [GDPR Art. 17](https://gdpr-info.eu/art-17-gdpr/)
- [ ] **[Should]** Data export (JSON of sources + saves; OPML for RSS sources). Source: [GDPR Art. 20](https://gdpr-info.eu/art-20-gdpr/)
- [ ] **[Should]** GDPR basics if EU users can sign up: lawful basis is "contract" for account data, plus data minimisation (no analytics needed), DPAs with processors, and EU transfer mechanism via the host/email provider's SCCs. Source: [ICO guide to UK GDPR](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/)
- [ ] **[Nice]** CCPA/CPRA likely doesn't apply (thresholds: about $25M+ revenue, or 100k+ consumers' data, or 50%+ revenue from selling data), but don't sell or share data and say so. Source: [California AG — CCPA](https://oag.ca.gov/privacy/ccpa)
- [ ] **[Should]** Cookies: if only strictly necessary session cookies are used and there is no analytics, no consent banner is needed under ePrivacy, but list the cookies in the privacy policy. Adding analytics changes this. Source: [ICO — cookies](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/cookies-and-similar-technologies/)
- [ ] **[Should]** Age: state a 13+ minimum (16 in some EU states without parental consent; 18+ to view NSFW). Don't knowingly collect data from under-13s. The amended COPPA Rule has been in force since 2026-04-22. Source: [FTC COPPA Rule (Fed. Reg. 2025-04-22)](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule), [GDPR Art. 8](https://gdpr-info.eu/art-8-gdpr/)
- [ ] **[Should]** NSFW: hide by default (Reddit `nsfw`, Bluesky adult labels), use an explicit 18+ self-attestation toggle, and check local age-verification laws (UK Online Safety Act, some US states) if adult content can be shown. Source: [Ofcom age assurance guidance](https://www.ofcom.org.uk/online-safety/protecting-children/age-assurance-and-childrens-access/)
- [ ] **[Should]** DMCA: if saved snapshots or proxied images are stored, register a designated agent ($6, renew every 3 years) and publish a takedown/counter-notice process plus a repeat-infringer policy. Source: [copyright.gov DMCA Directory](https://www.copyright.gov/dmca-directory/), [DMCA FAQ](https://copyright.gov/dmca-directory/faq.html)
- [ ] **[Nice]** EU DSA: a tiny free service still needs a point of contact and a notice mechanism for illegal content. Mostly covered by the DMCA/abuse contact. Source: [EU DSA overview](https://digital-strategy.ec.europa.eu/en/policies/digital-services-act-package)

## 4. Ops

- [ ] **[Blocker]** Backups: SQLite on a persistent volume, with continuous replication (Litestream) or scheduled `VACUUM INTO`/`.backup` off-host and encrypted. **Do a restore drill** before launch. Source: [SQLite backup API](https://www.sqlite.org/backup.html), [Litestream](https://litestream.io/)
- [ ] **[Blocker]** Transactional email for password reset/verification via a provider (Postmark/SES/Resend etc.) with SPF, DKIM and DMARC on the sending domain. Test delivery to Gmail and Outlook. Source: [Google sender guidelines](https://support.google.com/a/answer/81126), [Yahoo sender requirements](https://senders.yahooinc.com/best-practices/)
- [ ] **[Should]** Error tracking (Sentry or similar) on server and web with PII scrubbing (no emails, cookies or request bodies). Source: [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [ ] **[Should]** Structured logs without PII: log user IDs, not emails; never tokens. Set short retention (for example 14–30 days) and state it in the privacy policy. Source: [OWASP Top 10:2025 A09 Logging & Alerting Failures](https://owasp.org/Top10/2025/)
- [ ] **[Should]** Uptime monitoring on `/healthz`, plus alerting on per-source-kind fetch failure rate (so a Bluesky/YouTube change is noticed before users report it). Source: [Google SRE — monitoring](https://sre.google/sre-book/monitoring-distributed-systems/)
- [ ] **[Should]** Cost caps: billing alerts or hard limits on the host, a capped image-proxy bandwidth, a fetch scheduler that dedupes identical sources across users, and a global outbound request budget.
- [ ] **[Should]** Domain + TLS: auto-renewing certificates (Let's Encrypt / host-managed), HSTS, domain auto-renew + registrar lock, `www`/apex redirect. Source: [Let's Encrypt](https://letsencrypt.org/docs/)
- [ ] **[Should]** Abuse handling: a contact address (`abuse@`/`security@`), `/.well-known/security.txt`, and an admin ability to disable an account or block a feed URL. Source: [RFC 9116 security.txt](https://www.rfc-editor.org/rfc/rfc9116)
- [ ] **[Should]** Run DB migrations (drizzle) as a separate step and back up before migrating.
- [ ] **[Nice]** Status page, and a runbook for "Bluesky/YouTube is down or changed format".

## 5. Product / UX

- [ ] **[Should]** WCAG 2.2 AA pass: keyboard-only flow through feed/save/settings, visible focus not obscured (2.4.11), target size at least 24×24 (2.5.8), contrast 4.5:1, alt text passed through from Bluesky `alt`, no motion-only interactions (the legacy app used swipes, so provide buttons: 2.5.1/2.5.7), accessible auth (3.3.8: allow paste and password managers). Source: [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [What's new in 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)
- [ ] **[Should]** Screen-reader semantics: the feed as a list/`article` per item, a live region for "caught up", and labelled icon buttons. Test with VoiceOver and NVDA. Source: [WAI-ARIA feed pattern](https://www.w3.org/WAI/ARIA/apg/patterns/feed/)
- [ ] **[Should]** Respect `prefers-reduced-motion` and `prefers-color-scheme`.
- [ ] **[Should]** Mobile first: test on a 360px width, iOS Safari safe areas, and no horizontal scroll from long URLs or wide images.
- [ ] **[Should]** Performance budget: LCP under 2.5 s, INP under 200 ms, CLS under 0.1 on a mid-range phone over 4G. Set image `width`/`height` (already in `Media`) to avoid layout shift, lazy-load media, and keep the JS bundle under about 150 KB gzipped. Source: [web.dev Core Web Vitals](https://web.dev/articles/vitals)
- [ ] **[Should]** States: empty (no sources: onboarding prompt), caught up (celebrate and stop, which is the core product promise), per-source error banners (`FeedResponse.errors`), loading skeletons, offline.
- [ ] **[Should]** Onboarding: explain "oldest unread first / limited scrollback" in one screen, offer example sources, and make adding a source forgiving (`@handle`, URLs, `r/name`, YouTube `@handle`/URL).
- [ ] **[Should]** Make reading irreversible-ness clear: warn how scrollback works before the user loses posts, and offer a "mark all read" escape hatch.
- [ ] **[Should]** Show clearly where each item comes from (platform icon + author + link out), which some platform terms require. Source: [YouTube Branding](https://developers.google.com/youtube/terms/branding-guidelines)
- [ ] **[Nice]** OPML import/export for RSS users, plus PWA install and a web app manifest.
- [ ] **[Nice]** Migration path or notice for v1 (GitHub Pages) users.

---

## Sources consulted
- Reddit: [CPO Magazine 2026 API changes](https://www.cpomagazine.com/digital/reddits-2026-api-changes-what-enterprise-data-and-privacy-teams-need-to-know/), [AlternativeTo RSS shutdown](https://alternativeto.net/news/2026/10/reddit-is-killing-rss-feeds-and-restricting-access-to-old-reddit-blames-ai-scrapping-bots/), [Feeder KB](https://feeder.co/knowledge-base/rss-feed-creation/reddit-rss-shutdown/), [bigideasdb](https://bigideasdb.com/reddit-rss-feeds-ending), [dev.to .json 403](https://dev.to/tonywangca/why-reddit-blocked-unauthenticated-json-in-2026-and-how-to-still-get-reddit-data-58b9), [Reddit API wiki](https://github.com/reddit/reddit/wiki/api), [Wikipedia: Reddit API controversy](https://en.wikipedia.org/wiki/Reddit_API_controversy)
- Bluesky: [Developer Guidelines](https://docs.bsky.app/docs/support/developer-guidelines), [Rate limits](https://docs.bsky.app/docs/advanced-guides/rate-limits), [Visibility preferences](https://bsky.network/docs/about-bluesky-content/visibility-preferences/), [Moderation](https://www.docs.bsky.app/docs/advanced-guides/moderation), [ToS](https://bsky.social/about/support/tos)
- YouTube: [Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [Policies guide](https://developers.google.com/youtube/terms/developer-policies-guide), [Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality), [YouTube ToS](https://www.youtube.com/static?template=terms)
- Security: [OWASP Top 10:2025](https://owasp.org/Top10/2025/), [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/), [OWASP Cheat Sheets](https://cheatsheetseries.owasp.org/)
- Legal: [FTC COPPA amendments](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule), [DMCA Directory FAQ](https://copyright.gov/dmca-directory/faq.html), [GDPR text](https://gdpr-info.eu/)
