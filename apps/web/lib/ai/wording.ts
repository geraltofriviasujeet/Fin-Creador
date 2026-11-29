import { routeQuestion } from "./knowledge/route"

// What Roma sends and the answer's tags (Sprint 10): shared with the phone from 13d PR 3.
export { ROMA_DATA_NOTICE, ROMA_INFORMATIONAL, basisLabels, boldParts } from "@fin-creador/api"

/** The retention rule (roma_prune_conversations), shown beside the history list and in Settings. */
export const ROMA_RETENTION = "Conversations are deleted 180 days after the last message."

/**
 * The line shown while a question is out (10.6d): "checking your records" only when records tools
 * are offered (a plan, or the records or both route; every question when the knowledge base is
 * off, as on the server: handle.ts), otherwise a plain one.
 */
export function progressLine(question: string, { plan, knowledge }: { plan: boolean; knowledge: boolean }): string {
  const route = knowledge ? routeQuestion(question) : "records"
  return plan || route === "records" || route === "both" ? "Roma is checking your records…" : "Roma is working…"
}
