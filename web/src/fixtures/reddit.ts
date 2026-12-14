import type { FeedItem } from "@shared/types";

/**
 * Reddit fixtures.
 *
 * REAL: the two r/AskReddit self posts are normalized from the /r/askreddit/hot.json
 * listing recorded in praw-dev/praw tests/integration/cassettes/TestSubredditListings.test_hot.json
 * (t3 fields: name -> id, permalink -> url, selftext -> text, link_flair_text -> flair,
 * over_18 -> nsfw, spoiler, score, num_comments). Normalization applied as the server
 * would: markdown emphasis (**bold**, ~~strike~~) stripped to plain text.
 * publishedAt re-dated into the demo window (originals: {"reddit:t3_46c00m": "2016-02-18T00:30:45.000Z", "reddit:t3_488k4a": "2016-02-29T05:16:01.000Z"}).
 *
 * SYNTH (shaped after the same listing fields + post_hint/preview/url_overridden_by_dest):
 * image post, link post, spoiler self post, NSFW image post.
 */
const realAskReddit: FeedItem[] = [
  {
    "id": "reddit:t3_46c00m",
    "sourceId": "src_reddit_askreddit",
    "kind": "reddit",
    "publishedAt": "2026-12-11T22:15:45.000Z",
    "url": "https://www.reddit.com/r/AskReddit/comments/46c00m/the_askreddit_mobile_design_extravaganza_contest/",
    "author": {
      "name": "u/orangejulius",
      "handle": "orangejulius",
      "url": "https://www.reddit.com/user/orangejulius/"
    },
    "title": "THE ASKREDDIT MOBILE DESIGN EXTRAVAGANZA CONTEST!",
    "text": "Hi everybody! (Hi Doctor Nick!)\n\nAskReddit needs some mobile artwork for our banner and snoo. We're having a contest for the best mobile design. Enter a snoo and a banner and we'll pick the ones that we think best represent AskReddit.\n\nIcon must be 256x256 pixels. PNG or JPG only.\nHeader for the banner should have 10:3 aspect ratio. PNG or JPG only. minimum size: 640x192px / maximum size: 1280x384px\n\nFABULOUS PRIZES!\n\nYou will have the ability to tell all your friends that you made some artwork for a super cool Internet message board. Bask in the glow of the jealousy of your friends while they wonder \"why can't I be that cool?\"\n\nFor real though - we will give the winner some special picture flair. We only give it away for special contributions to the sub (like the stylesheet) and you'll get to stand out when you post on AskReddit.\nWe'd give you gold but we're broke. Philanthropist and Admin, /u/drunken_economist, generously donated 4 creddits as prize gold.  \n\nPRIZES INCLUDE: picture flair! AND reddit gold!\n\nSpeaking of which—would you like to donate to the Human Fund?\n\nPost your entries in this thread as a top comment for consideration.\n\nIf you make changes or add stuff in the comment threads beneath your entry be sure to EDIT ALL OF THEM INTO THE TOP LEVEL COMMENT.",
    "media": [],
    "kindData": {
      "kind": "reddit",
      "subreddit": "AskReddit",
      "score": 1382,
      "commentCount": 433,
      "flair": "Modpost",
      "nsfw": false,
      "spoiler": false
    }
  },
  {
    "id": "reddit:t3_488k4a",
    "sourceId": "src_reddit_askreddit",
    "kind": "reddit",
    "publishedAt": "2026-12-12T09:56:01.000Z",
    "url": "https://www.reddit.com/r/AskReddit/comments/488k4a/the_leonardo_davinci_wins_the_golden_globe/",
    "author": {
      "name": "u/roastedbagel",
      "handle": "roastedbagel",
      "url": "https://www.reddit.com/user/roastedbagel/"
    },
    "title": "The Leonardo DaVinci wins the Golden Globe Megathread! What do we do now?",
    "text": "Please use this thread to discuss all things Leo + Oscar related. Feel free to post your own questions as top level replies as their own mini threads.",
    "media": [],
    "kindData": {
      "kind": "reddit",
      "subreddit": "AskReddit",
      "score": 1394,
      "commentCount": 506,
      "flair": "Breaking News",
      "nsfw": false,
      "spoiler": false
    }
  }
];

export const redditItems: FeedItem[] = [
  ...realAskReddit,
  {
    // Image post (post_hint: "image"). Reddit has no alt text -> alt omitted.
    id: "reddit:t3_1hc9k2x",
    sourceId: "src_reddit_earthporn",
    kind: "reddit",
    publishedAt: "2026-12-12T14:40:17.000Z",
    url: "https://www.reddit.com/r/EarthPorn/comments/1hc9k2x/first_light_on_the_dolomites_italy_oc_4032x3024/",
    author: { name: "u/alpenglow_amy", handle: "alpenglow_amy", url: "https://www.reddit.com/user/alpenglow_amy/" },
    title: "First light on the Dolomites, Italy [OC] [4032x3024]",
    media: [
      {
        type: "image",
        url: "https://i.redd.it/8w2k1x9fz36e1.jpeg",
        thumbUrl: "https://preview.redd.it/8w2k1x9fz36e1.jpeg?width=640&crop=smart&auto=webp&s=2a1f0c3e9b",
        width: 4032,
        height: 3024,
      },
    ],
    kindData: { kind: "reddit", subreddit: "EarthPorn", score: 15234, commentCount: 212, nsfw: false, spoiler: false },
  },
  {
    // Link post (post_hint: "link") -> link card. Title is the user's, card title is the page's.
    id: "reddit:t3_1hcb0qa",
    sourceId: "src_reddit_programming",
    kind: "reddit",
    publishedAt: "2026-12-12T17:22:48.000Z",
    url: "https://www.reddit.com/r/programming/comments/1hcb0qa/why_we_stopped_using_microservices_for_our_side/",
    author: { name: "u/kernel_panic_at_the_disco", handle: "kernel_panic_at_the_disco", url: "https://www.reddit.com/user/kernel_panic_at_the_disco/" },
    title: "Why we stopped using microservices for our side project (and what we use instead)",
    media: [
      {
        type: "link",
        url: "https://blog.example.dev/posts/boring-monolith?utm_source=reddit",
        title: "The boring monolith: a love letter",
        description: "Three engineers, one Postgres, zero Kubernetes. What we learned after a year of deleting infrastructure.",
        thumbUrl: "https://external-preview.redd.it/boring-monolith-thumb.jpg?width=320&crop=smart&s=91ab",
      },
    ],
    kindData: { kind: "reddit", subreddit: "programming", score: 987, commentCount: 341, flair: "Discussion", nsfw: false, spoiler: false },
  },
  {
    // Spoiler self post - text blurred until tapped.
    id: "reddit:t3_1hcd4mz",
    sourceId: "src_reddit_television",
    kind: "reddit",
    publishedAt: "2026-12-12T21:03:30.000Z",
    url: "https://www.reddit.com/r/television/comments/1hcd4mz/that_finale_twist/",
    author: { name: "u/couch_critic", handle: "couch_critic", url: "https://www.reddit.com/user/couch_critic/" },
    title: "That finale twist: discussion thread",
    text: "So the lighthouse keeper was the narrator the whole time. Rewatching episode 2 with that in mind, the clues were everywhere: the logbook handwriting, the clock that never changes, the way nobody answers him directly.",
    media: [],
    kindData: { kind: "reddit", subreddit: "television", score: 4521, commentCount: 1893, flair: "Spoilers", nsfw: false, spoiler: true },
  },
  {
    // NSFW-flagged image post (medical) - media blurred until tapped. Deleted author.
    id: "reddit:t3_1hcf7rt",
    sourceId: "src_reddit_medizzy",
    kind: "reddit",
    publishedAt: "2026-12-13T02:18:55.000Z",
    url: "https://www.reddit.com/r/medizzy/comments/1hcf7rt/healed_skin_graft_six_months_post_op/",
    author: { name: "u/[deleted]" },
    title: "Healed skin graft, six months post-op",
    media: [
      {
        type: "image",
        url: "https://i.redd.it/n3kz0q2lq76e1.jpeg",
        thumbUrl: "https://preview.redd.it/n3kz0q2lq76e1.jpeg?width=640&crop=smart&auto=webp&s=77c2",
        width: 3000,
        height: 3000,
      },
    ],
    kindData: { kind: "reddit", subreddit: "medizzy", score: 2210, commentCount: 96, flair: "NSFW", nsfw: true, spoiler: false },
  },
];
