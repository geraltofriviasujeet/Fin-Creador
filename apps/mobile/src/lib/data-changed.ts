// When the phone last saved something (any successful write through the Supabase client).
// Home reloads on focus only when it is older than 30 s or something was saved since it loaded.

let lastWrite = 0;

const READS = new Set(["GET", "HEAD"]);

/** The time of the last successful write, in ms (0 before any). */
export function lastWriteAt(): number {
  return lastWrite;
}

/** Notes a successful write (tests and the fetch below). */
export function noteWrite(now = Date.now()): void {
  lastWrite = now;
}

/** A fetch that notes each successful write to the database (table or function call). */
export function withWriteNotes(baseFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await baseFetch(input, init);
    const request = typeof Request !== "undefined" && input instanceof Request ? input : null;
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    const url = request ? request.url : String(input);
    if (response.ok && !READS.has(method) && url.includes("/rest/v1/")) noteWrite();
    return response;
  };
}

/** Home shown less than this long ago is not reloaded on focus or resume (unless something was saved since). */
export const HOME_FRESH_MS = 30_000;

/**
 * Whether an automatic reload (focus, app back in the foreground) should run. A pull to refresh
 * or Retry always runs. Never while a load is running; otherwise only when Home is older than
 * 30 s or something was saved after the last load started.
 */
export function shouldAutoReload(p: { running: boolean; loadStartedAt: number | null; lastWriteAt: number; now: number }): boolean {
  if (p.running) return false;
  if (p.loadStartedAt === null) return true;
  return p.now - p.loadStartedAt >= HOME_FRESH_MS || p.lastWriteAt >= p.loadStartedAt;
}
