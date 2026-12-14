import { safeHttpUrl } from "./url";

export type TextSegment =
  | { type: "text"; value: string }
  | { type: "link"; value: string; href: string };

/**
 * Candidate: explicit http(s) scheme followed by non-space characters.
 * We deliberately do NOT linkify bare domains ("example.com") or other
 * schemes — only explicit http(s) URLs cross the boundary.
 */
const URL_CANDIDATE = /\bhttps?:\/\/[^\s<>"'`  -​　]+/gi;

const TRAILING_PUNCT = /[.,;:!?'"’”…*]+$/;

/** Strip trailing punctuation and unbalanced closing brackets from a URL candidate. */
export function trimUrlCandidate(candidate: string): string {
  let url = candidate;
  for (;;) {
    const before = url;
    url = url.replace(TRAILING_PUNCT, "");
    for (const [open, close] of [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
    ] as const) {
      if (url.endsWith(close)) {
        const opens = url.split(open).length - 1;
        const closes = url.split(close).length - 1;
        if (closes > opens) url = url.slice(0, -1);
      }
    }
    if (url === before) return url;
  }
}

/**
 * Split plain text into text and link segments. Pure, never produces HTML.
 * Rendering code turns segments into React text nodes and <a> elements.
 */
export function linkify(text: string): TextSegment[] {
  const out: TextSegment[] = [];
  let last = 0;
  const push = (value: string) => {
    if (!value) return;
    const prev = out[out.length - 1];
    if (prev && prev.type === "text") prev.value += value;
    else out.push({ type: "text", value });
  };
  for (const match of text.matchAll(URL_CANDIDATE)) {
    const start = match.index ?? 0;
    const raw = trimUrlCandidate(match[0]);
    const href = safeHttpUrl(raw);
    // Bare "https://" with nothing after it, or otherwise invalid → leave as text.
    if (!href || raw.length <= "https://".length) continue;
    push(text.slice(last, start));
    out.push({ type: "link", value: raw, href });
    last = start + raw.length;
  }
  push(text.slice(last));
  return out;
}
