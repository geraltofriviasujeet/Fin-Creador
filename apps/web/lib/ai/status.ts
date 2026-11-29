import type { RomaLookupsLeft, RomaStatus } from "@fin-creador/schemas"

// GET /api/ai/status (Sprint 13d PR 3): what the phone needs before it shows Roma's chat. The
// person's opt-in, the server's switch and web lookups left, all read as the signed-in user
// (RLS). Framework-free so it is tested (status.test.ts); the route supplies the reads.

export type RomaStatusDeps = {
  /** The server's LLM switch is on (readLlmConfig). */
  llmOn: boolean
  /** The server's web-lookup switch is on (readSearchConfig). */
  searchOn: boolean
  /** profiles.roma_enabled for the caller; null when it can't be read. */
  loadEnabled: () => Promise<boolean | null>
  /** loadRomaLookupsLeft for the caller. */
  loadLookups: (searchOn: boolean) => Promise<RomaLookupsLeft | null>
}

/** The body to send, or null when the profile can't be read (the route answers 500). */
export async function romaStatus(deps: RomaStatusDeps): Promise<RomaStatus | null> {
  const enabled = await deps.loadEnabled()
  if (enabled === null) return null
  // Lookups are only counted for someone who can ask; otherwise nothing more is read.
  const lookups = enabled && deps.llmOn ? await deps.loadLookups(deps.searchOn).catch(() => null) : deps.searchOn ? null : { outcome: "disabled" as const, credits: 0, limitedBy: null }
  return { status: "ok", enabled, available: deps.llmOn, lookups }
}
