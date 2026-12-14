import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FeedItem, SavedItem } from "@shared/types";
import type { ApiClient, Me } from "../api";

interface AppContextValue {
  api: ApiClient;
  me: Me | null;
  /** undefined while the initial /api/me is in flight */
  meLoaded: boolean;
  setMe: (me: Me | null) => void;
  saves: SavedItem[];
  savesLoaded: boolean;
  isSaved: (itemId: string) => boolean;
  toggleSave: (item: FeedItem) => Promise<void>;
  reloadSaves: () => Promise<void>;
  /** Polite live-region announcement for screen readers. */
  announce: (msg: string) => void;
  announcement: string;
}

const Ctx = createContext<AppContextValue | null>(null);

export function AppProvider({ api, children }: { api: ApiClient; children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [meLoaded, setMeLoaded] = useState(false);
  const [saves, setSaves] = useState<SavedItem[]>([]);
  const [savesLoaded, setSavesLoaded] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const pending = useRef(new Set<string>());

  useEffect(() => {
    let cancelled = false;
    api
      .getMe()
      .then((m) => !cancelled && setMe(m))
      .catch(() => !cancelled && setMe(null))
      .finally(() => !cancelled && setMeLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [api]);

  const reloadSaves = useCallback(async () => {
    try {
      setSaves(await api.listSaves());
    } finally {
      setSavesLoaded(true);
    }
  }, [api]);

  useEffect(() => {
    if (me) void reloadSaves().catch(() => undefined);
    else {
      setSaves([]);
      setSavesLoaded(false);
    }
  }, [me, reloadSaves]);

  const announce = useCallback((msg: string) => {
    // Clear then set so repeated identical messages are re-announced.
    setAnnouncement("");
    requestAnimationFrame(() => setAnnouncement(msg));
  }, []);

  const savedIds = useMemo(() => new Set(saves.map((s) => s.item.id)), [saves]);

  const toggleSave = useCallback(
    async (item: FeedItem) => {
      if (pending.current.has(item.id)) return;
      pending.current.add(item.id);
      const wasSaved = savedIds.has(item.id);
      // Optimistic update, rolled back on failure.
      setSaves((cur) =>
        wasSaved
          ? cur.filter((s) => s.item.id !== item.id)
          : [{ item, savedAt: new Date().toISOString() }, ...cur],
      );
      try {
        if (wasSaved) {
          await api.unsave(item.id);
          announce("Removed from saved");
        } else {
          const saved = await api.save(item);
          setSaves((cur) => cur.map((s) => (s.item.id === item.id ? saved : s)));
          announce("Saved");
        }
      } catch {
        setSaves((cur) =>
          wasSaved
            ? [{ item, savedAt: new Date().toISOString() }, ...cur.filter((s) => s.item.id !== item.id)]
            : cur.filter((s) => s.item.id !== item.id),
        );
        announce(wasSaved ? "Couldn't unsave. Try again." : "Couldn't save. Try again.");
      } finally {
        pending.current.delete(item.id);
      }
    },
    [api, savedIds, announce],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      api,
      me,
      meLoaded,
      setMe,
      saves,
      savesLoaded,
      isSaved: (id) => savedIds.has(id),
      toggleSave,
      reloadSaves,
      announce,
      announcement,
    }),
    [api, me, meLoaded, saves, savesLoaded, savedIds, toggleSave, reloadSaves, announce, announcement],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
