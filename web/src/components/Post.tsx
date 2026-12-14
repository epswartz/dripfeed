import { forwardRef } from "react";
import type { FeedItem } from "@shared/types";
import { BlueskyPost } from "./BlueskyPost";
import type { PostCardProps } from "./PostCard";
import { RedditPost } from "./RedditPost";
import { RssPost } from "./RssPost";
import { YouTubePost } from "./YouTubePost";

/** Dispatches to the per-kind renderer. */
export const Post = forwardRef<HTMLElement, { item: FeedItem; state?: PostCardProps["state"] }>(function Post(props, ref) {
  switch (props.item.kind) {
    case "bluesky":
      return <BlueskyPost ref={ref} {...props} />;
    case "youtube":
      return <YouTubePost ref={ref} {...props} />;
    case "reddit":
      return <RedditPost ref={ref} {...props} />;
    case "rss":
      return <RssPost ref={ref} {...props} />;
  }
});
