import type { WriteResult } from "@fin-creador/api";
import { useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { useToast } from "@/components/toast";
import { useAuth } from "./auth";
import { backendUnreachable } from "./home-data";
import { NETWORK_ERROR, useIncome } from "./income-store";
import { resyncRemindersSoon } from "./reminders-store";
import { useTransactions } from "./transactions-store";

/**
 * A failed write, said plainly when the phone can't reach the server. Offline, the shared
 * writers' session check fails first and would otherwise read "Your session has ended". A
 * result with field errors was checked by the server, so it is kept as it is.
 */
export async function explainFailure(result: WriteResult): Promise<WriteResult> {
  if (result.status !== "error" || Object.keys(result.fieldErrors ?? {}).length > 0) return result;
  return (await backendUnreachable()) ? { status: "error", message: NETWORK_ERROR } : result;
}

/**
 * Runs a shared writer from a sheet. On success: toast, refresh the Income and Activity data,
 * reschedule reminders (bills or recurring items may have changed), close the sheet. On failure the sheet stays open with the messages, and its inputs (including the
 * income request key) are kept for the retry. Offline is a retryable error ("Check your
 * connection"), never a crash and never "Your session has ended".
 */
export function useSave() {
  const router = useRouter();
  const toast = useToast();
  const { refresh } = useIncome();
  const { refresh: refreshTransactions } = useTransactions();
  const auth = useAuth();
  const userId = auth.status === "signedIn" ? auth.session.user.id : null;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WriteResult | null>(null);

  // One save at a time: a second tap before the first finishes gets the same result and never
  // writes twice (FC020 "This date was already handled" came from double taps).
  const inFlight = useRef<Promise<WriteResult> | null>(null);

  const run = useCallback(
    async (write: () => Promise<WriteResult>, { close = true }: { close?: boolean } = {}) => {
      setBusy(true);
      try {
        const r = await explainFailure(await write());
        setResult(r);
        if (r.status === "success") {
          toast.show(r.message);
          void refresh();
          void refreshTransactions();
          if (userId) resyncRemindersSoon(userId);
          if (close) router.back();
        }
        return r;
      } catch {
        const r: WriteResult = { status: "error", message: NETWORK_ERROR };
        setResult(r);
        return r;
      } finally {
        setBusy(false);
      }
    },
    [refresh, refreshTransactions, router, toast, userId]
  );

  const save = useCallback(
    (write: () => Promise<WriteResult>, options?: { close?: boolean }) => {
      if (inFlight.current) return inFlight.current;
      const pending = run(write, options).finally(() => {
        inFlight.current = null;
      });
      inFlight.current = pending;
      return pending;
    },
    [run]
  );

  const fieldErrors = result?.status === "error" ? (result.fieldErrors ?? {}) : {};
  const formError = result?.status === "error" ? result.message : null;
  return { save, busy, fieldErrors, formError };
}
