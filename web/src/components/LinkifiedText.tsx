import { useId, useMemo, useState } from "react";
import { linkify } from "../lib/linkify";
import { ExternalLink } from "./ExternalLink";

interface Props {
  text: string;
  className?: string;
  /** Collapse text longer than this many characters behind "Show more". */
  collapseAt?: number;
}

/** Renders untrusted plain text as React text nodes; only http(s) URLs become links. */
export function LinkifiedText({ text, className, collapseAt = 600 }: Props) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const long = text.length > collapseAt;
  const shown = long && !expanded ? truncate(text, collapseAt) : text;
  const segments = useMemo(() => linkify(shown), [shown]);
  return (
    <>
      <p id={id} className={["post-text", className].filter(Boolean).join(" ")} dir="auto">
        {segments.map((seg, i) =>
          seg.type === "link" ? (
            <ExternalLink key={i} href={seg.href} className="inline-link">
              {seg.value}
            </ExternalLink>
          ) : (
            <span key={i}>{seg.value}</span>
          ),
        )}
        {long && !expanded && "…"}
      </p>
      {long && (
        <button type="button" className="text-button" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded((e) => !e)}>
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}

/** Cut at a word boundary, never inside a surrogate pair. */
function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const cut = chars.slice(0, max).join("");
  const sp = cut.search(/\s+\S*$/);
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).trimEnd();
}
