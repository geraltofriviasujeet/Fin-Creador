// Exact arithmetic for Roma's calculator (Sprint 14.8a). An expression is parsed by a small
// recursive-descent parser and evaluated as exact fractions of BigInts: never eval, never code,
// never binary floating point. Supported: numbers (with Indian or Western grouping, an optional
// ₹ / Rs / INR before them and lakh / crore after them), named operands ({fig:total_available},
// resolved by the caller), + − × ÷ (also - * /), a postfix % (x% is x/100), brackets and a
// leading minus. Results are rounded only at the end, by roundExact.

/** An exact value: n / d, with d > 0 and the fraction in lowest terms. */
export type Exact = { n: bigint; d: bigint };

export class CalcError extends Error {}

/** Limits that keep an expression small enough to check and to show. */
export const CALC_MAX_CHARS = 200;
const MAX_OPERANDS = 20;
const MAX_DEPTH = 12;

const gcd = (a: bigint, b: bigint): bigint => {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
};

export function exact(n: bigint, d: bigint = 1n): Exact {
  if (d === 0n) throw new CalcError("Division by zero.");
  const sign = d < 0n ? -1n : 1n;
  const g = gcd(n, d) || 1n;
  return { n: (sign * n) / g, d: (sign * d) / g };
}

export const addExact = (a: Exact, b: Exact) => exact(a.n * b.d + b.n * a.d, a.d * b.d);
export const subExact = (a: Exact, b: Exact) => exact(a.n * b.d - b.n * a.d, a.d * b.d);
export const mulExact = (a: Exact, b: Exact) => exact(a.n * b.n, a.d * b.d);
export function divExact(a: Exact, b: Exact): Exact {
  if (b.n === 0n) throw new CalcError("Division by zero.");
  return exact(a.n * b.d, a.d * b.n);
}

/** A plain decimal string ("306891", "350.5", "-2") as an exact value. */
export function decimalExact(text: string): Exact {
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m) throw new CalcError(`Not a number: ${text}`);
  const fraction = m[3] ?? "";
  const n = BigInt(`${m[2]}${fraction}`) * (m[1] ? -1n : 1n);
  return exact(n, 10n ** BigInt(fraction.length));
}

/** Minor units (paise) as an exact amount in whole currency units. */
export const minorExact = (minor: number, digits: number) => exact(BigInt(minor), 10n ** BigInt(digits));

export type RoundMode = "nearest" | "down" | "up";

/**
 * The value scaled by 10^decimals and rounded to a whole number: "nearest" rounds a half away
 * from zero, "down" and "up" toward and away from zero (so -2.5 "down" is -2).
 */
export function roundExact(value: Exact, decimals: number, mode: RoundMode = "nearest"): bigint {
  const scaled = value.n * 10n ** BigInt(decimals);
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const whole = abs / value.d;
  const rest = abs % value.d;
  let out = whole;
  if (rest !== 0n) {
    if (mode === "up") out = whole + 1n;
    else if (mode === "nearest" && rest * 2n >= value.d) out = whole + 1n;
  }
  return negative ? -out : out;
}

/** The value rounded to `decimals` places, as a plain decimal string. */
export function exactToDecimal(value: Exact, decimals = 2, mode: RoundMode = "nearest"): string {
  const r = roundExact(value, decimals, mode);
  const negative = r < 0n;
  const digits = (negative ? -r : r).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals > 0 ? digits.slice(-decimals).replace(/0+$/, "") : "";
  return `${negative && r !== 0n ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

/** An operand as written: a number (with the plain value the person would have typed) or a name. */
export type CalcOperand = { kind: "number"; written: string; value: string } | { kind: "name"; name: string };

type Token =
  | { t: "num"; written: string; value: Exact; plain: string }
  | { t: "name"; name: string }
  | { t: "op"; op: "+" | "-" | "*" | "/" }
  | { t: "pct" }
  | { t: "(" }
  | { t: ")" };

const SCALE: Record<string, bigint> = { lakh: 100_000n, lakhs: 100_000n, lac: 100_000n, lacs: 100_000n, crore: 10_000_000n, crores: 10_000_000n, cr: 10_000_000n };

function tokenize(source: string): Token[] {
  if (source.length > CALC_MAX_CHARS) throw new CalcError(`An expression can have up to ${CALC_MAX_CHARS} characters.`);
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const rest = source.slice(i);
    const space = /^\s+/.exec(rest);
    if (space) {
      i += space[0].length;
      continue;
    }
    const name = /^\{([a-z]+:[a-z0-9_]+)\}/.exec(rest);
    if (name) {
      tokens.push({ t: "name", name: name[1]! });
      i += name[0].length;
      continue;
    }
    // A currency sign or code before a number is only a label.
    const currency = /^(?:₹|rs\.?|inr)\s*/i.exec(rest);
    if (currency && /^\d/.test(rest.slice(currency[0].length))) {
      i += currency[0].length;
      continue;
    }
    const num = /^\d[\d,]*(?:\.\d+)?/.exec(rest);
    if (num) {
      const raw = num[0].replace(/,+$/, "");
      if (!/^\d{1,3}(?:,\d{2,3})*(?:\.\d+)?$|^\d+(?:\.\d+)?$/.test(raw)) throw new CalcError(`Not a number: ${raw}`);
      const plain = raw.replace(/,/g, "");
      let value = decimalExact(plain);
      let written = raw;
      i += raw.length;
      const scale = /^\s*(lakhs?|lacs?|crores?|cr)\b/i.exec(source.slice(i));
      if (scale) {
        value = mulExact(value, exact(SCALE[scale[1]!.toLowerCase()]!));
        written = `${raw} ${scale[1]}`;
        i += scale[0].length;
      }
      tokens.push({ t: "num", written, value, plain });
      continue;
    }
    const c = source[i]!;
    if (c === "+" || c === "-" || c === "−") tokens.push({ t: "op", op: c === "+" ? "+" : "-" });
    else if (c === "*" || c === "×") tokens.push({ t: "op", op: "*" });
    else if (c === "/" || c === "÷") tokens.push({ t: "op", op: "/" });
    else if (c === "%") tokens.push({ t: "pct" });
    else if (c === "(") tokens.push({ t: "(" });
    else if (c === ")") tokens.push({ t: ")" });
    else throw new CalcError(`"${c}" can't be used in a calculation.`);
    i++;
  }
  if (tokens.length === 0) throw new CalcError("The expression is empty.");
  if (tokens.filter((t) => t.t === "num" || t.t === "name").length > MAX_OPERANDS) throw new CalcError(`An expression can use up to ${MAX_OPERANDS} numbers.`);
  return tokens;
}

/** The operands an expression uses, in order (for checking where each number came from). */
export function calcOperands(source: string): CalcOperand[] {
  return tokenize(source).flatMap((t): CalcOperand[] =>
    t.t === "num" ? [{ kind: "number", written: t.written, value: exactToDecimal(t.value, 6) }] : t.t === "name" ? [{ kind: "name", name: t.name }] : [],
  );
}

/**
 * Evaluates an expression exactly. `resolve` gives each named operand's value (it throws a
 * CalcError for a name it doesn't know).
 *   expr   := term (("+" | "-") term)*
 *   term   := unary (("*" | "/") unary)*
 *   unary  := "-" unary | postfix
 *   postfix:= atom "%"*
 *   atom   := number | name | "(" expr ")"
 */
export function evaluateExpression(source: string, resolve: (name: string) => Exact): Exact {
  const tokens = tokenize(source);
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (op: string) => {
    const t = peek();
    return t?.t === "op" && t.op === op;
  };

  function expr(depth: number): Exact {
    if (depth > MAX_DEPTH) throw new CalcError("The expression has too many brackets.");
    let value = term(depth);
    while (isOp("+") || isOp("-")) {
      const op = (tokens[pos++] as { op: string }).op;
      const right = term(depth);
      value = op === "+" ? addExact(value, right) : subExact(value, right);
    }
    return value;
  }
  function term(depth: number): Exact {
    let value = unary(depth);
    while (isOp("*") || isOp("/")) {
      const op = (tokens[pos++] as { op: string }).op;
      const right = unary(depth);
      value = op === "*" ? mulExact(value, right) : divExact(value, right);
    }
    return value;
  }
  function unary(depth: number): Exact {
    if (isOp("-")) {
      pos++;
      const v = unary(depth + 1);
      return exact(-v.n, v.d);
    }
    if (isOp("+")) {
      pos++;
      return unary(depth + 1);
    }
    let value = atom(depth);
    while (peek()?.t === "pct") {
      pos++;
      value = divExact(value, exact(100n));
    }
    return value;
  }
  function atom(depth: number): Exact {
    const t = tokens[pos++];
    if (!t) throw new CalcError("The expression ends too soon.");
    if (t.t === "num") return t.value;
    if (t.t === "name") return resolve(t.name);
    if (t.t === "(") {
      const value = expr(depth + 1);
      if (tokens[pos++]?.t !== ")") throw new CalcError("A bracket isn't closed.");
      return value;
    }
    throw new CalcError("The expression isn't complete.");
  }

  const value = expr(0);
  if (pos !== tokens.length) throw new CalcError("The expression has something extra at the end.");
  return value;
}

/** Days in an average month (365.25 / 12), for a runway in months and years. */
const DAYS_PER_MONTH = exact(1461n, 48n);

export type RunwayPer = "day" | "week" | "month";

export type Runway = {
  /** Spending a day, exact. */
  perDay: Exact;
  /** Whole days the balance lasts (rounded down). */
  days: bigint;
  /** The same as whole years and months (rounded down, average months of 365.25 / 12 days). */
  years: bigint;
  months: bigint;
};

/**
 * How long a balance lasts at a steady spend (14.8a): balance ÷ spend a day, in whole days
 * (rounded down: the money runs out during the next day), then in years and months. A balance
 * of zero or less lasts 0 days. Spending must be above zero.
 */
export function runway(balance: Exact, spend: Exact, per: RunwayPer): Runway {
  if (spend.n <= 0n) throw new CalcError("The spending must be more than zero.");
  const perDay = per === "day" ? spend : per === "week" ? divExact(spend, exact(7n)) : divExact(spend, DAYS_PER_MONTH);
  if (balance.n <= 0n) return { perDay, days: 0n, years: 0n, months: 0n };
  const daysExact = divExact(balance, perDay);
  const days = roundExact(daysExact, 0, "down");
  const totalMonths = roundExact(divExact(daysExact, DAYS_PER_MONTH), 0, "down");
  return { perDay, days, years: totalMonths / 12n, months: totalMonths % 12n };
}
