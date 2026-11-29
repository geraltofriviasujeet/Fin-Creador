import { type RomaChatAnswer, type RomaLookupsLeft } from "@fin-creador/schemas";
import { formatDayMonth } from "@fin-creador/domain";
import type { RomaAskOutcome } from "./roma-client";

// What the phone's Roma tab says (Sprint 13d PR 3), apart from the components so each rule is
// tested (roma-text.test.ts). No Intl (Hermes): dates through packages/domain, digits grouped here.

/** Questions Roma answers from the person's records, offered as chips. */
export const ROMA_SUGGESTIONS = ["What did I spend this month?", "What did I spend last month?", "Find my entries this month"] as const;

const norm = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ").replace(/[?.!]+$/, "");

/** Up to three suggestions not yet asked in this conversation, in a fixed order (no model is asked). */
export function romaFollowUps(asked: readonly string[]): string[] {
  const seen = new Set(asked.map(norm));
  return ROMA_SUGGESTIONS.filter((s) => !seen.has(norm(s))).slice(0, 3);
}

/**
 * The answer's verdict first: a goal, trip or what-if check's own verdict (built in code) when
 * there is one, otherwise the answer's first sentence. The rest is the answer after it.
 */
export function splitVerdict(answer: Pick<RomaChatAnswer, "answer" | "checks">): { verdict: string; rest: string } {
  const text = answer.answer.trim();
  if (answer.checks && answer.checks.length > 0) return { verdict: "", rest: text };
  // A sentence ends at . ! or ? followed by a space or a new line ("₹1,634.50" doesn't end one).
  const end = /[.!?](?=\s)|\n/.exec(text);
  if (!end) return { verdict: text, rest: "" };
  const cut = end.index + (end[0] === "\n" ? 0 : 1);
  return { verdict: text.slice(0, cut).trim(), rest: text.slice(cut).trim() };
}

const year = (iso: string) => iso.slice(0, 4);

/** A period tag: "1 Nov to 29 Nov 2026", "29 Nov 2026", "1 Dec 2025 to 31 Jan 2026". */
export function periodTag(p: { from: string; to: string }): string {
  if (p.from === p.to) return `${formatDayMonth(p.to)} ${year(p.to)}`;
  if (year(p.from) === year(p.to)) return `${formatDayMonth(p.from)} to ${formatDayMonth(p.to)} ${year(p.to)}`;
  return `${formatDayMonth(p.from)} ${year(p.from)} to ${formatDayMonth(p.to)} ${year(p.to)}`;
}

/** The lookups line, or null when the server has web lookups off (or the count can't be read). */
export function lookupsText(lookups: RomaLookupsLeft | null): string | null {
  if (!lookups || lookups.outcome === "disabled") return null;
  if (lookups.outcome === "daily_limit" || (lookups.credits === 0 && lookups.limitedBy === "day")) return "No web lookups left today";
  if (lookups.outcome === "monthly_cap" || lookups.credits === 0) return "No web lookups left this month";
  return `${lookups.credits} web ${lookups.credits === 1 ? "lookup" : "lookups"} left${lookups.limitedBy === "day" ? " today" : " this month"}`;
}

export type RomaProblem = { tone: "error" | "info"; message: string; signIn?: boolean };

/** What a failed question says. The question stays in the box for every one of these. */
export function problemFor(outcome: Exclude<RomaAskOutcome, { kind: "answer" }>): RomaProblem {
  switch (outcome.kind) {
    case "refused":
      return { tone: outcome.code === "unverified" || outcome.code === "tone" ? "info" : "error", message: outcome.message };
    case "signed_out":
      return { tone: "error", message: "You've been signed out. Sign in again to ask Roma.", signIn: true };
    case "timeout":
      return { tone: "error", message: "Roma took too long to answer. Your question is still here; try again." };
    case "offline":
      return { tone: "error", message: "You're offline. Your question is still here; send it when you're back online." };
    case "server":
      return { tone: "error", message: "Roma couldn't answer just now. Your question is still here; try again in a moment." };
  }
}

/** "1234567.5" as "12,34,567.5" for INR, "1,234,567.5" otherwise (no Intl). */
export function groupDigits(amount: string, currency: string): string {
  const [whole = "0", fraction] = amount.split(".");
  const digits = whole.replace(/^0+(?=\d)/, "");
  let grouped: string;
  if (currency === "INR" && digits.length > 3) {
    const head = digits.slice(0, -3);
    grouped = `${head.replace(/\B(?=(\d{2})+$)/g, ",")},${digits.slice(-3)}`;
  } else {
    grouped = digits.replace(/\B(?=(\d{3})+$)/g, ",");
  }
  return fraction ? `${grouped}.${fraction}` : grouped;
}

const SCALE_WORDS: Record<string, string> = { none: "", thousand: " thousand", lakh: " Lakh", crore: " crore", million: " million" };
const PER_WORDS: Record<string, string> = { total: "", night: " a night", person: " a person", person_night: " a person a night", day_person: " a person a day", day: " a day" };
const BOUND_WORDS: Record<string, string> = { from: "from ", up_to: "up to " };

/** A web price as found, in the web's words (apps/web/lib/ai/web-format.ts): "from INR 3,413 a person". */
export function webPrice(f: { amount: string; scale: string; currency: string; per: string; bound?: string }): string {
  return `${f.bound ? (BOUND_WORDS[f.bound] ?? "") : ""}${f.currency} ${groupDigits(f.amount, f.currency)}${SCALE_WORDS[f.scale] ?? ""}${PER_WORDS[f.per] ?? ""}`;
}

/** A web total, as the web writes it. */
export function webTotal(t: { currency: string; low: string; high: string; bound?: string }): string {
  const low = groupDigits(t.low, t.currency);
  const high = groupDigits(t.high, t.currency);
  if (t.bound === "at_least") return `at least ${t.currency} ${low}`;
  if (t.bound === "at_most") return `at most ${t.currency} ${high}`;
  const amount = t.low === t.high ? `${t.currency} ${low}` : `${t.currency} ${low} to ${high}`;
  return t.bound === "mixed" ? `${amount} (mixes "from" and "up to" prices: neither a minimum nor a maximum)` : amount;
}

/** The label of a check card, as on the web. */
export function checkLabel(c: { kind?: "trip" | "what_if"; goal: string; web?: unknown }): string {
  return `${c.kind === "trip" ? "Trip check" : c.kind === "what_if" ? "What if" : "Goal check"} · ${c.goal}${c.web ? " · From your records" : ""}`;
}
