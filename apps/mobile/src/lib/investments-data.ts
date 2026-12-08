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

/** "more": buy again (14.8b), another purchase of a holding's fund or share (`instrumentId`). */
export type HoldingAction = "add" | "more" | "edit" | "archive" | "delete";
export type HoldingKind = "share" | "fund" | "etf";
export type DepositAction = Exclude<HoldingAction, "more">;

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
