import { useId, useState, type FormEvent } from "react";
import { href, navigate } from "../lib/router";
import { useApp } from "../state/AppContext";
import { ScreenHeading } from "./ScreenHeading";

/**
 * Sign-in / sign-up placeholder. Wired to ApiClient.signIn/signUp, whose
 * endpoints are provisional until server/ picks its auth library.
 */
export function AuthScreen({ mode }: { mode: "signin" | "signup" }) {
  const { api, setMe, announce } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailId = useId();
  const pwId = useId();
  const pwHelp = useId();
  const errId = useId();
  const isSignUp = mode === "signup";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const me = await (isSignUp ? api.signUp({ email, password }) : api.signIn({ email, password }));
      setMe(me);
      announce(isSignUp ? "Welcome to dripfeed" : "Signed in");
      navigate(isSignUp ? "sources" : "feed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="screen auth" aria-labelledby="auth-h">
      <p className="wordmark" aria-hidden="true">
        dripfeed
      </p>
      <ScreenHeading id="auth-h">{isSignUp ? "Create your dripfeed profile" : "Sign in to dripfeed"}</ScreenHeading>
      <p className="muted">A calm, chronological feed you can finish.</p>
      <form className="card" onSubmit={submit} noValidate aria-describedby={error ? errId : undefined}>
        <label htmlFor={emailId} className="field-label">
          Email
        </label>
        <input id={emailId} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required aria-invalid={!!error} />
        <label htmlFor={pwId} className="field-label">
          Password
        </label>
        <input
          id={pwId}
          type="password"
          autoComplete={isSignUp ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={isSignUp ? 12 : undefined}
          aria-describedby={isSignUp ? pwHelp : undefined}
          required
          aria-invalid={!!error}
        />
        {isSignUp ? (
          <p id={pwHelp} className="field-help">
            At least 12 characters.
          </p>
        ) : null}
        {error ? (
          <p id={errId} className="field-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="button button-primary button-block" disabled={busy || !email || !password}>
          {busy ? "One moment…" : isSignUp ? "Create profile" : "Sign in"}
        </button>
      </form>
      <p className="auth-switch">
        {isSignUp ? (
          <>
            Already have a profile? <a href={href("signin")}>Sign in</a>
          </>
        ) : (
          <>
            New here? <a href={href("signup")}>Create a profile</a>
          </>
        )}
      </p>
    </section>
  );
}
