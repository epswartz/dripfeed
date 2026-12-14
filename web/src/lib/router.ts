import { useEffect, useState } from "react";

export type Route = "feed" | "sources" | "saved" | "settings" | "signin" | "signup";
const ROUTES: readonly Route[] = ["feed", "sources", "saved", "settings", "signin", "signup"];

export function parseHash(hash: string): Route {
  const r = hash.replace(/^#\/?/, "").split(/[?/]/)[0] ?? "";
  return (ROUTES as readonly string[]).includes(r) ? (r as Route) : "feed";
}

export function href(route: Route): string {
  return `#/${route}`;
}

export function navigate(route: Route) {
  window.location.hash = `/${route}`;
}

/** Tiny hash router: four screens don't justify a routing dependency. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function usePrefersReducedMotion(): boolean {
  const q = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => window.matchMedia?.(q).matches ?? false);
  useEffect(() => {
    const mql = window.matchMedia?.(q);
    if (!mql) return;
    const on = () => setReduced(mql.matches);
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, []);
  return reduced;
}
