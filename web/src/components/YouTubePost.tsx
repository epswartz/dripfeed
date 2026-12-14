import { forwardRef, useState } from "react";
import type { FeedItem, Media } from "@shared/types";
import { formatDuration } from "../lib/time";
import { safeHttpUrl } from "../lib/url";
import { ExternalLink } from "./ExternalLink";
import { LinkifiedText } from "./LinkifiedText";
import { PostCard, type PostCardProps } from "./PostCard";
import { Stat } from "./Stat";

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export const YouTubePost = forwardRef<HTMLElement, { item: FeedItem; state?: PostCardProps["state"] }>(function YouTubePost(
  { item, state },
  ref,
) {
  const kd = item.kindData?.kind === "youtube" ? item.kindData : undefined;
  const video = item.media.find((m): m is Extract<Media, { type: "video" }> => m.type === "video");
  const videoId = kd && VIDEO_ID.test(kd.videoId) ? kd.videoId : undefined;
  const isShort = kd?.isShort ?? false;
  const duration = kd?.durationSec ?? video?.durationSec;
  const thumb = safeHttpUrl(video?.thumbUrl) ?? (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined);

  return (
    <PostCard
      ref={ref}
      item={item}
      state={state}
      context={isShort ? <span className="tag tag-short">Short</span> : undefined}
      stats={kd?.viewCount !== undefined ? <Stat n={kd.viewCount} label="views" singular="view" /> : undefined}
    >
      {item.title ? (
        <h3 className="post-title" dir="auto">
          <ExternalLink href={item.url}>{item.title}</ExternalLink>
        </h3>
      ) : null}
      <VideoPlayer
        title={item.title ?? "YouTube video"}
        url={item.url}
        thumb={thumb}
        videoId={videoId}
        isShort={isShort}
        duration={duration}
      />
      {item.text ? <LinkifiedText text={item.text} collapseAt={240} className="video-description" /> : null}
    </PostCard>
  );
});

/**
 * Thumbnail that links out. Embedding is opt-in per video: nothing from
 * YouTube is loaded (beyond the thumbnail image) until the reader asks, and
 * then only from the privacy-enhanced youtube-nocookie.com domain.
 */
function VideoPlayer(props: { title: string; url: string; thumb?: string; videoId?: string; isShort: boolean; duration?: number }) {
  const { title, url, thumb, videoId, isShort, duration } = props;
  const [playing, setPlaying] = useState(false);
  const cls = `video ${isShort ? "video-short" : "video-wide"}`;

  if (playing && videoId) {
    return (
      <div className={cls}>
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
          title={`YouTube player: ${title}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          allowFullScreen
        />
      </div>
    );
  }
  return (
    <div className={cls}>
      <ExternalLink href={url} className="video-thumb-link" aria-label={`Watch on YouTube: ${title} (new tab)`}>
        {thumb ? <img src={thumb} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : <span className="media-broken">No thumbnail</span>}
        {duration ? <span className="video-duration">{formatDuration(duration)}</span> : null}
      </ExternalLink>
      {videoId ? (
        <button type="button" className="video-play" onClick={() => setPlaying(true)} aria-label={`Play here: ${title}. Loads the YouTube player.`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M8 5.5v13a.5.5 0 0 0 .77.42l10-6.5a.5.5 0 0 0 0-.84l-10-6.5A.5.5 0 0 0 8 5.5z" />
          </svg>
          Play here
        </button>
      ) : null}
    </div>
  );
}
