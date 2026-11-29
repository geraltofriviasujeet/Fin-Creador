import type { RomaCallDeps } from "./roma-client";
import { getPublicEnv } from "./env";
import { getSupabase } from "./supabase";

/** The phone's Roma calls go to the web app with this session's access token (13d PR 3). */
export function romaDeps(): RomaCallDeps {
  const supabase = getSupabase();
  return {
    baseUrl: getPublicEnv().webUrl,
    fetch: (input, init) => fetch(input, init),
    accessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
    refresh: async () => {
      const { data, error } = await supabase.auth.refreshSession();
      return error ? null : (data.session?.access_token ?? null);
    },
  };
}

/** A page of the web app, for what the phone doesn't do yet. */
export function romaWebUrl(path: string): string {
  return `${getPublicEnv().webUrl}${path}`;
}
