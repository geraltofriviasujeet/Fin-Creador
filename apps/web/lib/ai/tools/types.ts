import { z } from "zod"
import type { UserClient } from "@fin-creador/api"
import type { DateRange, IsoDate } from "@fin-creador/domain"
import type { LlmToolDef } from "../llm/types"
import type { KnowledgeSession } from "../knowledge/session"
import type { WebSession } from "../search/session"

// Roma's finance tools are provider-independent: a Zod input schema, a description, and a
// `run` that reads with the person's own session (RLS) through existing loaders. Arithmetic
// happens in packages/domain or the database, never in the model.

export type ToolContext = {
  supabase: UserClient
  today: IsoDate
  currency: string
  /** The person agreed, in Roma, to transaction descriptions being sent (roma_descriptions_ok_at). */
  descriptionsOk: boolean
  /** This question's web lookups (10.8); absent when web lookups are off. */
  web?: WebSession
  /** This question's knowledge base searches (10.6c); absent when the knowledge base is off. */
  knowledge?: KnowledgeSession
  /** The person's own words (10.6e, set by the chat loop): this question, and it with the recent earlier ones. */
  asked?: string
  said?: string
  /** The strings the records tools returned so far this question (10.6d, set by the chat loop): a knowledge query must not hold them. */
  recordStrings?: () => readonly string[]
  /** This question's tool figures so far by placeholder key ("fig:total_available"), for calculate (14.8a; set by the chat loop). */
  figures?: () => ReadonlyMap<string, Figure>
}

/** A figure a tool produced: what the answer may quote and what the figures panel shows. */
export type Figure = {
  label: string
  hideWhenZero?: boolean
  /** Shown in its own code-built card (a tax estimate, 10.6e), not the "from your records" figures. */
  inCard?: true
} & (
  | { kind: "money"; minor: number; currency: string }
  | { kind: "count"; value: number }
  /** A rate in basis points (2,350 is 23.5%), shown with formatPercentFromBasisPoints. */
  | { kind: "percent"; bps: number }
)

/** A trip check's line about outside prices; chat.ts replaces it with what the lookups did (10.8). */
export const NO_LOOKUPS = "No outside prices were looked up."

/** A goal check (10.4): the verdict computed in code, the same said in full, and its assumptions. */
export type GoalCheck = {
  /** A trip check (10.5) labels the card "Trip check"; `goal` is then the destination. A goal "what if" (10.7a): "What if". */
  kind?: "trip" | "what_if"
  goal: string
  /** "Yes.", "No." or "Too early to say.": the answer must start with it. */
  verdict: string
  /** The whole result in words, built in code: shown instead when the answer doesn't start with the verdict. */
  summary: string
  assumptions: string[]
  /**
   * 10.8: the same projection with only the target replaced by a web total (profile currency,
   * minor units), for the separate web-assisted line. Never changes `verdict`.
   */
  withTarget?: (targetMinor: number, costLines: readonly string[], bound?: TotalBound) => WebVerdict
  /** The web-assisted verdict, when web prices were kept for this answer. */
  web?: WebVerdict
  /** A what-if's second line (10.7a): the caveat under the answer. */
  caveat?: string
  /** A what-if's before/after rows (10.7a), every value formatted in code. */
  comparison?: WhatIfComparison
  /** Lines shown on a what-if's card, under the rows (10.7a). */
  lines?: string[]
}

/** Column heads and rows of a what-if's comparison (10.7a). */
export type WhatIfComparison = { before: string; after: string; rows: { label: string; before: string; after: string }[] }

/** A verdict that rests on web estimates (10.8), worked out in code and always shown second. */
export type WebVerdict = { verdict: string; summary: string; webOnly?: true }

/**
 * A check that can't run until the person says more (10.5): the app shows `question`, built in
 * code, instead of the model's text, so no model prose can fail the figure check.
 */
export type InputNeeded = { tool: string; missing: string[]; question: string }

export type ToolOutput = {
  /** Sent to the model as the tool result: compact and structured, never raw rows. */
  data: Record<string, unknown>
  figures: Figure[]
  /** The period the figures cover (inclusive). */
  period?: DateRange
  /** Other dates in the result (entry and due dates): the answer may quote them. */
  dates?: IsoDate[]
  /** Descriptions matched but were left out because the person hasn't agreed to send them. */
  descriptionsWithheld?: boolean
  /** Descriptions were sent to the model (the answer may quote one; stored with the turn, 10.3). */
  descriptionsSent?: boolean
  check?: GoalCheck
  needs?: InputNeeded
  subject?: CheckSubject
  /** Web text (10.8): none of its strings are set aside as names by the figure check. */
  untrusted?: true
  /** Web prices kept and totals worked out in code (10.8), shown apart from the records. */
  web?: WebBlock
  /** A tax estimate (10.6e): the breakdown built in code, shown as its own card. */
  tax?: TaxBlock
}

/** A tax estimate's card (10.6e): every row and line built in code from packages/domain. */
export type TaxBlock = {
  /** "2026-27". */
  taxYear: string
  /** That tax year has ended in the person's own time zone. */
  outOfDate?: true
  regimes: { title: string; rows: { label: string; value: string; total?: true }[] }[]
  /** Which regime's total is lower and by how much, as a fact. */
  comparison: string
  assumptions: string[]
  /** The approved documents the rates come from, by title. */
  sources: string[]
}

/** A web total for one currency (10.8): the cost lines' lowest and highest prices added up, as plain decimals. */
export type WebTotal = {
  currency: string
  lines: number
  costLines: string[]
  low: string
  high: string
  /**
   * Set when a "from" or "up to" price feeds it: at least its low end (a minimum), at most its
   * high end (a maximum), or "mixed" (both kinds: neither).
   */
  bound?: TotalBound
}

export type TotalBound = "at_least" | "at_most" | "mixed"

/** Web estimates for one answer (10.8): each price as found, with its site, and totals per currency. */
export type WebBlock = {
  /** `id`: the lookup's price id ("w3"), the answer's placeholder {web:3}. `bound`: the page gave it as "from" or "up to". */
  figures: { id: string; label: string; amount: string; scale: string; value: string; currency: string; per: string; site: string; url: string; bound?: "from" | "up_to" }[]
  totals: WebTotal[]
  trip?: { nights: number; travellers: number }
}

/**
 * What a goal or trip check was about (10.5): `checked` must be something the person named in
 * the conversation, and the answer may name only the goals the tool's own result names. Either
 * failing, the answer is refused and a summary built in code is shown (chat.ts).
 */
export type CheckSubject = {
  /** The goal checked, or the trip's destination. */
  checked: string
  /** All the person's goal names (active and archived): the ones an answer could wrongly name. */
  goals: string[]
}

export type FinanceTool<I = unknown> = {
  name: string
  description: string
  input: z.ZodType<I>
  run(ctx: ToolContext, input: I): Promise<ToolOutput>
}

/** The model-facing definition: the input schema as JSON Schema. */
export function toToolDef(tool: FinanceTool): LlmToolDef {
  const { $schema: _schema, ...inputSchema } = z.toJSONSchema(tool.input) as Record<string, unknown>
  return { name: tool.name, description: tool.description, inputSchema }
}

/** A tool failure the model sees (and can say plainly); never database detail. */
export class ToolError extends Error {}
