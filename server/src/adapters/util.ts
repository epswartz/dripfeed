import { convert } from "html-to-text";
import { Parser } from "htmlparser2";
import { Marked } from "marked";

/** Returns an absolute http(s) URL string, or undefined. Never javascript:, data:, etc. */
export function httpUrl(raw: unknown, base?: string): string | undefined {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 4096) return undefined;
  try {
    const u = base ? new URL(raw.trim(), base) : new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
    if (u.username || u.password) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

/** HTML -> plain text via html-to-text (htmlparser2-based). Links keep their text only. */
export function htmlToText(html: string | undefined, maxLen = 4000, opts: { keepHrefs?: boolean } = {}): string | undefined {
  if (!html) return undefined;
  const text = convert(html, {
    wordwrap: false,
    preserveNewlines: false,
    selectors: [
      { selector: "a", options: opts.keepHrefs ? { hideLinkHrefIfSameAsText: true, linkBrackets: ["(", ")"] } : { ignoreHref: true } },
      { selector: "img", format: "skip" },
      { selector: "script", format: "skip" },
      { selector: "style", format: "skip" },
      { selector: "iframe", format: "skip" },
      { selector: "h1", options: { uppercase: false } },
      { selector: "h2", options: { uppercase: false } },
      { selector: "h3", options: { uppercase: false } },
      { selector: "h4", options: { uppercase: false } },
      { selector: "h5", options: { uppercase: false } },
      { selector: "h6", options: { uppercase: false } },
      { selector: "table", format: "dataTable", options: { uppercaseHeaderCells: false } },
    ],
  });
  return clean(text, maxLen);
}

/** Plain text that might contain stray markup (e.g. titles): strip tags only if it looks like HTML. */
export function plainTitle(s: string | undefined, maxLen = 500): string | undefined {
  if (!s) return undefined;
  return /<[a-z!/]/i.test(s) ? htmlToText(s, maxLen) : clean(s, maxLen);
}

/** Normalize whitespace / control chars and cap length. */
export function clean(s: string | undefined, maxLen: number): string | undefined {
  if (s === undefined) return undefined;
  // Drop C0/C1 controls except \n and \t, and bidi overrides used for spoofing.
  let out = s
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F‪-‮⁦-⁩]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (out.length > maxLen) out = `${out.slice(0, maxLen - 1).trimEnd()}…`;
  return out || undefined;
}

/** First plausible <img src> in an HTML fragment, resolved against base. Skips tracking pixels. */
export function firstImage(html: string | undefined, base?: string): { url: string; alt?: string } | undefined {
  if (!html) return undefined;
  let found: { url: string; alt?: string } | undefined;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (found || name !== "img") return;
      if (attrs.width === "1" || attrs.height === "1") return;
      const url = httpUrl(attrs.src, base);
      if (url) found = { url, ...(attrs.alt ? { alt: clean(attrs.alt, 1000) } : {}) };
    },
  });
  parser.write(html);
  parser.end();
  return found;
}

/** Parse a date; clamp to <= now so future-dated posts can't jump the watermark. */
export function toPublished(raw: unknown, now: number, fallback?: unknown): number {
  for (const v of [raw, fallback]) {
    if (typeof v === "string" || typeof v === "number") {
      const t = typeof v === "number" ? v : Date.parse(v);
      if (Number.isFinite(t) && t > 0) return Math.min(t, now);
    }
  }
  return now;
}

/* Tiny helpers for walking untrusted JSON without `any`. */
export type Obj = Record<string, unknown>;
export const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
export const obj = (x: unknown): Obj => (isObj(x) ? x : {});
export const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
export const str = (x: unknown): string | undefined => (typeof x === "string" ? x : undefined);
export const num = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) ? x : undefined);

export function compact<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}

/** Thrown for user-facing resolve failures (-> HTTP 400). */
export class ResolveError extends Error {}

/** Upgrade http:// media URLs to https:// (http images are blocked as mixed content anyway). */
export function httpsMedia(u: string | undefined): string | undefined {
  return u?.startsWith("http://") ? `https://${u.slice(7)}` : u;
}

// Raw HTML inside Markdown is escaped, not passed through: it then becomes inert text.
const md = new Marked({ gfm: true, breaks: false, async: false });
const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
md.use({
  renderer: {
    html: ({ text }) => escapeHtml(text),
    // Keep only http(s) link targets; anything else is reduced to its text.
    link({ href, tokens }) {
      const inner = this.parser.parseInline(tokens);
      const url = httpUrl(href);
      return url ? `<a href="${escapeHtml(url)}">${inner}</a>` : inner;
    },
    image: ({ text }) => escapeHtml(text),
  },
});

/**
 * Markdown (Reddit selftext) -> plain text: render with `marked`, then strip with
 * html-to-text like any other HTML. Emphasis markers disappear; links become
 * "text (url)"; paragraphs keep blank lines.
 */
export function markdownToText(src: string | undefined, maxLen = 10_000): string | undefined {
  if (!src) return undefined;
  return htmlToText(md.parse(src) as string, maxLen, { keepHrefs: true });
}
