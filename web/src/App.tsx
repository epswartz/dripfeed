import { useEffect } from "react";
import { href, navigate, useRoute, type Route } from "./lib/router";
import { AuthScreen } from "./screens/AuthScreen";
import { FeedScreen } from "./screens/FeedScreen";
import { SavedScreen } from "./screens/SavedScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { SourcesScreen } from "./screens/SourcesScreen";
import { useApp } from "./state/AppContext";

const NAV: { route: Route; label: string }[] = [
  { route: "feed", label: "Feed" },
  { route: "sources", label: "Sources" },
  { route: "saved", label: "Saved" },
  { route: "settings", label: "Settings" },
];

export function App() {
  const route = useRoute();
  const { me, meLoaded, announcement } = useApp();
  const isAuthRoute = route === "signin" || route === "signup";

  // Mark subsequent screens as in-app navigations (for focus management).
  useEffect(() => {
    const on = () => (document.body.dataset.navigated = "1");
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    if (!meLoaded) return;
    if (!me && !isAuthRoute) navigate("signin");
    if (me && isAuthRoute) navigate("feed");
  }, [me, meLoaded, isAuthRoute]);

  useEffect(() => {
    const label = NAV.find((n) => n.route === route)?.label ?? (route === "signup" ? "Create profile" : "Sign in");
    document.title = `${label} · dripfeed`;
  }, [route]);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {me && !isAuthRoute ? (
        <header className="app-header">
          <div className="app-header-inner">
            <a className="wordmark" href={href("feed")} aria-label="dripfeed, go to feed">
              dripfeed
            </a>
            <nav aria-label="Main">
              <ul>
                {NAV.map((n) => (
                  <li key={n.route}>
                    <a href={href(n.route)} aria-current={route === n.route ? "page" : undefined}>
                      {n.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </header>
      ) : null}
      <main id="main" tabIndex={-1}>
        {!meLoaded ? (
          <p className="muted center" aria-busy="true">
            Loading…
          </p>
        ) : !me || isAuthRoute ? (
          isAuthRoute ? <AuthScreen key={route} mode={route} /> : null
        ) : route === "sources" ? (
          <SourcesScreen />
        ) : route === "saved" ? (
          <SavedScreen />
        ) : route === "settings" ? (
          <SettingsScreen />
        ) : (
          <FeedScreen />
        )}
      </main>
      <div className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </div>
    </>
  );
}
