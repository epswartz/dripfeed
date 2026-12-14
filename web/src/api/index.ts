import type { ApiClient } from "./ApiClient";
import { HttpApiClient } from "./HttpApiClient";

export * from "./ApiClient";

/**
 * VITE_API=fake  → in-memory fixtures (default in `vite dev`)
 * VITE_API=http  → real backend at VITE_API_BASE (default in production builds)
 *
 * FakeApiClient (and the fixtures) are loaded with a dynamic import so they
 * are code-split out of production bundles that use the real backend.
 */
export async function createApiClient(): Promise<ApiClient> {
  const env = import.meta.env;
  const mode = (env.VITE_API as string | undefined) ?? (env.DEV ? "fake" : "http");
  if (mode === "fake") {
    const { FakeApiClient } = await import("./FakeApiClient");
    const params = new URLSearchParams(window.location.search);
    const latency = Number(params.get("latency") ?? env.VITE_FAKE_LATENCY_MS ?? 250);
    return new FakeApiClient({
      latencyMs: Number.isFinite(latency) ? latency : 250,
      signedIn: !(params.has("signedOut") || env.VITE_FAKE_SIGNED_OUT === "1"),
      // ?noErrors hides the simulated per-source failure.
      simulateErrors: !params.has("noErrors"),
    });
  }
  return new HttpApiClient((env.VITE_API_BASE as string | undefined) ?? "/api");
}
