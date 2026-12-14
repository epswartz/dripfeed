import type { SourceKind } from "@shared/types";

export const KIND_LABEL: Record<SourceKind, string> = {
  bluesky: "Bluesky",
  youtube: "YouTube",
  reddit: "Reddit",
  rss: "RSS",
};

/** Name of the place a link-out goes, for "Open on …" labels. */
export const KIND_PLATFORM: Record<SourceKind, string> = {
  bluesky: "Bluesky",
  youtube: "YouTube",
  reddit: "Reddit",
  rss: "the site",
};

export const KIND_INPUT_HINT: Record<SourceKind, { label: string; placeholder: string; help: string }> = {
  bluesky: { label: "Bluesky handle", placeholder: "alice.bsky.social", help: "A handle, @handle, or bsky.app profile link." },
  youtube: { label: "YouTube channel", placeholder: "https://www.youtube.com/@channel", help: "A channel URL, @handle, or channel id (UC…)." },
  reddit: { label: "Subreddit", placeholder: "r/rust", help: "A subreddit name like r/rust, or its URL." },
  rss: { label: "Feed URL", placeholder: "https://example.com/feed.xml", help: "The full https:// address of an RSS or Atom feed." },
};
