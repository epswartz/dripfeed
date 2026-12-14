import { useState } from "react";
import { safeHttpUrl } from "../lib/url";

/** Decorative avatar: the author's name is always shown next to it, so alt="". */
export function Avatar({ name, url, size = 40 }: { name: string; url?: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const src = safeHttpUrl(url);
  const style = { width: size, height: size };
  if (src && !failed) {
    return (
      <img
        className="avatar"
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={style}
      />
    );
  }
  const initial = name.replace(/^(u\/|r\/|@)/, "").match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "?";
  return (
    <span className="avatar avatar-fallback" aria-hidden="true" style={{ ...style, ["--hue" as string]: hue(name) }}>
      {initial}
    </span>
  );
}

function hue(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + (c.codePointAt(0) ?? 0)) % 360;
  return h;
}
