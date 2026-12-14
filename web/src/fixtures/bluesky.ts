import type { Author, FeedItem } from "@shared/types";

/**
 * Bluesky fixtures — SYNTHESIZED content, normalized from the real view shapes
 * in bluesky-social/atproto packages/bsky/tests/views/__snapshots__/author-feed.test.ts.snap
 * (app.bsky.feed.defs#feedViewPost: post.author / post.record.text / embed views
 * app.bsky.embed.images#view {thumb, fullsize, alt, aspectRatio}, external#view
 * {uri,title,description,thumb}, record#viewRecord for quotes, reason#reasonRepost).
 * The snapshot's own content is test placeholders ("user(0)", "cids(1)"), so text,
 * DIDs and CIDs here are invented. Mapping used:
 *   id        = `bluesky:${post.uri}`
 *   url       = https://bsky.app/profile/{handle}/post/{rkey}
 *   media     = images → {type:"image", url: fullsize, thumbUrl: thumb, alt, width, height}
 *               external → {type:"link", url: uri, title, description, thumbUrl: thumb}
 */
const ana: Author = {
  name: "Ana Lima",
  handle: "ana.bsky.social",
  avatarUrl:
    "https://cdn.bsky.app/img/avatar/plain/did:plc:4c3vqfm7tjrxrbpzcs6tp2ma/bafkreiaxb2ewgcbu4cegf3a6inxfnfbzuyxv2nmq2fqyd7akk3jn6s5c4e@jpeg",
  url: "https://bsky.app/profile/ana.bsky.social",
};
const noor: Author = {
  name: "نور الهدى",
  handle: "noor.example.com",
  // no avatarUrl on purpose — exercises the fallback avatar
  url: "https://bsky.app/profile/noor.example.com",
};
const tomas: Author = {
  // Reposted author, not followed directly; missing display name falls back to handle upstream.
  name: "tomas.bsky.social",
  handle: "tomas.bsky.social",
  url: "https://bsky.app/profile/tomas.bsky.social",
};
const birdlab: Author = {
  name: "Urban Bird Lab 🐦",
  handle: "birdlab.org",
  avatarUrl:
    "https://cdn.bsky.app/img/avatar/plain/did:plc:7yb2hpgmh4ff2xjrr7ys3xme/bafkreihd3bnulmhvf3v2rr5cbj4tpvgmf7nb6vtvlztt7gxvhu7ln5tfuq@jpeg",
  url: "https://bsky.app/profile/birdlab.org",
};

const img = (did: string, cid: string) => ({
  url: `https://cdn.bsky.app/img/feed_fullsize/plain/${did}/${cid}@jpeg`,
  thumbUrl: `https://cdn.bsky.app/img/feed_thumbnail/plain/${did}/${cid}@jpeg`,
});

export const blueskyItems: FeedItem[] = [
  {
    // Plain text post with emoji (incl. ZWJ sequences) and a URL to linkify.
    id: "bluesky:at://did:plc:4c3vqfm7tjrxrbpzcs6tp2ma/app.bsky.feed.post/3lc2abcdx2k2s",
    sourceId: "src_bsky_ana",
    kind: "bluesky",
    publishedAt: "2026-12-12T07:41:09.000Z",
    url: "https://bsky.app/profile/ana.bsky.social/post/3lc2abcdx2k2s",
    author: ana,
    text:
      "first frost on the allotment this morning ❄️🥬 the kale is fine, the nasturtiums are not 🫠\n\n" +
      "👩🏽‍🌾 tip from my neighbour: fleece goes on BEFORE sunset, not after. Notes here: https://ana-grows.example.com/notes/frost-2026.",
    media: [],
    kindData: { kind: "bluesky", likeCount: 42, repostCount: 3, replyCount: 7 },
  },
  {
    // Images with alt (one image deliberately has no alt text).
    id: "bluesky:at://did:plc:4c3vqfm7tjrxrbpzcs6tp2ma/app.bsky.feed.post/3lc2cq4h7kz2e",
    sourceId: "src_bsky_ana",
    kind: "bluesky",
    publishedAt: "2026-12-12T11:02:44.000Z",
    url: "https://bsky.app/profile/ana.bsky.social/post/3lc2cq4h7kz2e",
    author: ana,
    text: "Harvest haul before the cold snap. Two pics because I'm proud of the squash.",
    media: [
      {
        type: "image",
        ...img("did:plc:4c3vqfm7tjrxrbpzcs6tp2ma", "bafkreibm6vzcqhbbqoy3c4o3ydrcxjntkftfbd7oj6glzjpzqe5szhqc3m"),
        alt: "A wooden crate on a garden path holding three butternut squash, a bunch of kale and a handful of small red chillies.",
        width: 2000,
        height: 1500,
      },
      {
        type: "image",
        ...img("did:plc:4c3vqfm7tjrxrbpzcs6tp2ma", "bafkreigxl7ruw2xtvk5e7npuxqkbxgfqs7tqlzt7xfkkxomfrw4vxgduce"),
        // alt intentionally missing
        width: 1500,
        height: 2000,
      },
    ],
    kindData: { kind: "bluesky", likeCount: 128, repostCount: 9, replyCount: 14 },
  },
  {
    // RTL text with hashtags and an embedded LTR URL. No avatar.
    id: "bluesky:at://did:plc:q6gjnaw2blty4crticxkmujt/app.bsky.feed.post/3lc2f2xwmzs2c",
    sourceId: "src_bsky_noor",
    kind: "bluesky",
    publishedAt: "2026-12-12T13:25:00.000Z",
    url: "https://bsky.app/profile/noor.example.com/post/3lc2f2xwmzs2c",
    author: noor,
    text:
      "صباح الخير من عمّان ☕️ قرأت اليوم مقالًا جميلًا عن الخط العربي وتاريخه، أنصح به بشدة: https://example.org/ar/calligraphy?ref=bsky\n\n#خط_عربي #قراءة",
    media: [],
    kindData: { kind: "bluesky", likeCount: 17, repostCount: 2, replyCount: 1 },
  },
  {
    // External link card (app.bsky.embed.external#view).
    id: "bluesky:at://did:plc:7yb2hpgmh4ff2xjrr7ys3xme/app.bsky.feed.post/3lc2hlw6u3c2r",
    sourceId: "src_bsky_ana",
    kind: "bluesky",
    publishedAt: "2026-12-12T16:10:31.000Z",
    url: "https://bsky.app/profile/ana.bsky.social/post/3lc2hlw6u3c2r",
    author: ana,
    text: "This is the most soothing thing I've read all week",
    media: [
      {
        type: "link",
        url: "https://www.example.com/longreads/2026/12/the-quiet-work-of-hedgerows",
        title: "The quiet work of hedgerows",
        description:
          "For centuries they marked boundaries. Now ecologists say Britain's hedgerows are doing far more — sheltering, feeding and connecting wildlife across a fragmented landscape.",
        thumbUrl:
          "https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:4c3vqfm7tjrxrbpzcs6tp2ma/bafkreie5ef3yqpdqz4nd2wh3iurwqumh5yghx7j2xqh3k3gfoxbjuyxeqi@jpeg",
      },
    ],
    kindData: { kind: "bluesky", likeCount: 63, repostCount: 11, replyCount: 2 },
  },
  {
    // Quote post (app.bsky.embed.recordWithMedia / record#viewRecord), quoting a post with an image.
    id: "bluesky:at://did:plc:4c3vqfm7tjrxrbpzcs6tp2ma/app.bsky.feed.post/3lc2lw2vbqs2d",
    sourceId: "src_bsky_ana",
    kind: "bluesky",
    publishedAt: "2026-12-12T19:48:02.000Z",
    url: "https://bsky.app/profile/ana.bsky.social/post/3lc2lw2vbqs2d",
    author: ana,
    text: "the robins near me have been doing this too!! is it the mild autumn?",
    media: [],
    quote: {
      id: "bluesky:at://did:plc:7yb2hpgmh4ff2xjrr7ys3xme/app.bsky.feed.post/3lc2kq3ra7k2y",
      kind: "bluesky",
      publishedAt: "2026-12-12T18:30:00.000Z",
      url: "https://bsky.app/profile/birdlab.org/post/3lc2kq3ra7k2y",
      author: birdlab,
      text: "Reports are coming in of robins singing at night under streetlights. They're not confused — artificial light shifts when they defend territory. Keep the sightings coming 🙏",
      media: [
        {
          type: "image",
          ...img("did:plc:7yb2hpgmh4ff2xjrr7ys3xme", "bafkreid7sk3ziqrfyfcjv7r3ohqzaqyafbzdvyrqyhxctgoedf6l6umnnu"),
          alt: "A European robin perched on a lamppost at night, lit orange by a sodium streetlight.",
          width: 1600,
          height: 1067,
        },
      ],
    },
    kindData: { kind: "bluesky", likeCount: 8, repostCount: 0, replyCount: 3 },
  },
  {
    // Repost (reason#reasonRepost): Ana reposted tomas, who has no display name/avatar.
    id: "bluesky:at://did:plc:yk4dd2qkboz2yv6tpubpc6co/app.bsky.feed.post/3lc2p7gmxhk2a",
    sourceId: "src_bsky_ana",
    kind: "bluesky",
    publishedAt: "2026-12-13T06:05:12.000Z",
    url: "https://bsky.app/profile/tomas.bsky.social/post/3lc2p7gmxhk2a",
    author: tomas,
    repostedBy: ana,
    text: "PSA: the community seed swap is back on Saturday 10–1 at the library. Bring envelopes. Bring labels. Please label your seeds 😅",
    media: [],
    kindData: { kind: "bluesky", likeCount: 210, repostCount: 88, replyCount: 12 },
  },
];
