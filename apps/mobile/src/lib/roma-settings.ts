import { getSupabase } from "./supabase";

// Roma's switch and the descriptions consent on the phone (13d PR 5): the same columns, rules
// and messages as the web's Settings actions (apps/web/app/(app)/settings/actions.ts), straight
// to Supabase as the signed-in user, so RLS limits the row to their own. The database's
// profiles_roma_consent trigger stamps the consent with the server's time, refuses it while
// Roma is off, and clears it when Roma is turned off.

export type RomaSettings = { enabled: boolean; descriptionsOkAt: string | null; timeZone: string };

export type RomaSettingResult = { ok: true; message: string; settings: RomaSettings } | { ok: false; message: string };

const FAILED = "We couldn’t change this setting. Please try again.";
const COLUMNS = "roma_enabled, roma_descriptions_ok_at, time_zone";

type Row = { roma_enabled: boolean; roma_descriptions_ok_at: string | null; time_zone: string };
const settingsOf = (r: Row): RomaSettings => ({ enabled: r.roma_enabled, descriptionsOkAt: r.roma_descriptions_ok_at, timeZone: r.time_zone });

/** The person's Roma settings; null when they can't be read. */
export async function loadRomaSettings(): Promise<RomaSettings | null> {
  const supabase = getSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data, error } = await supabase.from("profiles").select(COLUMNS).eq("id", auth.user.id).maybeSingle();
  return error || !data ? null : settingsOf(data);
}

async function update(values: { roma_enabled?: boolean; roma_descriptions_ok_at?: string | null }): Promise<RomaSettings | null> {
  const supabase = getSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data, error } = await supabase.from("profiles").update(values).eq("id", auth.user.id).select(COLUMNS).maybeSingle();
  return error || !data ? null : settingsOf(data);
}

/** Roma on or off; turning her off also withdraws the descriptions consent (in the database). */
export async function setRomaEnabled(enabled: boolean): Promise<RomaSettingResult> {
  const settings = await update({ roma_enabled: enabled }).catch(() => null);
  if (!settings || settings.enabled !== enabled) return { ok: false, message: FAILED };
  return { ok: true, message: enabled ? "Roma is on." : "Roma is off.", settings };
}

/** Allow or withdraw transaction descriptions; allowing sends any time, the database stores its own. */
export async function setRomaDescriptions(allowed: boolean): Promise<RomaSettingResult> {
  const settings = await update({ roma_descriptions_ok_at: allowed ? new Date().toISOString() : null }).catch(() => null);
  if (!settings || (settings.descriptionsOkAt !== null) !== allowed) return { ok: false, message: FAILED };
  return { ok: true, message: allowed ? "Roma may send descriptions." : "Roma won’t send descriptions.", settings };
}
