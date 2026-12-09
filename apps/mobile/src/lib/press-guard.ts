import { useState } from "react";

// One press at a time (FC020 "This date was already handled" came from double taps): a second
// tap is ignored while the first press is still running. A handler that returns a promise holds
// the button until it settles; one that returns at once holds it briefly, until the screen's
// own saving state (loading / disabled) has rendered.

export const PRESS_LOCK_MS = 400;

export type PressGuard = <A extends unknown[]>(handler: ((...args: A) => unknown) | null | undefined) => ((...args: A) => void) | undefined;

export function createPressGuard(lockMs = PRESS_LOCK_MS): PressGuard {
  let busy = false;
  const release = () => {
    busy = false;
  };
  return (handler) => {
    if (!handler) return undefined;
    return (...args) => {
      if (busy) return;
      busy = true;
      let result: unknown;
      try {
        result = handler(...args);
      } catch (e) {
        busy = false;
        throw e;
      }
      if (result && typeof (result as PromiseLike<unknown>).then === "function") (result as PromiseLike<unknown>).then(release, release);
      else setTimeout(release, lockMs);
    };
  };
}

/** The guard for one button (kept across renders). */
export function usePressGuard(): PressGuard {
  const [guard] = useState(() => createPressGuard());
  return guard;
}
