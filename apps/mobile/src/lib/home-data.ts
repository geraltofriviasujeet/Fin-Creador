import { type HomeData, type HomeLoad, loadHomeData, withAbortSignal } from "@fin-creador/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { lastWriteAt, shouldAutoReload } from "./data-changed";
import { getPublicEnv } from "./env";
import { getSupabase } from "./supabase";

// Home's data, held in memory only (nothing is written to disk). Loaded through the shared
// loader (packages/api loadHomeData; RLS applies). A refresh that fails keeps what was shown
// and says whether the phone is offline or the server failed; a first load that fails shows
// an offline or error state with Retry.

export type HomeState =
  | { status: "loading" }
  | { status: "ready"; data: HomeData; loadedAt: Date; refreshing: boolean; problem: "offline" | "error" | null }
  | { status: "error"; message: string }
  | { status: "offline" };

export const HOME_ERROR = "We couldn't load Home. Please try again.";
export const SESSION_ENDED = "Your session has ended. Please sign in again.";

/**
 * True when the backend can't be reached at all. A no-cors GET resolves for any HTTP answer
 * (even an error status) and throws only when the request never got through.
 */
export async function backendUnreachable(timeoutMs = 8_000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(`${getPublicEnv().supabaseUrl}/auth/v1/health`, { method: "GET", mode: "no-cors", cache: "no-store", signal: controller.signal });
    return false;
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}

export function useHomeData() {
  const [state, setState] = useState<HomeState>({ status: "loading" });
  // The load in flight (aborted when replaced or when Home unmounts) and when the shown data's load started.
  const running = useRef<AbortController | null>(null);
  const shownFrom = useRef<number | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  /** `force`: pull to refresh, Retry. Otherwise focus and resume, which the guard may skip. */
  const refresh = useCallback(async (options?: { force?: boolean }) => {
    const now = Date.now();
    if (!options?.force && !shouldAutoReload({ running: running.current !== null, loadStartedAt: shownFrom.current, lastWriteAt: lastWriteAt(), now })) return;
    running.current?.abort(); // a forced reload cancels the one in flight (its requests, not just its result)
    const controller = new AbortController();
    running.current = controller;
    setState((s) => (s.status === "ready" ? { ...s, refreshing: true } : { status: "loading" }));
    let result: HomeLoad | null;
    try {
      result = await loadHomeData(withAbortSignal(getSupabase(), controller.signal));
    } catch {
      result = null; // fetch throws when the request never left the phone
    }
    if (controller.signal.aborted) return;
    if (result?.ok) {
      running.current = null;
      shownFrom.current = now;
      setState({ status: "ready", data: result.data, loadedAt: new Date(), refreshing: false, problem: null });
      return;
    }
    // Offline first: without a connection the session check also fails ("unauthenticated").
    const offline = await backendUnreachable();
    if (controller.signal.aborted) return;
    running.current = null;
    setState((s) => {
      if (s.status === "ready") return { ...s, refreshing: false, problem: offline ? "offline" : "error" };
      if (offline) return { status: "offline" };
      return { status: "error", message: result && !result.ok && result.reason === "unauthenticated" ? SESSION_ENDED : HOME_ERROR };
    });
  }, []);

  return { state, refresh };
}
