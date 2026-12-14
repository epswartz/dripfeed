import { z } from "zod";
import type { FeedItem, SourceKind } from "../../shared/types.ts";

/**
 * Zod mirrors of shared/types.ts. Every FeedItem leaving an adapter is parsed
 * through FeedItemSchema (last line of defence: http(s)-only URLs, bounded
 * strings), and every request body is parsed before use.
 */
export const HttpUrl = z
  .string()
  .max(4096)
  .refine((s) => {
    try {
      const u = new URL(s);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "must be an http(s) URL");

export const SourceKindSchema = z.enum(["bluesky", "youtube", "reddit", "rss"]);

const Text = (max: number) => z.string().max(max);

export const AuthorSchema = z.object({
  name: Text(300),
  handle: Text(300).optional(),
  avatarUrl: HttpUrl.optional(),
  url: HttpUrl.optional(),
});

const Dim = z.number().int().nonnegative().max(100_000).optional();

export const MediaSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("image"), url: HttpUrl, thumbUrl: HttpUrl.optional(), alt: Text(5000).optional(), width: Dim, height: Dim }),
  z.object({
    type: z.literal("video"),
    url: HttpUrl,
    thumbUrl: HttpUrl.optional(),
    alt: Text(5000).optional(),
    width: Dim,
    height: Dim,
    durationSec: z.number().nonnegative().optional(),
  }),
  z.object({ type: z.literal("link"), url: HttpUrl, title: Text(1000).optional(), description: Text(5000).optional(), thumbUrl: HttpUrl.optional() }),
]);

export const KindDataSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("bluesky"), likeCount: z.number().optional(), repostCount: z.number().optional(), replyCount: z.number().optional() }),
  z.object({ kind: z.literal("youtube"), videoId: Text(64), isShort: z.boolean().optional(), durationSec: z.number().optional(), viewCount: z.number().optional() }),
  z.object({
    kind: z.literal("reddit"),
    subreddit: Text(64),
    score: z.number().optional(),
    commentCount: z.number().optional(),
    flair: Text(200).optional(),
    nsfw: z.boolean().optional(),
    spoiler: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("rss"), feedTitle: Text(500).optional() }),
]);

const ItemBase = z.object({
  id: Text(1024).min(1),
  kind: SourceKindSchema,
  publishedAt: z.iso.datetime({ offset: true }),
  url: HttpUrl,
  author: AuthorSchema,
  title: Text(1000).optional(),
  text: Text(20_000).optional(),
  media: z.array(MediaSchema).max(20),
  repostedBy: AuthorSchema.optional(),
});

export const QuoteSchema = ItemBase;
export const FeedItemSchema = ItemBase.extend({
  sourceId: Text(64),
  quote: QuoteSchema.optional(),
  kindData: KindDataSchema.optional(),
});

export const AddSourceSchema = z.object({ kind: SourceKindSchema, input: z.string().trim().min(1).max(2048) });
/** `{ itemId }` per the contract; `{ itemIds }` (<= 100) also accepted for batching. */
export const ReadSchema = z.union([
  z.object({ itemId: Text(1024).min(1) }).strict(),
  z.object({ itemIds: z.array(Text(1024).min(1)).min(1).max(100) }).strict(),
]);
/** Only the id of a client-sent item is trusted; the server snapshot is saved. */
export const SaveSchema = z.object({ item: z.object({ id: Text(1024).min(1) }).loose() });
export const SettingsPatchSchema = z.object({ scrollback: z.number().int().min(0).max(100).optional() }).strict();
export const FeedQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20) });

export type { FeedItem, SourceKind };
