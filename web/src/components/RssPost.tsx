import { forwardRef } from "react";
import type { FeedItem } from "@shared/types";
import { ExternalLink } from "./ExternalLink";
import { LinkifiedText } from "./LinkifiedText";
import { MediaList } from "./Media";
import { PostCard, type PostCardProps } from "./PostCard";

export const RssPost = forwardRef<HTMLElement, { item: FeedItem; state?: PostCardProps["state"] }>(function RssPost({ item, state }, ref) {
  const kd = item.kindData?.kind === "rss" ? item.kindData : undefined;
  const feedTitle = kd?.feedTitle && kd.feedTitle !== item.author.name ? kd.feedTitle : undefined;
  return (
    <PostCard ref={ref} item={item} state={state} context={feedTitle ? <bdi>{feedTitle}</bdi> : undefined}>
      {item.title ? (
        <h3 className="post-title" dir="auto">
          <ExternalLink href={item.url}>{item.title}</ExternalLink>
        </h3>
      ) : null}
      <MediaList media={item.media} />
      {item.text ? <LinkifiedText text={item.text} collapseAt={420} /> : null}
    </PostCard>
  );
});
