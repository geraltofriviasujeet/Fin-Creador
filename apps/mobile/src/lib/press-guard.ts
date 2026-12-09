import { useState } from "react";

// One press at a time (FC020 "This date was already handled" came from double taps): while a
// press whose handler returned a promise is still running, another tap is ignored. A handler
// that returns at once (a form error, a cancelled confirm) holds nothing, so the person can fix
// the field and tap again straight away; its writes are guarded by useSave (one save in flight).

export type PressGuard = <A extends unknown[]>(handler: ((...args: A) => unknown) | null | undefined) => ((...args: A) => void) | undefined;

export function createPressGuard(): PressGuard {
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
      else release();
    };
  };
}

/** The guard for one button (kept across renders). */
export function usePressGuard(): PressGuard {
  const [guard] = useState(() => createPressGuard());
  return guard;
}
