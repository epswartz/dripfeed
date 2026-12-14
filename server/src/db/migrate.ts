import { loadConfig } from "../config.ts";
import { openDb } from "./client.ts";

const cfg = loadConfig();
openDb(cfg.DATABASE_PATH);
console.log(`migrated ${cfg.DATABASE_PATH}`);
