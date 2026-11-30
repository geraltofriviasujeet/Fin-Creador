// Roma's fixed words (Sprint 10, shared with the phone in 13d PR 3): the web and the phone show
// the same notices and tags. apps/web/lib/ai/wording.ts re-exports these.

/** What Roma sends, in the owner-approved words: the Settings toggle and the descriptions notice. */
export const ROMA_DATA_NOTICE =
  "Roma sends your question and summaries of your figures to Anthropic to answer it. When you ask her to find transactions, up to 20 matching descriptions (which can include payee names) are sent too. Account numbers are masked. Off by default."

export const ROMA_INFORMATIONAL = "Informational only, not financial advice. Figures come from your own records or the cited source."

/** The tags above an answer: what actually ran, never a claim of records no records tool read. */
export function basisLabels(basis: { records: boolean; knowledge: boolean; calculated: boolean }): string[] {
  return [
    ...(basis.records ? ["From your records"] : []),
    ...(basis.calculated ? ["Calculated from the tax rules"] : []),
    ...(basis.knowledge ? ["From the knowledge base"] : []),
  ]
}

/**
 * An answer split at Markdown bold ("**New regime**", 10.6e), for the screen to show bold; a stray
 * "**" with no pair is dropped, so none is ever shown as written.
 */
export function boldParts(text: string): { text: string; bold: boolean }[] {
  return text
    .split(/\*\*([^*\n]+?)\*\*/g)
    .map((part, i) => ({ text: i % 2 === 1 ? part : part.replace(/\*\*/g, ""), bold: i % 2 === 1 }))
    .filter((p) => p.text !== "")
}

/** The question a goal's "Ask Roma" fills in on web and phone (13d PR 5, PR 6); the person presses Send. */
export const romaGoalQuestion = (name: string) => `What if I save more each month for ${name}?`
