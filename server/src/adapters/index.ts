import type { Config } from "../config.ts";
import { blueskyAdapter } from "./bluesky.ts";
import { createRedditAdapter } from "./reddit.ts";
import { rssAdapter } from "./rss.ts";
import type { AdapterRegistry } from "./types.ts";
import { youtubeAdapter } from "./youtube.ts";

export function createAdapters(cfg: Pick<Config, "REDDIT_ENABLED" | "UPSTREAM_CONTACT">): AdapterRegistry {
  return {
    bluesky: blueskyAdapter,
    youtube: youtubeAdapter,
    rss: rssAdapter,
    ...(cfg.REDDIT_ENABLED ? { reddit: createRedditAdapter(cfg.UPSTREAM_CONTACT) } : {}),
  };
}
