import type { FeedItem } from "@shared/types";

/**
 * RSS / Atom fixtures.
 *
 * REAL (normalized from rbren/rss-parser test/input/*):
 *  - guardian.rss: two <item>s. description HTML stripped to text (as the server must),
 *    largest <media:content> → image, <dc:creator> → author. Original pubDates
 *    2018-01-31; re-dated into the demo window.
 *  - heise.atom: German entry with umlauts; <img> pulled out of the HTML <content>.
 *    Original http:// URLs upgraded to https:// (see CONTRACT_NOTES.md: mixed content).
 *    Original published 2016-02-01T17:22:00+01:00; re-dated.
 *  - gulp-atom.atom: GitHub release entry — no image, very short text, and a RELATIVE
 *    <link href="/gulpjs/gulp/releases/tag/v3.9.0"> resolved against the feed URL.
 *    Original 2015-06-01; re-dated.
 * SYNTH: "Field Notes" blog entries (very long text, hostile text, tricky URLs).
 */
export const rssItems: FeedItem[] = [
  {
    id: "rss:https://www.theguardian.com/world/2018/jan/31/canada-border-library-gun-smuggling-case",
    sourceId: "src_rss_guardian",
    kind: "rss",
    publishedAt: "2026-12-11T23:14:52.000Z",
    url: "https://www.theguardian.com/world/2018/jan/31/canada-border-library-gun-smuggling-case",
    author: { name: "Ashifa Kassam in Stanstead, Quebec" },
    title: "Gun-smuggling case puts spotlight on library straddling US-Canada border",
    text:
      "A cross-border meeting place for divided families was the site of a plot to bring dozens of firearms from Vermont to Quebec\n\n" +
      "It was built deliberately to straddle the frontier between the two countries – a symbol of cooperation and friendship between Canada and the US.\n\n" +
      "More than a century later, the Haskell Free Library and Opera House continues to allow residents of both countries to mingle without having to cross a border.\n\nContinue reading...",
    media: [
      {
        type: "image",
        url: "https://i.guim.co.uk/img/media/b93cae31adf4537a3bb954281a6711827c396c96/0_208_3400_2040/master/3400.jpg?w=460&q=55&auto=format&usm=12&fit=max&s=596037ddb28af5387237557b22e56133",
        width: 460,
        height: 276,
      },
    ],
    kindData: { kind: "rss", feedTitle: "The Guardian" },
  },
  {
    id: "rss:https://www.theguardian.com/film/2018/jan/31/michael-haneke-kelvins-book-10-part-english-language-tv-series",
    sourceId: "src_rss_guardian",
    kind: "rss",
    publishedAt: "2026-12-12T15:31:20.000Z",
    url: "https://www.theguardian.com/film/2018/jan/31/michael-haneke-kelvins-book-10-part-english-language-tv-series",
    author: { name: "The Guardian" },
    title: "Oscar-winning director Michael Haneke to make 10-part TV series",
    text:
      "Austrian confirms he is working on Kelvin’s Book, an English language dystopian drama\n\n" +
      "Michael Haneke has become the latest high-profile film director to turn his hand to the small screen after revealing he is working on a 10-part English language TV series.\n\n" +
      "The Austrian director, who won the Palme d’Or at Cannes and best foreign language Oscar in 2012 for his film Amour, confirmed he is working on Kelvin’s Book, a dystopian story set in the near future.\n\nContinue reading...",
    media: [
      {
        type: "image",
        url: "https://i.guim.co.uk/img/media/73902655f6b7d87c620906f1583d6b6092108c67/334_103_3847_2308/master/3847.jpg?w=460&q=55&auto=format&usm=12&fit=max&s=d3026287dc60feac339f19125606b395",
        width: 460,
        height: 276,
      },
    ],
    kindData: { kind: "rss", feedTitle: "The Guardian" },
  },
  {
    id: "rss:http://heise.de/-3088438",
    sourceId: "src_rss_heise",
    kind: "rss",
    publishedAt: "2026-12-12T08:22:00.000Z",
    url: "https://www.heise.de/developer/meldung/Java-Anwendungsserver-Red-Hat-gibt-WildFly-10-frei-3088438.html",
    author: { name: "heise online" },
    title: "Java-Anwendungsserver: Red Hat gibt WildFly 10 frei",
    text:
      "Die nun verfügbare Version 10 des Enterprise-Java-Servers stellt die Basis für Red Hats kommerzielle JBoss Enterprise Application Platform 7 ist zugleich das dritte größere Release seit dem Namenswechsel des Open-Source-Projekts.",
    media: [
      {
        type: "image",
        url: "https://www.heise.de/scale/geometry/264/q80/imgs/18/1/7/3/9/9/2/1/wildfly-2bf4ffd2935e38b6-90200def80b152e9-5ba35d3770232d92.jpeg",
        alt: "WildFly 10",
        width: 264,
        height: 148,
      },
    ],
    kindData: { kind: "rss", feedTitle: "heise developer neueste Meldungen" },
  },
  {
    id: "rss:tag:github.com,2008:Repository/11167738/v3.9.0",
    sourceId: "src_rss_gulp",
    kind: "rss",
    publishedAt: "2026-12-12T21:49:41.000Z",
    url: "https://github.com/gulpjs/gulp/releases/tag/v3.9.0",
    author: { name: "contra", avatarUrl: "https://avatars3.githubusercontent.com/u/425716?v=3&s=60" },
    title: "v3.9.0",
    text: "3.9.0",
    media: [],
    kindData: { kind: "rss", feedTitle: "Release notes from gulp" },
  },
  {
    // SYNTH: very long text, hostile-looking text that must render literally,
    // and URLs that test the linkifier's edges.
    id: "rss:https://notes.example.net/2026/12/on-finishing-things",
    sourceId: "src_rss_blog",
    kind: "rss",
    publishedAt: "2026-12-13T07:30:00.000Z",
    url: "https://notes.example.net/2026/12/on-finishing-things",
    author: { name: "Field Notes" },
    title: "On finishing things (and a note about <script> tags)",
    text: [
      "I have a drawer full of half-finished notebooks. Each one starts with a confident first page, a date, a plan. Most of them trail off somewhere around page eleven, which I've come to think of as the point where novelty runs out and habit has not yet arrived.",
      "This year I tried something different: I stopped buying new notebooks until the current one was full. It sounds trivial. It was not. It meant writing on the bad days, writing the boring entries, writing \"nothing happened\" and then, more often than not, discovering that something had.",
      "A few things that helped, in no particular order:",
      "1. A fixed time. Mine is the ten minutes after the kettle boils.\n2. A low bar. One sentence counts.\n3. Reading back. Every Sunday, I read the week. That's the reward.",
      "Some reading that shaped this (the Wikipedia article on commonplace books is a rabbit hole: https://en.wikipedia.org/wiki/Commonplace_book_(disambiguation)). Also this essay, which I keep returning to — https://essays.example.org/attention?part=2&lang=en#notes.",
      "A note for the technically curious: this feed used to break some readers because I wrote about <script>alert('hi')</script> tags and <img src=x onerror=alert(1)> in plain text. If you're seeing those characters literally, your reader is doing the right thing. Links like javascript:alert(1) and data:text/html,<b>hi</b> should NOT be clickable, and neither should ftp://files.example.net/archive.zip or a bare example.com.",
      "Finishing things is underrated. Being caught up is underrated. Closing the tab is underrated. See you next week.",
    ].join("\n\n"),
    media: [],
    kindData: { kind: "rss", feedTitle: "Field Notes" },
  },
  {
    // SYNTH: blog entry WITH an image (feed-level enclosure) and alt text.
    id: "rss:https://notes.example.net/2026/12/winter-desk",
    sourceId: "src_rss_blog",
    kind: "rss",
    publishedAt: "2026-12-13T19:05:00.000Z",
    url: "https://notes.example.net/2026/12/winter-desk",
    author: { name: "Field Notes" },
    title: "Winter desk",
    text: "Moved the desk to the window for the dark months. More light, fewer excuses.",
    media: [
      {
        type: "image",
        url: "https://notes.example.net/media/winter-desk-1600.jpg",
        thumbUrl: "https://notes.example.net/media/winter-desk-800.jpg",
        alt: "A small wooden desk under a frosted window, with an open notebook, a pencil and a mug of tea.",
        width: 1600,
        height: 1000,
      },
    ],
    kindData: { kind: "rss", feedTitle: "Field Notes" },
  },
];
