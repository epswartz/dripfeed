import { Agent, fetch as undiciFetch } from "undici";
import { checkLiteralHost, guardedLookup, isPublicAddress, systemResolver, type AddressPolicy, type Resolver } from "./ssrf.ts";

export type UpstreamErrorCode =
  | "blocked"
  | "bad_url"
  | "timeout"
  | "too_large"
  | "bad_status"
  | "bad_content_type"
  | "too_many_redirects"
  | "network";

export class UpstreamError extends Error {
  constructor(
    readonly code: UpstreamErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface FetchOptions {
  method?: "GET" | "HEAD";
  /** Hard cap on decoded body bytes. */
  maxBytes?: number;
  /** Total deadline including redirects and body. */
  timeoutMs?: number;
  maxRedirects?: number;
  /** Lowercase content-type prefixes accepted (e.g. "application/json"). Empty = any. */
  accept?: string[];
  headers?: Record<string, string>;
  /** Return 3xx responses instead of following them. */
  noFollow?: boolean;
  /** Return non-2xx responses instead of throwing. */
  allowErrorStatus?: boolean;
}

export interface FetchResult {
  url: string; // final URL after redirects
  status: number;
  contentType: string;
  headers: Headers;
  body: string;
}

export type SafeFetch = (url: string, opts?: FetchOptions) => Promise<FetchResult>;

export interface SafeFetchConfig {
  userAgent: string;
  resolver?: Resolver;
  /** Override for tests only. Production uses isPublicAddress. */
  addressPolicy?: AddressPolicy;
  allowedPorts?: number[];
  /** Per-host politeness. */
  limiter?: HostLimiter;
}

const DEFAULTS = { maxBytes: 5 * 1024 * 1024, timeoutMs: 10_000, maxRedirects: 3 } as const;

/** Validate an outbound URL: http(s) only, no credentials, allowed ports. */
export function validateOutboundUrl(raw: string, allowedPorts: number[]): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new UpstreamError("bad_url", "not a valid URL");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new UpstreamError("bad_url", "only http(s) URLs are allowed");
  if (u.username || u.password) throw new UpstreamError("bad_url", "URLs with credentials are not allowed");
  const port = u.port ? Number(u.port) : u.protocol === "https:" ? 443 : 80;
  if (!allowedPorts.includes(port)) throw new UpstreamError("bad_url", `port ${port} is not allowed`);
  if (!u.hostname) throw new UpstreamError("bad_url", "missing host");
  return u;
}

/**
 * The ONLY way the server talks to the outside world. Every upstream request
 * (Bluesky, YouTube, Reddit, custom RSS) goes through here, so every request
 * gets: http(s)-only, DNS-pinned public-address check (incl. on every redirect
 * hop, since each hop opens a new connection through the guarded lookup),
 * redirect cap, total timeout, decoded-size cap, content-type allowlist.
 */
export function createSafeFetch(cfg: SafeFetchConfig): SafeFetch {
  const policy = cfg.addressPolicy ?? isPublicAddress;
  const allowedPorts = cfg.allowedPorts ?? [80, 443, 8080, 8443];
  const agent = new Agent({
    connect: { lookup: guardedLookup(cfg.resolver ?? systemResolver, policy), timeout: 5_000 },
    headersTimeout: 8_000,
    bodyTimeout: 8_000,
    connections: 16,
  });

  return async function safeFetch(rawUrl, opts = {}) {
    const maxBytes = opts.maxBytes ?? DEFAULTS.maxBytes;
    const maxRedirects = opts.maxRedirects ?? DEFAULTS.maxRedirects;
    const signal = AbortSignal.timeout(opts.timeoutMs ?? DEFAULTS.timeoutMs);
    let url = validateOutboundUrl(rawUrl, allowedPorts);

    for (let hop = 0; ; hop++) {
      checkLiteralHost(url.hostname, policy);
      const run = async () => {
        try {
          return await undiciFetch(url, {
            method: opts.method ?? "GET",
            redirect: "manual",
            dispatcher: agent,
            signal,
            headers: { "user-agent": cfg.userAgent, accept: "*/*", ...opts.headers },
          });
        } catch (e) {
          throw toUpstreamError(e, signal);
        }
      };
      const res = cfg.limiter ? await cfg.limiter.run(url.hostname, run) : await run();

      if (res.status >= 300 && res.status < 400 && !opts.noFollow) {
        const loc = res.headers.get("location");
        await res.body?.cancel();
        if (!loc) throw new UpstreamError("bad_status", `redirect without location`, res.status);
        if (hop >= maxRedirects) throw new UpstreamError("too_many_redirects", "too many redirects");
        url = validateOutboundUrl(new URL(loc, url).toString(), allowedPorts);
        continue;
      }
      if ((res.status < 200 || res.status >= 300) && !opts.allowErrorStatus && !(opts.noFollow && res.status >= 300 && res.status < 400)) {
        await res.body?.cancel();
        throw new UpstreamError("bad_status", `upstream returned HTTP ${res.status}`, res.status);
      }
      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (opts.accept?.length && res.status >= 200 && res.status < 300 && opts.method !== "HEAD") {
        if (!opts.accept.some((a) => contentType.startsWith(a))) {
          await res.body?.cancel();
          throw new UpstreamError("bad_content_type", `unexpected content-type "${contentType || "none"}"`);
        }
      }
      const declared = Number(res.headers.get("content-length") ?? "NaN");
      if (Number.isFinite(declared) && declared > maxBytes) {
        await res.body?.cancel();
        throw new UpstreamError("too_large", "response too large");
      }
      const body = opts.method === "HEAD" ? "" : await readCapped(res.body, maxBytes, contentType, signal);
      return { url: url.toString(), status: res.status, contentType, headers: res.headers as unknown as Headers, body };
    }
  };
}

async function readCapped(
  stream: ReadableStream<Uint8Array> | null,
  maxBytes: number,
  contentType: string,
  signal: AbortSignal,
): Promise<string> {
  if (!stream) return "";
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new UpstreamError("too_large", "response too large");
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof UpstreamError) throw e;
    throw toUpstreamError(e, signal);
  }
  const buf = Buffer.concat(chunks);
  const charset = /charset=([^;]+)/.exec(contentType)?.[1]?.trim().replace(/"/g, "");
  try {
    return new TextDecoder(charset || "utf-8").decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

function toUpstreamError(e: unknown, signal: AbortSignal): UpstreamError {
  if (e instanceof UpstreamError) return e;
  if (signal.aborted) return new UpstreamError("timeout", "upstream timed out");
  // undici wraps connect errors: walk the cause chain for our BlockedAddressError.
  let cur: unknown = e;
  for (let i = 0; i < 5 && cur; i++) {
    if (cur instanceof Error && (cur as { code?: string }).code === "blocked") return new UpstreamError("blocked", cur.message);
    cur = (cur as { cause?: unknown }).cause;
  }
  return new UpstreamError("network", "could not reach upstream");
}

/**
 * Per-host politeness: at most `concurrency` in-flight requests per host and
 * at least `minIntervalMs` between request starts. In-memory (single process).
 */
export class HostLimiter {
  private state = new Map<string, { active: number; last: number; queue: (() => void)[] }>();
  constructor(
    private readonly intervals: Record<string, number> = {},
    private readonly defaultIntervalMs = 100,
    private readonly concurrency = 2,
  ) {}

  private intervalFor(host: string): number {
    for (const [suffix, ms] of Object.entries(this.intervals)) {
      if (host === suffix || host.endsWith(`.${suffix}`)) return ms;
    }
    return this.defaultIntervalMs;
  }

  async run<T>(host: string, fn: () => Promise<T>): Promise<T> {
    let s = this.state.get(host);
    if (!s) this.state.set(host, (s = { active: 0, last: 0, queue: [] }));
    const st = s;
    while (st.active >= this.concurrency) await new Promise<void>((r) => st.queue.push(r));
    st.active++;
    try {
      const wait = st.last + this.intervalFor(host) - Date.now();
      st.last = Math.max(Date.now(), st.last + this.intervalFor(host));
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      return await fn();
    } finally {
      st.active--;
      st.queue.shift()?.();
      if (st.active === 0 && st.queue.length === 0) {
        // keep `last` for spacing; tiny map, fine to retain
      }
    }
  }
}
