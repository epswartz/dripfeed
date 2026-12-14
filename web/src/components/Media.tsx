import { useState, type ReactNode } from "react";
import type { Media } from "@shared/types";
import { displayHost, safeHttpUrl } from "../lib/url";
import { ExternalLink } from "./ExternalLink";

type ImageMedia = Extract<Media, { type: "image" }>;
type LinkMedia = Extract<Media, { type: "link" }>;

/** Lazy-loaded image. Missing alt is surfaced honestly rather than invented. */
export function MediaImage({ media, sizes = "(max-width: 640px) 100vw, 600px" }: { media: ImageMedia; sizes?: string }) {
  const [failed, setFailed] = useState(false);
  const src = safeHttpUrl(media.thumbUrl ?? media.url);
  const full = safeHttpUrl(media.url);
  if (!src) return null;
  const ratio = media.width && media.height ? `${media.width} / ${media.height}` : undefined;
  return (
    <figure className="media-image">
      <ExternalLink href={full} className="media-image-link" aria-label={media.alt ? `Open full image: ${media.alt}` : "Open full image (no description provided)"}>
        {failed ? (
          <span className="media-broken" style={{ aspectRatio: ratio }}>
            Image unavailable
          </span>
        ) : (
          <img
            src={src}
            alt={media.alt ?? ""}
            width={media.width}
            height={media.height}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            sizes={sizes}
            style={{ aspectRatio: ratio }}
            onError={() => setFailed(true)}
          />
        )}
      </ExternalLink>
      {media.alt ? (
        <details className="alt-text">
          <summary>ALT</summary>
          <p dir="auto">{media.alt}</p>
        </details>
      ) : null}
    </figure>
  );
}

export function ImageGrid({ images }: { images: ImageMedia[] }) {
  if (images.length === 0) return null;
  return (
    <div className={`image-grid image-grid-${Math.min(images.length, 4)}`}>
      {images.slice(0, 4).map((m, i) => (
        <MediaImage key={i} media={m} sizes={images.length > 1 ? "(max-width: 640px) 50vw, 300px" : undefined} />
      ))}
    </div>
  );
}

export function LinkCard({ media }: { media: LinkMedia }) {
  const thumb = safeHttpUrl(media.thumbUrl);
  const [thumbFailed, setThumbFailed] = useState(false);
  return (
    <ExternalLink href={media.url} className="link-card">
      {thumb && !thumbFailed ? (
        <img className="link-card-thumb" src={thumb} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setThumbFailed(true)} />
      ) : null}
      <span className="link-card-body">
        <span className="link-card-host">{displayHost(media.url)}</span>
        {media.title ? (
          <span className="link-card-title" dir="auto">
            {media.title}
          </span>
        ) : null}
        {media.description ? (
          <span className="link-card-desc" dir="auto">
            {media.description}
          </span>
        ) : null}
      </span>
    </ExternalLink>
  );
}

/** Renders a media list: images as a grid, link cards below. Videos are handled per-kind. */
export function MediaList({ media }: { media: Media[] }) {
  const images = media.filter((m): m is ImageMedia => m.type === "image");
  const links = media.filter((m): m is LinkMedia => m.type === "link");
  return (
    <>
      <ImageGrid images={images} />
      {links.map((l, i) => (
        <LinkCard key={i} media={l} />
      ))}
    </>
  );
}

/**
 * Blurs its children until the reader explicitly chooses to see them.
 * Content stays out of the accessibility tree while hidden.
 */
export function SensitiveGate({ reason, children }: { reason: "nsfw" | "spoiler" | "nsfw-spoiler"; children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  if (revealed) return <>{children}</>;
  const label = reason === "spoiler" ? "Spoiler" : reason === "nsfw" ? "NSFW" : "NSFW · Spoiler";
  return (
    <div className="sensitive">
      <div className="sensitive-content" aria-hidden="true" inert>
        {children}
      </div>
      <button type="button" className="sensitive-reveal" onClick={() => setRevealed(true)}>
        <span className="sensitive-label">{label}</span>
        <span>Tap to show</span>
      </button>
    </div>
  );
}
