import { fetch as expoFetch } from "expo/fetch";
import type { RomaCallDeps } from "./roma-client";
import { getPublicEnv } from "./env";
import { getSupabase } from "./supabase";

/** The phone's Roma calls go to the web app with this session's access token (13d PR 3). */
export function romaDeps(): RomaCallDeps {
  const supabase = getSupabase();
  return {
    baseUrl: getPublicEnv().webUrl,
    fetch: (input, init) => fetch(input, init),
    // expo/fetch reads a response body as it arrives, for Roma's streamed answer (14.8a).
    streamFetch: expoFetch as unknown as typeof fetch,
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
