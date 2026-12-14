import { z } from "zod";

/**
 * All runtime configuration comes from the environment and is validated once
 * at startup. Secrets (BETTER_AUTH_SECRET) are never committed; see .env.example.
 */
const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const csv = z
  .string()
  .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  /** Public origin the browser uses, e.g. https://dripfeed.example. */
  BASE_URL: z.url().default("http://localhost:8787"),
  /** Extra origins allowed to make state-changing requests (e.g. the Vite dev server). */
  TRUSTED_ORIGINS: csv.default([]),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be >= 32 chars (openssl rand -base64 32)"),
  DATABASE_PATH: z.string().default("./data/dripfeed.db"),
  /** Optional: directory with the built web/ app to serve same-origin. */
  WEB_DIST: z.string().optional(),
  /** Header the reverse proxy sets with the real client IP (e.g. fly-client-ip, cf-connecting-ip). */
  CLIENT_IP_HEADER: z.string().default("x-forwarded-for"),
  /** Reddit's unauthenticated endpoints may be closed; keep off unless verified working. */
  REDDIT_ENABLED: bool.default(false),
  /** Contact info sent in the upstream User-Agent (Reddit requires it). */
  UPSTREAM_CONTACT: z.string().default("https://github.com/epswartz/dripfeed"),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid configuration:\n${msg}`);
  }
  const cfg = parsed.data;
  if (cfg.NODE_ENV === "production" && !cfg.BASE_URL.startsWith("https://")) {
    throw new Error("BASE_URL must be https in production");
  }
  return cfg;
}
