import { forwardRef } from "react";
import type { FeedItem } from "@shared/types";
import { LinkifiedText } from "./LinkifiedText";
import { MediaList } from "./Media";
import { PostCard, QuotedPost, type PostCardProps } from "./PostCard";
import { Stat } from "./Stat";

export const BlueskyPost = forwardRef<HTMLElement, { item: FeedItem; state?: PostCardProps["state"] }>(function BlueskyPost(
  { item, state },
  ref,
) {
  const kd = item.kindData?.kind === "bluesky" ? item.kindData : undefined;
  return (
    <PostCard
      ref={ref}
      item={item}
      state={state}
      stats={
        kd ? (
          <>
            <Stat n={kd.replyCount} label="replies" singular="reply" />
            <Stat n={kd.repostCount} label="reposts" singular="repost" />
            <Stat n={kd.likeCount} label="likes" singular="like" />
          </>
        ) : undefined
      }
    >
      {item.text ? <LinkifiedText text={item.text} /> : null}
      <MediaList media={item.media} />
      {item.quote ? (
        <QuotedPost quote={item.quote}>
          {item.quote.text ? <LinkifiedText text={item.quote.text} collapseAt={280} /> : null}
          <MediaList media={item.quote.media} />
        </QuotedPost>
      ) : null}
    </PostCard>
  );
});
