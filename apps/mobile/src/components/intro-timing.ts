// The phone's opening intro (14.0b; longer in 14.1, about 2.4 s): timings in milliseconds. Pure,
// so Vitest can check them. It stays at least this long even when the session is already read.

export const INTRO_TAGLINE = "Best money tracking and management app";

export const INTRO_TIMING = {
  /** Logo fades and scales in. */
  logo: 500,
  /** "FinCreador" fades and rises in. */
  wordmark: 400,
  /** The tagline fades in. */
  tagline: 400,
  /** Everything held still. */
  hold: 800,
  /** The intro fades into the app (once the session is read). */
  fadeOut: 300,
  /** Reduce motion: shown still for this long, then the app appears without a fade. */
  still: 2000,
} as const;

/** How long the intro lasts when the session is already read by the time it ends. */
export function introDurationMs(reduceMotion: boolean): number {
  const t = INTRO_TIMING;
  return reduceMotion ? t.still : t.logo + t.wordmark + t.tagline + t.hold + t.fadeOut;
}

let done = false;

/**
 * True until the intro has played in this JavaScript run. Coming back from the background
 * keeps the run, so the intro shows on a cold start only. Pure, so a double render is safe.
 */
export const introPending = (): boolean => !done;

const listeners = new Set<() => void>();

export function markIntroDone(): void {
  done = true;
  for (const l of [...listeners]) l();
}

/** Calls `listener` once the intro has ended (14.5: the app lock waits for it). Returns the unsubscribe. */
export function onIntroDone(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
