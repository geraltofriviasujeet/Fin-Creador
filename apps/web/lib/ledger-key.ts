import "server-only"

// The web server's model-ledger key (migration 20261212150000_model_ledger_key.sql): sent with
// every Roma, UPI-categorising and web-lookup ledger call (server_* functions), so only this
// server can open, settle or release spend; a signed-in person calling those functions without
// it is refused (FC093). MODEL_LEDGER_KEY is a server-only env var (a Vercel secret), never
// NEXT_PUBLIC_; the database keeps only its SHA-256. Missing: the calls are refused, so Roma and
// statement categorising say they couldn't answer; nothing is charged.

export function modelLedgerKey(): string {
  return process.env.MODEL_LEDGER_KEY?.trim() ?? ""
}
