import type { FeedItem } from "@shared/types";
import { blueskyItems } from "./bluesky";
import { redditItems } from "./reddit";
import { rssItems } from "./rss";
import { youtubeItems } from "./youtube";

export { fixtureSources, failingSourceIds } from "./sources";
export { blueskyItems, redditItems, rssItems, youtubeItems };

/** Every fixture item, ascending by publishedAt (the feed's natural order). */
export const allFixtureItems: FeedItem[] = [...blueskyItems, ...youtubeItems, ...redditItems, ...rssItems].sort(
  (a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt),
);
