// Exact decimal strings for Roma's web figures and plans (Sprint 10.8; shared with the phone in
// 13d PR 6): worked with as integers (BigInt) at a shared scale, never floating point.

const scaleOf = (a: string) => (a.split(".")[1] ?? "").length

function toBig(a: string, scale: number): bigint {
  const [whole = "0", fraction = ""] = a.split(".")
  return BigInt(whole + fraction.padEnd(scale, "0"))
}

export function compareDecimals(a: string, b: string): number {
  const scale = Math.max(scaleOf(a), scaleOf(b))
  const x = toBig(a, scale)
  const y = toBig(b, scale)
  return x < y ? -1 : x > y ? 1 : 0
}

/** A decimal amount in minor units (`digits` of them), rounded up when it has more: a total is never understated. */
export function decimalToMinor(amount: string, digits: number): number {
  const [whole = "0", fraction = ""] = amount.split(".")
  let minor = BigInt(whole + fraction.slice(0, digits).padEnd(digits, "0"))
  if (/[1-9]/.test(fraction.slice(digits))) minor += 1n
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Amount too large")
  return Number(minor)
}
