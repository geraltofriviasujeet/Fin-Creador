import type { Lending } from "./load"

/** A demo lending for unit tests (not exported from the package): Rahul, ₹5,000 from HDFC Savings. */
export const lending = (over: Partial<Lending> = {}): Lending => ({
  id: "rahul",
  accountId: "rahul-lent",
  person: "Rahul",
  note: null,
  currency: "INR",
  lentMinor: 5_000_00,
  lentOn: "2026-11-20",
  fromAccountId: "hdfc",
  fromAccountName: "HDFC Savings",
  expectedOn: "2026-12-15",
  receivedMinor: 0,
  writtenOffMinor: 0,
  writtenOffOn: null,
  writeOffEventId: null,
  owedMinor: 5_000_00,
  status: "open",
  receipts: [],
  ...over,
})
