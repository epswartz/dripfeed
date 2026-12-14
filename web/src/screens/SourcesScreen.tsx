import { useEffect, useId, useState, type FormEvent } from "react";
import type { Source, SourceKind, SourcePreview } from "@shared/types";
import { Avatar } from "../components/Avatar";
import { ExternalLink } from "../components/ExternalLink";
import { KIND_INPUT_HINT, KIND_LABEL } from "../lib/sourceMeta";
import { useApp } from "../state/AppContext";
import { ScreenHeading } from "./ScreenHeading";

const KINDS: SourceKind[] = ["bluesky", "youtube", "reddit", "rss"];

export function SourcesScreen() {
  const { api, announce } = useApp();
  const [sources, setSources] = useState<Source[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listSources()
      .then(setSources)
      .catch((e: unknown) => setListError(e instanceof Error ? e.message : "Couldn't load sources."));
  }, [api]);

  const remove = async (s: Source) => {
    if (!window.confirm(`Stop following ${s.displayName}?`)) return;
    try {
      await api.removeSource(s.id);
      setSources((cur) => cur?.filter((x) => x.id !== s.id) ?? cur);
      announce(`Unfollowed ${s.displayName}`);
    } catch (e) {
      announce(e instanceof Error ? e.message : "Couldn't remove that source.");
    }
  };

  return (
    <section className="screen" aria-labelledby="sources-h">
      <ScreenHeading id="sources-h">Sources</ScreenHeading>
      <AddSourceForm
        onAdded={(s) => {
          setSources((cur) => [...(cur ?? []), s]);
          announce(`Now following ${s.displayName}`);
        }}
      />

      <h2 className="section-title">Following{sources ? ` (${sources.length})` : ""}</h2>
      {listError ? (
        <p className="banner banner-error" role="alert">
          {listError}
        </p>
      ) : !sources ? (
        <p className="muted">Loading…</p>
      ) : sources.length === 0 ? (
        <p className="muted">You're not following anything yet.</p>
      ) : (
        <ul className="source-list">
          {sources.map((s) => (
            <li key={s.id} className="source-row">
              <SourceSummary source={s} />
              <button type="button" className="button button-quiet button-danger" onClick={() => void remove(s)} aria-label={`Remove ${s.displayName}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SourceSummary({ source }: { source: SourcePreview }) {
  return (
    <div className="source-summary">
      <Avatar name={source.displayName} url={source.avatarUrl} size={36} />
      <div className="source-text">
        <ExternalLink href={source.homeUrl} className="source-name">
          <bdi>{source.displayName}</bdi>
        </ExternalLink>
        <span className="source-sub">
          <span className={`source-badge badge-${source.kind}`}>{KIND_LABEL[source.kind]}</span>{" "}
          <bdi className="source-id">{source.identifier}</bdi>
        </span>
      </div>
    </div>
  );
}

function AddSourceForm({ onAdded }: { onAdded: (s: Source) => void }) {
  const { api } = useApp();
  const [kind, setKind] = useState<SourceKind>("bluesky");
  const [input, setInput] = useState("");
  const [preview, setPreview] = useState<SourcePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"resolve" | "add" | null>(null);
  const inputId = useId();
  const helpId = useId();
  const errId = useId();
  const hint = KIND_INPUT_HINT[kind];

  const reset = () => {
    setPreview(null);
    setError(null);
  };

  const resolve = async (e: FormEvent) => {
    e.preventDefault();
    reset();
    setBusy("resolve");
    try {
      setPreview(await api.resolveSource({ kind, input }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't look that up.");
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    setBusy("add");
    setError(null);
    try {
      const s = await api.addSource({ kind, input });
      onAdded(s);
      setInput("");
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't follow that source.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <form className="card add-source" onSubmit={resolve} aria-labelledby="add-h" noValidate>
      <h2 id="add-h" className="section-title">
        Add a source
      </h2>
      <fieldset className="segmented">
        <legend className="visually-hidden">Source type</legend>
        {KINDS.map((k) => (
          <label key={k} className={`segment${kind === k ? " is-selected" : ""}`}>
            <input
              type="radio"
              name="kind"
              value={k}
              checked={kind === k}
              onChange={() => {
                setKind(k);
                reset();
              }}
            />
            {KIND_LABEL[k]}
          </label>
        ))}
      </fieldset>
      <label htmlFor={inputId} className="field-label">
        {hint.label}
      </label>
      <div className="input-row">
        <input
          id={inputId}
          type={kind === "rss" ? "url" : "text"}
          inputMode={kind === "rss" ? "url" : "text"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={hint.placeholder}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            reset();
          }}
          aria-describedby={error ? `${helpId} ${errId}` : helpId}
          aria-invalid={!!error}
          required
        />
        <button type="submit" className="button" disabled={!input.trim() || busy !== null}>
          {busy === "resolve" ? "Looking up…" : "Preview"}
        </button>
      </div>
      <p id={helpId} className="field-help">
        {hint.help}
      </p>
      {error ? (
        <p id={errId} className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      {preview ? (
        <div className="preview" aria-live="polite">
          <SourceSummary source={preview} />
          <button type="button" className="button button-primary" onClick={() => void add()} disabled={busy !== null}>
            {busy === "add" ? "Following…" : "Follow"}
          </button>
        </div>
      ) : null}
    </form>
  );
}
