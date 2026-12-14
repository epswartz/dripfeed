import type { AnchorHTMLAttributes, ReactNode } from "react";
import { safeHttpUrl } from "../lib/url";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "rel" | "target"> & {
  href: string | undefined;
  children: ReactNode;
};

/**
 * The ONLY way feed content becomes a link. Rejects non-http(s) URLs (renders
 * plain text instead) and always opens in a new tab without referrer/opener.
 */
export function ExternalLink({ href, children, ...rest }: Props) {
  const safe = safeHttpUrl(href);
  if (!safe) return <span className={rest.className}>{children}</span>;
  return (
    <a {...rest} href={safe} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer">
      {children}
    </a>
  );
}
