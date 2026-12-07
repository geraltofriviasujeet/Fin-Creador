// Where sign-in returns to (14.6). Pure, so Vitest can test it.
//
// Release builds: OAuth (Google) returns only to fincreador://auth/callback, and email links
// (confirm, reset) open the web app's https address. Development only (__DEV__ in Expo Go): OAuth
// returns to exp://<dev server>/--/auth/callback, built by hand because a sideloaded Expo Go
// isn't detected by expo-linking, which would then return our scheme, which Expo Go can't open.

export const APP_OAUTH_REDIRECT = "fincreador://auth/callback";

export function oauthRedirectFor({ dev, expoGoHostUri }: { dev: boolean; expoGoHostUri?: string | null }): string {
  if (dev && expoGoHostUri) return `exp://${expoGoHostUri.replace(/\/+$/, "")}/--/auth/callback`;
  return APP_OAUTH_REDIRECT;
}

/** Release builds accept only an https web address (email links and the web routes). */
export const webUrlAllowed = (url: string, dev: boolean) => dev || url.startsWith("https://");
