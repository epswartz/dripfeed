// Dev convenience: create server/.env from .env.example with a fresh random
// BETTER_AUTH_SECRET if it doesn't exist yet. Never used in production.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

if (!existsSync(".env")) {
  const example = readFileSync(".env.example", "utf8");
  const secret = randomBytes(32).toString("base64");
  writeFileSync(".env", example.replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET=${secret}`), { mode: 0o600 });
  console.log("created server/.env with a random dev secret");
}
