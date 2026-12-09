#!/usr/bin/env node
// Sends one Roma eval run (the JSON roma-eval.live.test.ts wrote) to roma_eval_record, the
// narrow write path for eval runs (migration 20261212130000_roma_eval_runs.sql). Uses the
// project's public URL and publishable key plus ROMA_EVAL_SECRET, which only that function
// accepts; never the service-role key. Prints the stored run id, never the secret.
//
//   ROMA_EVAL_SUPABASE_URL=... ROMA_EVAL_SUPABASE_PUBLISHABLE_KEY=... ROMA_EVAL_SECRET=... \
//     node scripts/roma-eval-upload.mjs roma-eval-run.json

import { readFileSync } from "node:fs"

const [file] = process.argv.slice(2)
const url = process.env.ROMA_EVAL_SUPABASE_URL?.trim()
const key = process.env.ROMA_EVAL_SUPABASE_PUBLISHABLE_KEY?.trim()
const secret = process.env.ROMA_EVAL_SECRET?.trim()

if (!file) {
  console.error("Usage: node scripts/roma-eval-upload.mjs <run.json>")
  process.exit(2)
}
if (!url || !key || !secret) {
  console.log("Roma eval upload skipped: ROMA_EVAL_SUPABASE_URL, ROMA_EVAL_SUPABASE_PUBLISHABLE_KEY or ROMA_EVAL_SECRET is not set.")
  process.exit(0)
}
if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url.replace(/\/$/, ""))) {
  console.error("ROMA_EVAL_SUPABASE_URL must be the project's https URL.")
  process.exit(2)
}

const run = JSON.parse(readFileSync(file, "utf8"))
const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/roma_eval_record`, {
  method: "POST",
  headers: { apikey: key, "Content-Type": "application/json" },
  body: JSON.stringify({ p_secret: secret, p_run: run }),
})
const body = await response.json().catch(() => null)
if (!response.ok) {
  // The error code and message only (FC091 not allowed, FC092 invalid or too many runs today).
  console.error(`Roma eval upload failed: ${response.status} ${body?.code ?? ""} ${body?.message ?? ""}`)
  process.exit(1)
}
console.log(`Roma eval run stored: ${body}`)
