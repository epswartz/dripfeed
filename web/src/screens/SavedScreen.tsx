import { Post } from "../components/Post";
import { href } from "../lib/router";
import { useApp } from "../state/AppContext";
import { ScreenHeading } from "./ScreenHeading";

export function SavedScreen() {
  const { saves, savesLoaded } = useApp();
  return (
    <section className="screen" aria-labelledby="saved-h">
      <ScreenHeading id="saved-h">Saved</ScreenHeading>
      {!savesLoaded ? (
        <p className="muted">Loading…</p>
      ) : saves.length === 0 ? (
        <div className="empty-state">
          <h2>No saved posts</h2>
          <p>Tap Save on any post to keep it here. Saved posts stay even if you unfollow the source.</p>
          <a className="button" href={href("feed")}>
            Back to feed
          </a>
        </div>
      ) : (
        <div className="feed-list">
          {saves.map((s) => (
            <div key={s.item.id} className="saved-entry">
              <p className="saved-at muted">Saved {new Date(s.savedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</p>
              <Post item={s.item} state="saved" />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
