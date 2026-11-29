import { formatDateRange, parseIsoDate } from "@fin-creador/domain"

// Roma's answer text in the words the person reads (13d PR 4). Tools give dates as ISO
// ("2026-11-01") and the model tends to copy them, and to write "1 expenses" from a count. This
// runs in code on every new answer (apps/web/lib/ai/chat.ts, after the figure checks and the
// placeholders) and on stored answers when a conversation is opened, so the web and the phone show
// "1 Nov to 29 Nov 2026" and "1 expense".

const ISO = String.raw`\d{4}-\d{2}-\d{2}`
/** "2026-11-01 to 2026-11-29" (also "and", "through", "until", a dash). */
const RANGE = new RegExp(String.raw`\b(${ISO})(\s*(?:to|and|through|until|–|—|-)\s*)(${ISO})\b`, "g")
const DATE = new RegExp(String.raw`\b(${ISO})\b`, "g")

/** Count words the tools give counts for, singular by plural. */
const SINGULAR: Record<string, string> = {
  expenses: "expense",
  entries: "entry",
  transactions: "transaction",
  payments: "payment",
  incomes: "income",
  days: "day",
  nights: "night",
  travellers: "traveller",
  months: "month",
  goals: "goal",
  accounts: "account",
}
const ONE_PLURAL = new RegExp(String.raw`(?<![\d.,])\b1 (${Object.keys(SINGULAR).join("|")})\b`, "gi")

const valid = (iso: string) => parseIsoDate(iso) !== null

export function readableAnswer(text: string): string {
  return text
    .replace(RANGE, (m, from: string, _sep: string, to: string) => (valid(from) && valid(to) && from <= to ? formatDateRange(from, to) : m))
    .replace(DATE, (m, d: string) => (valid(d) ? formatDateRange(d, d) : m))
    .replace(ONE_PLURAL, (m, word: string) => {
      const one = SINGULAR[word.toLowerCase()]
      if (!one) return m
      return `1 ${/^[A-Z]/.test(word) ? one[0]!.toUpperCase() + one.slice(1) : one}`
    })
}
