import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FeedItemSchema } from "../src/validation.ts";
import type { FetchOptions, FetchResult, SafeFetch } from "../src/net/fetch.ts";
import { UpstreamError } from "../src/net/fetch.ts";

export const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
export const fixtureJson = (name: string): unknown => JSON.parse(fixture(name));

/** Every normalized item must satisfy the contract schema (http(s)-only URLs etc). */
export function assertValidItems(items: unknown[]) {
  for (const it of items) {
    const r = FeedItemSchema.safeParse(it);
    if (!r.success) throw new Error(`invalid item ${JSON.stringify(it).slice(0, 200)}: ${r.error.message}`);
  }
}

/** Deeply collect every string in a value (to assert no HTML/javascript: leaks anywhere). */
export function allStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => allStrings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => allStrings(x, out));
  return out;
}

type Route = { body: string; contentType: string; url?: string } | { status: number };

/** A fake SafeFetch keyed by URL (prefix match) for adapter tests. */
export function fakeFetch(routes: Record<string, Route>): SafeFetch & { calls: string[] } {
  const calls: string[] = [];
  const fn = async (url: string, _opts?: FetchOptions): Promise<FetchResult> => {
    calls.push(url);
    const key = Object.keys(routes).find((k) => url === k || url.startsWith(k));
    const r = key ? routes[key]! : { status: 404 };
    if ("status" in r) throw new UpstreamError("bad_status", `HTTP ${r.status}`, r.status);
    return { url: r.url ?? url, status: 200, contentType: r.contentType, headers: new Headers(), body: r.body };
  };
  return Object.assign(fn, { calls });
}
