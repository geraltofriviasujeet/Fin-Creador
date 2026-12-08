import { z } from "zod"
import { loadIncomeData } from "@fin-creador/api"
import {
  CALC_MAX_CHARS,
  CalcError,
  type Exact,
  calcOperands,
  currencyMinorDigits,
  decimalExact,
  evaluateExpression,
  exact,
  formatMoney,
  minorExact,
  mulExact,
  roundExact,
  runway,
  summarizeHoldings,
} from "@fin-creador/domain"
import { allowedNumbers, normalizeNumber, saidNumbers } from "../output"
import { formatFigure } from "../placeholders"
import { type FinanceTool, type Figure, type ToolContext, ToolError } from "./types"

// calculate and spending_runway (Sprint 14.8a): arithmetic on figures the person already has,
// worked out in code (packages/domain/calc.ts: exact fractions, no eval) so Roma never refuses
// "how long will my money last" and never does sums herself. A calculation can't bring in a new
// figure: each operand is a figure a tool gave for this question (by its placeholder), a number
// the person typed, or a calendar constant (days in a week, months in a year…). Anything else is
// refused, so the calculator can't turn a guess into a checked figure. Amounts are rounded to
// whole currency units only at the end; percentages to one decimal place, as the app shows them.

/** Numbers any calculation may use without a source: units of time, and per cent. */
export const CALC_CONSTANTS = ["1", "2", "3", "4", "6", "7", "12", "24", "30", "31", "52", "60", "100", "365", "366"]

/** A figure's label: words only, so no number can ride in on it (labels are set aside as names). */
const label = z
  .string()
  .trim()
  .regex(/^[A-Za-z][A-Za-z ,'()&/-]{0,59}$/, "A label is a few words, with no digits.")

const calculateInput = z
  .object({
    expression: z
      .string()
      .trim()
      .min(1)
      .max(CALC_MAX_CHARS)
      .describe(
        "The sum, e.g. \"{fig:total_available} / 350\" or \"{fig:spent} / {fig:income} * 100\". Use + - * / ( ) and % (\"18%\" is 0.18). Write a tool's amount by its placeholder, and a number the person typed as they typed it.",
      ),
    label: label.describe("What the result is, in a few words with no digits, e.g. \"Spent of income\"."),
    result: z
      .enum(["amount", "number", "percent"])
      .describe("amount: money in the person's currency, rounded to whole units. number: a count such as days or months. percent: the expression's value is already the percentage (multiply a share by 100)."),
    round: z.enum(["nearest", "down", "up"]).optional().describe("How to round. Default nearest; down for whole days or months something lasts."),
    decimals: z.number().int().min(0).max(2).optional().describe("Decimal places for a number (default 0)."),
  })
  .strict()
type CalculateInput = z.infer<typeof calculateInput>

/** The value of a tool figure, in whole currency units for money. */
function figureExact(f: Figure): Exact {
  if (f.kind === "money") return minorExact(f.minor, currencyMinorDigits(f.currency))
  if (f.kind === "percent") return exact(BigInt(f.bps), 100n)
  return decimalExact(normalizeNumber(String(f.value)))
}

/** The numbers a calculation may use: this question's figures, the person's words, the constants. */
function knownNumbers(ctx: ToolContext): Set<string> {
  const figures = [...(ctx.figures?.().values() ?? [])]
  const known = allowedNumbers(figures, [])
  for (const n of saidNumbers(ctx.said ?? ctx.asked ?? "")) known.add(n)
  for (const n of CALC_CONSTANTS) known.add(n)
  return known
}

export const calculateTool: FinanceTool<CalculateInput> = {
  name: "calculate",
  description:
    "Works out a sum exactly: dividing, multiplying, adding, subtracting, a percentage of an amount, a share as a percentage, a monthly amount as a yearly one. Use it for every new number instead of working it out yourself. Its operands may only be amounts from this question's tool results (by placeholder), numbers the person typed, or units of time (7, 12, 30, 52, 365) and 100; fetch the figures first. It returns the result with a placeholder to write.",
  input: calculateInput,
  async run(ctx, input) {
    const figures = ctx.figures?.() ?? new Map<string, Figure>()
    const known = knownNumbers(ctx)
    let operands
    try {
      operands = calcOperands(input.expression)
    } catch (error) {
      throw new ToolError(error instanceof CalcError ? error.message : "That can't be worked out.")
    }
    for (const o of operands) {
      if (o.kind === "name") {
        const f = figures.get(o.name)
        if (!f) throw new ToolError(`{${o.name}} isn't an amount from this question's tool results. Fetch the figure first.`)
        if (f.kind === "money" && f.currency !== ctx.currency) throw new ToolError(`{${o.name}} is in ${f.currency}; amounts in another currency are never converted.`)
      } else if (!known.has(o.value)) {
        throw new ToolError(`${o.written} isn't a figure from the person's records or their question, so it can't be used. Fetch the figure with a tool, or ask the person for it.`)
      }
    }
    let value: Exact
    try {
      value = evaluateExpression(input.expression, (name) => figureExact(figures.get(name)!))
    } catch (error) {
      throw new ToolError(error instanceof CalcError ? error.message : "That can't be worked out.")
    }
    const mode = input.round ?? "nearest"
    let figure: Figure
    if (input.result === "amount") {
      const digits = currencyMinorDigits(ctx.currency)
      const units = roundExact(value, 0, mode)
      figure = { label: input.label, kind: "money", minor: Number(units * 10n ** BigInt(digits)), currency: ctx.currency }
    } else if (input.result === "percent") {
      // One decimal place, as the app shows a percentage (basis points in steps of 10).
      figure = { label: input.label, kind: "percent", bps: Number(roundExact(value, 1, mode) * 10n) }
    } else {
      const decimals = input.decimals ?? 0
      const scaled = roundExact(value, decimals, mode)
      figure = { label: input.label, kind: "count", value: Number(scaled) / 10 ** decimals }
    }
    if (!Number.isSafeInteger(figure.kind === "money" ? figure.minor : figure.kind === "percent" ? figure.bps : Math.round(figure.value * 100))) {
      throw new ToolError("The result is too large to show.")
    }
    return {
      data: {
        worked_out: inWords(input.expression, figures),
        result: formatFigure(figure),
        rounded: mode === "nearest" ? "to the nearest" : mode === "down" ? "down" : "up",
        note: "Show the working briefly with placeholders, e.g. \"{fig:a} ÷ {fig:b} ≈ {fig:result}\".",
      },
      figures: [figure],
    }
  },
}

/** The expression as the person would read it: amounts filled in, × and ÷ for * and /. */
function inWords(expression: string, figures: ReadonlyMap<string, Figure>): string {
  return expression
    .replace(/\{([a-z]+:[a-z0-9_]+)\}/g, (m, name: string) => {
      const f = figures.get(name)
      return f ? formatFigure(f) : m
    })
    .replace(/\s*\*\s*/g, " × ")
    .replace(/\s*\/\s*/g, " ÷ ")
}

const runwayInput = z
  .object({
    spend: z.string().trim().min(1).max(30).describe("The spending exactly as the person typed it, e.g. \"₹350\" or \"5,000\"."),
    per: z.enum(["day", "week", "month"]).describe("What the spending covers."),
    balance: z
      .enum(["total_available", "money_in_banks", "account"])
      .optional()
      .describe("Which balance: total_available (all accounts in the person's currency, the default), money_in_banks (bank accounts only), or one account by name."),
    account_name: z.string().trim().min(1).max(80).optional().describe("The account's name, with balance \"account\"."),
  })
  .strict()
type RunwayInput = z.infer<typeof runwayInput>

const plural = (n: bigint, one: string) => `${n} ${n === 1n ? one : `${one}s`}`

/** "2 years 4 months", "4 months", "less than a month". */
export function yearsMonths(years: bigint, months: bigint): string {
  if (years === 0n && months === 0n) return "less than a month"
  return [years > 0n ? plural(years, "year") : null, months > 0n ? plural(months, "month") : null].filter(Boolean).join(" ")
}

export const spendingRunwayTool: FinanceTool<RunwayInput> = {
  name: "spending_runway",
  description:
    "How long a balance lasts at a steady spend the person names (\"if I spend ₹350 a day, how long until my account is empty?\"): today's balance ÷ the spending a day, in days, and in years and months. Reads the balance itself, so no other tool is needed first.",
  input: runwayInput,
  async run(ctx, input) {
    const spendWritten = /^(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)$/i.exec(input.spend)
    if (!spendWritten) throw new ToolError("Give the spending as the amount the person typed, e.g. \"₹350\".")
    const spendValue = normalizeNumber(spendWritten[1]!)
    if (!saidNumbers(ctx.said ?? ctx.asked ?? "").includes(spendValue)) {
      throw new ToolError("That spending isn't an amount the person typed. Ask them how much they would spend.")
    }
    const load = await loadIncomeData(ctx.supabase)
    if (!load.ok) throw new ToolError("The account balances couldn't be loaded.")
    const { currency, today, accounts } = load.data
    const summary = summarizeHoldings(accounts, currency)
    const which = input.balance ?? "total_available"
    let balanceMinor: number
    let balanceLabel: string
    if (which === "account") {
      const name = input.account_name?.toLowerCase()
      const row = summary.rows.find((r) => r.account.name.toLowerCase() === name)
      if (!row) throw new ToolError(`There is no active account called ${input.account_name ?? "that"}. Accounts: ${summary.rows.map((r) => r.account.name).join(", ") || "none"}.`)
      if (row.account.currency !== currency) throw new ToolError(`${row.account.name} is in ${row.account.currency}; amounts in another currency are never converted.`)
      balanceMinor = row.balanceMinor
      balanceLabel = row.account.name
    } else {
      balanceMinor = which === "money_in_banks" ? summary.moneyInBanksMinor : summary.totalAvailableMinor
      balanceLabel = which === "money_in_banks" ? "Money in banks" : "Total available"
    }
    const digits = currencyMinorDigits(currency)
    let result
    try {
      result = runway(minorExact(balanceMinor, digits), decimalExact(spendValue), input.per)
    } catch (error) {
      throw new ToolError(error instanceof CalcError ? error.message : "That can't be worked out.")
    }
    const perDayMinor = Number(roundExact(mulExact(result.perDay, exact(10n ** BigInt(digits))), 0))
    const money = (minor: number) => formatMoney(minor, { currency })
    const span = yearsMonths(result.years, result.months)
    const figures: Figure[] = [
      { label: balanceLabel, kind: "money", minor: balanceMinor, currency },
      { label: "Spending a day", kind: "money", minor: perDayMinor, currency },
      { label: "Days it lasts", kind: "count", value: Number(result.days) },
      { label: "Years it lasts", kind: "count", value: Number(result.years), hideWhenZero: true },
      { label: "Months beyond the years", kind: "count", value: Number(result.months), hideWhenZero: true },
    ]
    return {
      data: {
        as_of: today,
        balance: money(balanceMinor),
        spending_a_day: money(perDayMinor),
        days: Number(result.days),
        in_years_and_months: span,
        worked_out:
          balanceMinor <= 0
            ? `The balance is ${money(balanceMinor)}, so there is nothing to spend.`
            : `${money(balanceMinor)} ÷ ${money(perDayMinor)} a day ≈ ${result.days} days ≈ ${span}`,
        assumes: "The same spending every day, no income coming in and no other bills.",
        note: "Days are rounded down: the money runs out during the next day. Months are average months (365.25 ÷ 12 days).",
      },
      figures,
      dates: [today],
    }
  },
}
