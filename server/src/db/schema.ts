import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";

/* ---------------- Better Auth tables (shape required by better-auth 1.7) ---------------- */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/** Better Auth rate-limit storage (rateLimit.storage = "database"). */
export const rateLimit = sqliteTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: integer("last_request").notNull(),
});

/* ---------------- dripfeed tables ---------------- */

/**
 * Upstream sources are GLOBAL and deduplicated by (kind, identifier), so N users
 * following r/foo share one cache entry and one upstream fetch.
 */
export const source = sqliteTable(
  "source",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["bluesky", "youtube", "reddit", "rss"] }).notNull(),
    identifier: text("identifier").notNull(),
    displayName: text("display_name").notNull(),
    avatarUrl: text("avatar_url"),
    homeUrl: text("home_url").notNull(),
    /** Last successful fetch (ms epoch). */
    fetchedAt: integer("fetched_at"),
    /** Last attempt, success or failure (ms epoch) — drives failure backoff. */
    attemptedAt: integer("attempted_at"),
    lastError: text("last_error"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("source_kind_identifier_uq").on(t.kind, t.identifier)],
);

/** Cached, normalized items per source. `data` is a JSON FeedItem (plain text only). */
export const item = sqliteTable(
  "item",
  {
    sourceId: text("source_id").notNull().references(() => source.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    /**
     * Feed order key (ms epoch), fixed at first sight. Normally the item's
     * publishedAt; but an item that shows up LATE (dated before something we
     * already had from this source — slow RSS, indexing lag) is keyed at its
     * first-seen time instead, so it lands after every existing watermark and
     * can never be silently skipped.
     */
    sortAt: integer("sort_at").notNull(),
    data: text("data").notNull(),
    firstSeenAt: integer("first_seen_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.sourceId, t.id] }), index("item_source_sort_idx").on(t.sourceId, t.sortAt)],
);

/** A user's follow of a source, carrying that source's read watermark. */
export const subscription = sqliteTable(
  "subscription",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    sourceId: text("source_id").notNull().references(() => source.id, { onDelete: "cascade" }),
    addedAt: integer("added_at").notNull(),
    /** Watermark: every item of this source with (sortAt, id) <= (readAt, readId) is read. */
    readAt: integer("read_at").notNull(),
    readId: text("read_id").notNull().default(""),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sourceId] }), index("subscription_source_idx").on(t.sourceId)],
);

export const save = sqliteTable(
  "save",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    savedAt: integer("saved_at").notNull(),
    data: text("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] }), index("save_user_saved_idx").on(t.userId, t.savedAt)],
);

export const settings = sqliteTable("settings", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  scrollback: integer("scrollback").notNull().default(5),
});
