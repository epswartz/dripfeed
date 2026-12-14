import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Config } from "./config.ts";
import type { DB } from "./db/client.ts";
import * as schema from "./db/schema.ts";

/**
 * Authentication is entirely Better Auth: password hashing (scrypt), session
 * tokens, signed httpOnly cookies, origin/fetch-metadata CSRF checks on its
 * endpoints, and rate limiting. We only configure it.
 */
export function createAuth(db: DB, cfg: Config) {
  const prod = cfg.NODE_ENV === "production";
  return betterAuth({
    appName: "dripfeed",
    baseURL: cfg.BASE_URL,
    basePath: "/api/auth",
    secret: cfg.BETTER_AUTH_SECRET,
    trustedOrigins: [new URL(cfg.BASE_URL).origin, ...cfg.TRUSTED_ORIGINS],
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification, rateLimit: schema.rateLimit },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 256,
      autoSignIn: true,
      // TODO(deploy): wire an email provider, then requireEmailVerification + sendResetPassword.
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // slide daily
      freshAge: 60 * 10,
    },
    user: { deleteUser: { enabled: true } },
    rateLimit: {
      enabled: cfg.NODE_ENV !== "test" || process.env.DRIPFEED_TEST_RATE_LIMIT === "1",
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60 * 60, max: 5 },
        "/change-password": { window: 60, max: 5 },
        "/delete-user": { window: 60, max: 3 },
      },
    },
    advanced: {
      useSecureCookies: prod,
      ipAddress: { ipAddressHeaders: [cfg.CLIENT_IP_HEADER] },
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: prod, path: "/" },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
