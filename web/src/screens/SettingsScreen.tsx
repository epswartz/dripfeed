import { useEffect, useId, useState, type FormEvent } from "react";
import { clampScrollback } from "../lib/feedState";
import { navigate } from "../lib/router";
import { useApp } from "../state/AppContext";
import { ScreenHeading } from "./ScreenHeading";

export function SettingsScreen() {
  const { api, me, setMe, announce } = useApp();
  const current = me?.settings.scrollback ?? 5;
  const [value, setValue] = useState(String(current));
  const [status, setStatus] = useState<{ kind: "ok" | "error"; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const helpId = useId();

  useEffect(() => setValue(String(current)), [current]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 100) {
      setStatus({ kind: "error", msg: "Enter a whole number from 0 to 100." });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const settings = await api.updateSettings({ scrollback: clampScrollback(n) });
      if (me) setMe({ ...me, settings });
      setStatus({ kind: "ok", msg: "Saved." });
    } catch (err) {
      setStatus({ kind: "error", msg: err instanceof Error ? err.message : "Couldn't save settings." });
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    try {
      await api.signOut();
    } finally {
      setMe(null);
      announce("Signed out");
      navigate("signin");
    }
  };

  return (
    <section className="screen" aria-labelledby="settings-h">
      <ScreenHeading id="settings-h">Settings</ScreenHeading>
      <form className="card" onSubmit={save} noValidate>
        <h2 className="section-title">Reading</h2>
        <label htmlFor={id} className="field-label">
          Scrollback
        </label>
        <div className="input-row">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            step={1}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-describedby={helpId}
            className="input-narrow"
          />
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
        <p id={helpId} className="field-help">
          How many already-read posts you can scroll back through. Default 5. Set 0 to never look back.
        </p>
        {status ? (
          <p className={status.kind === "ok" ? "field-ok" : "field-error"} role={status.kind === "ok" ? "status" : "alert"}>
            {status.msg}
          </p>
        ) : null}
      </form>

      <div className="card">
        <h2 className="section-title">Account</h2>
        <p>
          Signed in as <strong>{me?.user.email}</strong>
        </p>
        <p className="field-help">dripfeed accounts are only for dripfeed. We never ask for your Bluesky, YouTube or Reddit login.</p>
        <button type="button" className="button" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </section>
  );
}
