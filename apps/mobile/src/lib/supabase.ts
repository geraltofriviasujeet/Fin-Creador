import "./crypto-polyfill"; // must run before supabase-js generates PKCE values
import { type Database, readSessionLocally, withFailureLog, withReadRetry } from "@fin-creador/api";
import { type SupabaseClient, createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";
import { APP_PLATFORM, APP_VERSION } from "./app-info";
import { withWriteNotes } from "./data-changed";
import { getPublicEnv } from "./env";
import { sessionStorage } from "./session-storage";

// One client for the app, publishable key only; RLS protects every row.

let client: SupabaseClient<Database> | undefined;

export function getSupabase(): SupabaseClient<Database> {
  if (client) return client;
  const env = getPublicEnv();
  const created = createClient<Database>(env.supabaseUrl, env.supabasePublishableKey, {
    auth: {
      storage: sessionStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false, // no URL bar on native; OAuth codes are exchanged explicitly
      flowType: "pkce",
    },
    // A read that hits a gateway timeout is retried once (never a write); a failed write,
    // sign-in or sign-up, or a function read that still fails, is logged as its code only
    // (14.0e, client_errors); a successful write tells Home to reload (data-changed.ts).
    global: {
      fetch: withWriteNotes(withFailureLog(withReadRetry((input, init) => fetch(input, init)), { platform: APP_PLATFORM, appVersion: APP_VERSION })),
    },
  });
  // The session is on this phone: reads take the user id from it (RLS still checks the token).
  readSessionLocally(created);
  // Refresh tokens only while the app is in the foreground.
  AppState.addEventListener("change", (state) => {
    if (state === "active") void created.auth.startAutoRefresh();
    else void created.auth.stopAutoRefresh();
  });
  client = created;
  return created;
}
