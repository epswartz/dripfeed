import { useEffect, useRef, type ReactNode } from "react";

/**
 * Each screen's <h1>. On mount it takes focus (without scrolling) so keyboard
 * and screen-reader users land at the top of the new screen after navigation.
 */
export function ScreenHeading({ id, children, hidden = false }: { id: string; children: ReactNode; hidden?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Don't steal focus on the very first page load — only on in-app navigation.
    if (document.body.dataset.navigated === "1") ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1 id={id} ref={ref} tabIndex={-1} className={hidden ? "visually-hidden" : "screen-title"}>
      {children}
    </h1>
  );
}
