import { forwardRef } from "react";
import type { FeedItem } from "@shared/types";
import { ExternalLink } from "./ExternalLink";
import { LinkifiedText } from "./LinkifiedText";
import { MediaList, SensitiveGate } from "./Media";
import { PostCard, QuotedPost, type PostCardProps } from "./PostCard";
import { Stat } from "./Stat";

export const RedditPost = forwardRef<HTMLElement, { item: FeedItem; state?: PostCardProps["state"] }>(function RedditPost(
  { item, state },
  ref,
) {
  const kd = item.kindData?.kind === "reddit" ? item.kindData : undefined;
  const nsfw = kd?.nsfw ?? false;
  const spoiler = kd?.spoiler ?? false;
  const reason = nsfw && spoiler ? "nsfw-spoiler" : nsfw ? "nsfw" : spoiler ? "spoiler" : null;

  const body = (
    <>
      <MediaList media={item.media} />
      {item.text ? <LinkifiedText text={item.text} collapseAt={500} /> : null}
      {item.quote ? (
        <QuotedPost quote={item.quote}>
          {item.quote.title ? <p className="post-title-small" dir="auto">{item.quote.title}</p> : null}
          <MediaList media={item.quote.media} />
        </QuotedPost>
      ) : null}
    </>
  );
  const hasBody = item.media.length > 0 || !!item.text || !!item.quote;

  return (
    <PostCard
      ref={ref}
      item={item}
      state={state}
      context={
        kd ? (
          <ExternalLink href={`https://www.reddit.com/r/${encodeURIComponent(kd.subreddit)}/`} className="subreddit-link">
            r/{kd.subreddit}
          </ExternalLink>
        ) : undefined
      }
      stats={
        kd ? (
          <>
            <Stat n={kd.score} label="points" singular="point" />
            <Stat n={kd.commentCount} label="comments" singular="comment" />
          </>
        ) : undefined
      }
    >
      <div className="reddit-tags">
        {nsfw ? <span className="tag tag-nsfw">NSFW</span> : null}
        {spoiler ? <span className="tag tag-spoiler">Spoiler</span> : null}
        {kd?.flair && kd.flair.toLowerCase() !== "nsfw" && kd.flair.toLowerCase() !== "spoilers" ? (
          <span className="tag" dir="auto">
            {kd.flair}
          </span>
        ) : null}
      </div>
      {item.title ? (
        <h3 className="post-title" dir="auto">
          <ExternalLink href={item.url}>{item.title}</ExternalLink>
        </h3>
      ) : null}
      {hasBody ? reason ? <SensitiveGate reason={reason}>{body}</SensitiveGate> : body : null}
    </PostCard>
  );
});
