import {
  ROMA_STREAM_ACCEPT,
  readRomaStream,
  type RomaChatAnswer,
  type RomaChatErrorCode,
  type RomaChatRequest,
  type RomaStatus,
  romaChatResponseSchema,
  romaStatusSchema,
} from "@fin-creador/schemas";

// The phone's calls to Roma (Sprint 13d PR 3): POST /api/ai/chat and GET /api/ai/status on the
// web app, with the person's access token as `Authorization: Bearer` (#119). Framework-free, so
// every outcome is tested (roma-client.test.ts); the screen supplies fetch and the session.
//
// - Signed out: with no token, or on a 401, the session is refreshed once and the call made
//   again; a second 401 (or no token after the refresh) is "signed_out".
// - Timeout: the route's maxDuration is 60 s, so the phone waits a little longer (65 s) and then
//   gives up with "timeout"; the server's own 30 s deadline usually answers first.
// - A body that isn't what the route sends is "server", never shown.
// - The token is never logged or put in a message.
// - Streaming (14.8a): with `streamFetch` (expo/fetch, which can read a body as it arrives) and
//   an `onText`, the question asks for the streamed answer and `onText` gets the checked text so
//   far; the final body still decides what is shown. Without them, the plain JSON answer.

/** Just above the route's maxDuration (apps/web/app/api/ai/chat/route.ts: 60 s). */
export const ROMA_TIMEOUT_MS = 65_000;

export type RomaCallDeps = {
  /** The web app's address (EXPO_PUBLIC_WEB_URL), without a trailing slash. */
  baseUrl: string;
  fetch: typeof fetch;
  /** A fetch whose response body can be read as it arrives (expo/fetch), for the streamed answer. */
  streamFetch?: typeof fetch;
  /** The current access token, or null when there is no session. */
  accessToken: () => Promise<string | null>;
  /** Refreshes the session once; the new access token, or null when it can't. */
  refresh: () => Promise<string | null>;
  timeoutMs?: number;
};

type Transport = { kind: "response"; status: number; body: unknown } | { kind: "signed_out" } | { kind: "timeout" } | { kind: "offline" };

type Init = { method: "GET" | "POST"; body?: string; onText?: (textSoFar: string) => void };

async function once(deps: RomaCallDeps, path: string, token: string, init: Init): Promise<Transport> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? ROMA_TIMEOUT_MS);
  const stream = init.onText && deps.streamFetch ? { fetch: deps.streamFetch, onText: init.onText } : null;
  try {
    const response = await (stream?.fetch ?? deps.fetch)(`${deps.baseUrl}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: stream ? `${ROMA_STREAM_ACCEPT}, application/json` : "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      ...(init.body ? { body: init.body } : {}),
      signal: controller.signal,
    });
    // A sign-in or other early refusal comes as JSON even when the stream was asked for.
    if (stream && (response.headers.get("content-type") ?? "").includes(ROMA_STREAM_ACCEPT)) {
      const done = await readRomaStream(response, stream.onText);
      return done ? { kind: "response", status: done.status, body: done.body } : { kind: "response", status: 502, body: null };
    }
    const body: unknown = await response.json().catch(() => null);
    return { kind: "response", status: response.status, body };
  } catch {
    return controller.signal.aborted ? { kind: "timeout" } : { kind: "offline" };
  } finally {
    clearTimeout(timer);
  }
}

/** One authorised call, with one session refresh on a missing token or a 401. */
async function authorised(deps: RomaCallDeps, path: string, init: Init): Promise<Transport> {
  let token = await deps.accessToken().catch(() => null);
  let refreshed = false;
  if (!token) {
    refreshed = true;
    token = await deps.refresh().catch(() => null);
    if (!token) return { kind: "signed_out" };
  }
  const first = await once(deps, path, token, init);
  if (first.kind !== "response" || first.status !== 401 || refreshed) return first.kind === "response" && first.status === 401 ? { kind: "signed_out" } : first;
  const fresh = await deps.refresh().catch(() => null);
  if (!fresh) return { kind: "signed_out" };
  const second = await once(deps, path, fresh, init);
  return second.kind === "response" && second.status === 401 ? { kind: "signed_out" } : second;
}

export type RomaAskOutcome =
  | { kind: "answer"; answer: RomaChatAnswer }
  /** The route's own refusal (Roma off, a spend cap, an unverified answer…), with its message. */
  | { kind: "refused"; code: RomaChatErrorCode; message: string }
  | { kind: "signed_out" }
  | { kind: "timeout" }
  | { kind: "offline" }
  | { kind: "server" };

export async function askRoma(request: RomaChatRequest, deps: RomaCallDeps, onText?: (textSoFar: string) => void): Promise<RomaAskOutcome> {
  const sent = await authorised(deps, "/api/ai/chat", {
    method: "POST",
    body: JSON.stringify({ question: request.question, conversationId: request.conversationId ?? null, ...(request.plan ? { plan: request.plan } : {}) }),
    ...(onText ? { onText } : {}),
  });
  if (sent.kind !== "response") return sent;
  const parsed = romaChatResponseSchema.safeParse(sent.body);
  if (!parsed.success) return { kind: "server" };
  if (parsed.data.status === "answer") return sent.status === 200 ? { kind: "answer", answer: parsed.data } : { kind: "server" };
  if (parsed.data.code === "signed_out") return { kind: "signed_out" };
  return { kind: "refused", code: parsed.data.code, message: parsed.data.message };
}

export type RomaStatusOutcome = { kind: "ok"; status: RomaStatus } | { kind: "signed_out" } | { kind: "timeout" } | { kind: "offline" } | { kind: "server" };

export async function readRomaStatus(deps: RomaCallDeps): Promise<RomaStatusOutcome> {
  const sent = await authorised(deps, "/api/ai/status", { method: "GET" });
  if (sent.kind !== "response") return sent;
  const parsed = romaStatusSchema.safeParse(sent.body);
  return sent.status === 200 && parsed.success ? { kind: "ok", status: parsed.data } : { kind: "server" };
}
