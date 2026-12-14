/**
 * URL safety helpers. Feed content is untrusted: only http(s) URLs may ever
 * become an href/src. Everything else (javascript:, data:, vbscript:, relative
 * paths, protocol-relative //host) is rejected.
 */
export function safeHttpUrl(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  // Require an explicit scheme so relative / protocol-relative URLs can't sneak through.
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    if (!u.hostname) return undefined;
    // No credentials in links (phishing vector: https://good.com@evil.com).
    if (u.username || u.password) return undefined;
    return u.href;
  } catch {
    return undefined;
  }
}

/** Display host for a link card, without "www.". */
export function displayHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
