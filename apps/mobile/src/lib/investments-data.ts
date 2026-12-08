import { type InvestmentsView, buildInvestmentsView, loadInvestmentsData } from "@fin-creador/api";
import type { Href } from "expo-router";
import { useCallback } from "react";
import { getSupabase } from "./supabase";
import { useLoaded } from "./use-loaded";

// Investments on the phone (Sprint 13c PR 6): the web Investments page's loader and view
// (packages/api/src/investments), so every figure is the web's. In memory only, read on each visit.

export const INVESTMENTS_ERROR = "We couldn't load your investments. Please try again.";

export function useInvestmentsView() {
  const load = useCallback(async () => {
    const r = await loadInvestmentsData(getSupabase());
    return r.ok ? { ok: true as const, data: buildInvestmentsView(r.data) } : r;
  }, []);
  return useLoaded<InvestmentsView>(load, INVESTMENTS_ERROR);
}

/** "more": buy again (14.8b), another purchase of a holding's fund or share (`instrumentId`). "sip": record an SIP instalment (14.8c). */
export type HoldingAction = "add" | "more" | "edit" | "archive" | "delete" | "sip";
export type HoldingKind = "share" | "fund" | "etf";
export type DepositAction = Exclude<HoldingAction, "more" | "sip">;

/** The holding sheet: add (optionally one kind, from that tab), edit, archive or delete a record. */
export function holdingSheet(action: HoldingAction, opts: { id?: string; kind?: HoldingKind; instrumentId?: string } = {}): Href {
  const params: Record<string, string> = { action };
  if (opts.id) params.id = opts.id;
  if (opts.instrumentId) params.instrument = opts.instrumentId;
  if (opts.kind) params.kind = opts.kind;
  return { pathname: "/sheets/holding", params };
}

/** Sell (14.8b): "sell" a holding (`instrumentId`), or "edit" / "delete" a sale (`saleId`). */
export type SaleAction = "sell" | "edit" | "delete";

export function sellSheet(action: SaleAction, opts: { instrumentId?: string; saleId?: string }): Href {
  const params: Record<string, string> = { action };
  if (opts.instrumentId) params.instrument = opts.instrumentId;
  if (opts.saleId) params.id = opts.saleId;
  return { pathname: "/sheets/sell", params };
}

/** The fixed deposit sheet: add, edit, archive or delete. */
export function depositSheet(action: DepositAction, depositId?: string): Href {
  return { pathname: "/sheets/deposit", params: depositId ? { action, id: depositId } : { action } };
}

/** "Record this SIP" (14.8c): the holding sheet on the SIP's fund, for the instalment of `date`. */
export function recordSipSheet(sipId: string, date: string): Href {
  return { pathname: "/sheets/holding", params: { action: "sip", sip: sipId, on: date } };
}

/**
 * SIPs (14.8c): set one up (on a held fund with `instrumentId`, or from a fund search without),
 * or open the details of, edit, stop or skip one (`sipId`; skip needs `date`).
 */
export type SipAction = "setup" | "details" | "edit" | "stop" | "skip";

export function sipSheet(action: SipAction, opts: { instrumentId?: string; sipId?: string; date?: string }): Href {
  const params: Record<string, string> = { action };
  if (opts.instrumentId) params.instrument = opts.instrumentId;
  if (opts.sipId) params.id = opts.sipId;
  if (opts.date) params.on = opts.date;
  return { pathname: "/sheets/sip", params };
}
