import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { openDb } from "./db/client.ts";

const cfg = loadConfig();
const db = openDb(cfg.DATABASE_PATH);
const { app } = createApp({ cfg, db });

serve({ fetch: app.fetch, port: cfg.PORT, hostname: cfg.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1" }, (info) => {
  console.log(`dripfeed server on http://${info.address}:${info.port} (${cfg.NODE_ENV})`);
});
