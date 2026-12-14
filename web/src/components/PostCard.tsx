import { forwardRef, useId, type ReactNode } from "react";
import type { Author, FeedItem } from "@shared/types";
import { KIND_LABEL, KIND_PLATFORM } from "../lib/sourceMeta";
import { fullTime, relativeTime } from "../lib/time";
import { useApp } from "../state/AppContext";
import { Avatar } from "./Avatar";
import { ExternalLink } from "./ExternalLink";

export interface PostCardProps {
  item: FeedItem;
  /** "read" items (scrollback) are visually quieter. */
  state?: "read" | "current" | "unread" | "saved";
  /** Optional extra line in the header, e.g. "r/AskReddit". */
  context?: ReactNode;
  /** Small footer stats (likes, score…). */
  stats?: ReactNode;
  children?: ReactNode;
}

/**
 * Shared shell for every post kind: source badge, author, relative time,
 * link-out and save button. Kind-specific components render the body.
 */
export const PostCard = forwardRef<HTMLElement, PostCardProps>(function PostCard(
  { item, state = "unread", context, stats, children },
  ref,
) {
  const { isSaved, toggleSave } = useApp();
  const saved = isSaved(item.id);
  const headingId = useId();
  const platform = KIND_PLATFORM[item.kind];
  return (
    <article
      ref={ref}
      className={`post-card post-${item.kind} is-${state}`}
      aria-labelledby={headingId}
      data-item-id={item.id}
      tabIndex={-1}
    >
      {item.repostedBy ? <RepostLine by={item.repostedBy} /> : null}
      <header className="post-header">
        <Avatar name={item.author.name} url={item.author.avatarUrl} />
        <div className="post-byline">
          <h2 className="post-author" id={headingId}>
            <ExternalLink href={item.author.url} className="author-link">
              <bdi>{item.author.name}</bdi>
            </ExternalLink>
            <span className="visually-hidden">
              {`, ${KIND_LABEL[item.kind]}, ${relativeTime(item.publishedAt)} ago${state === "read" ? ", already read" : ""}`}
            </span>
          </h2>
          <div className="post-meta">
            <span className={`source-badge badge-${item.kind}`}>{KIND_LABEL[item.kind]}</span>
            {item.author.handle && item.kind === "bluesky" ? (
              <span className="post-handle">
                <bdi>@{item.author.handle}</bdi>
              </span>
            ) : null}
            {context ? <span className="post-context">{context}</span> : null}
            <span aria-hidden="true">·</span>
            <ExternalLink href={item.url} className="post-time" title={`${fullTime(item.publishedAt)} — open on ${platform}`}>
              <time dateTime={item.publishedAt}>{relativeTime(item.publishedAt)}</time>
            </ExternalLink>
          </div>
        </div>
      </header>

      <div className="post-body">{children}</div>

      <footer className="post-footer">
        {stats ? <div className="post-stats">{stats}</div> : <span />}
        <div className="post-actions">
          <button
            type="button"
            className={`icon-button save-button${saved ? " is-saved" : ""}`}
            aria-pressed={saved}
            aria-label={saved ? "Unsave post" : "Save post"}
            title={saved ? "Unsave" : "Save"}
            onClick={() => void toggleSave(item)}
          >
            <BookmarkIcon filled={saved} />
            <span className="action-label">{saved ? "Saved" : "Save"}</span>
          </button>
          <ExternalLink href={item.url} className="icon-button open-button" aria-label={`Open on ${platform} (new tab)`}>
            <OpenIcon />
            <span className="action-label">Open</span>
          </ExternalLink>
        </div>
      </footer>
    </article>
  );
});

function RepostLine({ by }: { by: Author }) {
  return (
    <p className="repost-line">
      <RepostIcon /> Reposted by{" "}
      <ExternalLink href={by.url}>
        <bdi>{by.name}</bdi>
      </ExternalLink>
    </p>
  );
}

/** Compact one-level quoted post (bluesky quote / reddit crosspost parent). */
export function QuotedPost({ quote, children }: { quote: NonNullable<FeedItem["quote"]>; children?: ReactNode }) {
  return (
    <div className="quoted-post">
      <div className="quoted-header">
        <Avatar name={quote.author.name} url={quote.author.avatarUrl} size={20} />
        <bdi className="quoted-author">{quote.author.name}</bdi>
        {quote.author.handle ? (
          <span className="post-handle">
            <bdi>@{quote.author.handle}</bdi>
          </span>
        ) : null}
        <span aria-hidden="true">·</span>
        <ExternalLink href={quote.url} className="post-time" aria-label={`Quoted post, ${relativeTime(quote.publishedAt)} ago — open`}>
          <time dateTime={quote.publishedAt}>{relativeTime(quote.publishedAt)}</time>
        </ExternalLink>
      </div>
      {children}
    </div>
  );
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M6 3.5h12a.5.5 0 0 1 .5.5v16.2a.3.3 0 0 1-.48.24L12 16l-6.02 4.44a.3.3 0 0 1-.48-.24V4a.5.5 0 0 1 .5-.5z" />
    </svg>
  );
}
function OpenIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}
function RepostIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4" />
    </svg>
  );
}
