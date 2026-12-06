import type { DeleteAccountResult } from "@fin-creador/api";

// Deleting a Sign in with Apple account from the phone (14.3). Right after a fresh Sign in with
// Apple, the one-time authorization code goes to the web app's POST /api/account/delete-apple
// with the new access token; the server revokes the Apple tokens and only then deletes the
// account (apps/web/app/api/account/delete-apple/route.ts). Framework-free so it is tested
// (apple-delete.test.ts). The token and the code are never logged.

export const APPLE_DELETE_TIMEOUT_MS = 30_000;

const NETWORK = "We couldn’t reach the server, so nothing was deleted. Check your connection and try again.";

export async function deleteAppleAccount(
  deps: { baseUrl: string; fetch: typeof fetch; accessToken: string; timeoutMs?: number },
  confirm: string,
  authorizationCode: string,
): Promise<DeleteAccountResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? APPLE_DELETE_TIMEOUT_MS);
  try {
    const response = await deps.fetch(`${deps.baseUrl}/api/account/delete-apple`, {
      method: "POST",
      headers: { Authorization: `Bearer ${deps.accessToken}`, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ confirm, authorizationCode }),
      signal: controller.signal,
    });
    const body = (await response.json().catch(() => null)) as { status?: unknown; code?: unknown; message?: unknown } | null;
    if (response.ok && body?.status === "ok") return { ok: true };
    const message = typeof body?.message === "string" && body.message ? body.message : "We couldn’t delete your account. Please try again.";
    return body?.code === "confirm" ? { ok: false, message, field: "confirm" } : { ok: false, message };
  } catch {
    return { ok: false, message: NETWORK };
  } finally {
    clearTimeout(timer);
  }
}
