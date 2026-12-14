import type { Source } from "@shared/types";

/**
 * Followed sources for the fake backend.
 * Provenance per source is noted inline: REAL = identifiers/metadata taken from
 * a public test fixture; SYNTH = invented, shaped after the documented API.
 */
export const fixtureSources: Source[] = [
  {
    // SYNTH — fictional account; avatar URL follows the cdn.bsky.app pattern.
    id: "src_bsky_ana",
    kind: "bluesky",
    identifier: "did:plc:4c3vqfm7tjrxrbpzcs6tp2ma",
    displayName: "Ana Lima",
    avatarUrl: "https://cdn.bsky.app/img/avatar/plain/did:plc:4c3vqfm7tjrxrbpzcs6tp2ma/bafkreiaxb2ewgcbu4cegf3a6inxfnfbzuyxv2nmq2fqyd7akk3jn6s5c4e@jpeg",
    homeUrl: "https://bsky.app/profile/ana.bsky.social",
    addedAt: "2026-11-02T09:14:00.000Z",
  },
  {
    // SYNTH — RTL (Arabic) poster with NO avatar.
    id: "src_bsky_noor",
    kind: "bluesky",
    identifier: "did:plc:q6gjnaw2blty4crticxkmujt",
    displayName: "نور الهدى",
    homeUrl: "https://bsky.app/profile/noor.example.com",
    addedAt: "2026-11-20T18:00:00.000Z",
  },
  {
    // REAL — channel id/title from mmcdole/gofeed testdata/samples/youtube_mediarss_atom10.xml
    id: "src_yt_googledevs",
    kind: "youtube",
    identifier: "UC_x5XG1OV2P6uZZ5FSM9Ttw",
    displayName: "Google for Developers",
    avatarUrl: "https://yt3.ggpht.com/ytc/AIdro_kqUwoe1ZbCgOkh7Y_jhgD6zP1NwrKXxNWDPZZEBeHn-9c=s88-c-k-c0x00ffffff-no-rj",
    homeUrl: "https://www.youtube.com/channel/UC_x5XG1OV2P6uZZ5FSM9Ttw",
    addedAt: "2026-10-01T12:00:00.000Z",
  },
  {
    // SYNTH — small channel that posts Shorts.
    id: "src_yt_pottery",
    kind: "youtube",
    identifier: "UCq3mQ2y9cX7v0Pn4eK8tWbA",
    displayName: "Slow Clay Studio",
    avatarUrl: "https://yt3.ggpht.com/slowclay-avatar=s88-c-k-c0x00ffffff-no-rj",
    homeUrl: "https://www.youtube.com/channel/UCq3mQ2y9cX7v0Pn4eK8tWbA",
    addedAt: "2026-11-11T08:30:00.000Z",
  },
  {
    // REAL — r/AskReddit listing captured in praw-dev/praw cassette TestSubredditListings.test_hot.json
    id: "src_reddit_askreddit",
    kind: "reddit",
    identifier: "askreddit",
    displayName: "r/AskReddit",
    homeUrl: "https://www.reddit.com/r/AskReddit/",
    addedAt: "2026-09-15T10:00:00.000Z",
  },
  {
    id: "src_reddit_earthporn",
    kind: "reddit",
    identifier: "earthporn",
    displayName: "r/EarthPorn",
    homeUrl: "https://www.reddit.com/r/EarthPorn/",
    addedAt: "2026-09-15T10:01:00.000Z",
  },
  {
    id: "src_reddit_programming",
    kind: "reddit",
    identifier: "programming",
    displayName: "r/programming",
    homeUrl: "https://www.reddit.com/r/programming/",
    addedAt: "2026-09-15T10:02:00.000Z",
  },
  {
    id: "src_reddit_television",
    kind: "reddit",
    identifier: "television",
    displayName: "r/television",
    homeUrl: "https://www.reddit.com/r/television/",
    addedAt: "2026-10-04T10:02:00.000Z",
  },
  {
    id: "src_reddit_medizzy",
    kind: "reddit",
    identifier: "medizzy",
    displayName: "r/medizzy",
    homeUrl: "https://www.reddit.com/r/medizzy/",
    addedAt: "2026-10-04T10:05:00.000Z",
  },
  {
    // REAL — rbren/rss-parser test/input/guardian.rss
    id: "src_rss_guardian",
    kind: "rss",
    identifier: "https://www.theguardian.com/us/rss",
    displayName: "The Guardian",
    avatarUrl: "https://assets.guim.co.uk/images/guardian-logo-rss.c45beb1bafa34b347ac333af2e6fe23f.png",
    homeUrl: "https://www.theguardian.com/us",
    addedAt: "2026-08-01T07:00:00.000Z",
  },
  {
    // REAL — rbren/rss-parser test/input/heise.atom (German, umlauts)
    id: "src_rss_heise",
    kind: "rss",
    identifier: "https://www.heise.de/developer/rss/news-atom.xml",
    displayName: "heise developer neueste Meldungen",
    homeUrl: "https://www.heise.de/developer/",
    addedAt: "2026-08-01T07:05:00.000Z",
  },
  {
    // REAL — rbren/rss-parser test/input/gulp-atom.atom (GitHub releases feed; entries have no images)
    id: "src_rss_gulp",
    kind: "rss",
    identifier: "https://github.com/gulpjs/gulp/releases.atom",
    displayName: "Release notes from gulp",
    homeUrl: "https://github.com/gulpjs/gulp/releases",
    addedAt: "2026-08-03T07:05:00.000Z",
  },
  {
    // SYNTH — a personal blog, used for long text + hostile-text cases.
    id: "src_rss_blog",
    kind: "rss",
    identifier: "https://notes.example.net/feed.xml",
    displayName: "Field Notes",
    homeUrl: "https://notes.example.net/",
    addedAt: "2026-11-30T21:00:00.000Z",
  },
  {
    // SYNTH — always fails in FakeApiClient to exercise per-source error banners.
    id: "src_rss_flaky",
    kind: "rss",
    identifier: "https://flaky.example.org/atom.xml",
    displayName: "Flaky Weekly",
    homeUrl: "https://flaky.example.org/",
    addedAt: "2026-12-01T21:00:00.000Z",
  },
];

/** Sources the FakeApiClient reports as failing on every feed fetch. */
export const failingSourceIds = new Set(["src_rss_flaky"]);
