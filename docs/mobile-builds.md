# Mobile test builds (EAS)

Installable FinCreador apps for testers: an Android APK to install directly, an Android
App Bundle (AAB) for Google Play closed testing, and an iOS build for TestFlight.
Sprint 13e. No public store release (that is Sprint 14).

## What the builds are

| Profile | Platform | Output | For |
|----|----|----|----|
| `preview` | Android | APK, internal distribution | Install from a link or QR code |
| `production` | Android | AAB | Google Play closed testing |
| `production` | iOS | Store build (IPA) | TestFlight |

- App ID `com.fincreador.app` on both platforms; app name FinCreador; URL scheme `fincreador`.
- Both profiles are release builds that talk to **production**, the production web app and
  Supabase project, so testers sign in with their web accounts. Expo Go stays on the dev
  project for development (see `docs/setup.md`).
- The design-system preview and Settings → Developer are left out of release builds
  (`__DEV__` is false; CI checks with `scripts/check-mobile-preview-excluded.mjs`).
- Build numbers are kept by EAS (`appVersionSource: remote`); `production` bumps them each build.
  `expo.version` in `apps/mobile/app.json` is the version testers see.

## Environment variables

The app reads only three values, all public (they are compiled into the app):

| Variable | Value for `preview` and `production` |
|----|----|
| `EXPO_PUBLIC_SUPABASE_URL` | Production Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Production publishable key (never a secret or service-role key; the app refuses one at start) |
| `EXPO_PUBLIC_WEB_URL` | Production web app address, no trailing slash |

Set them on expo.dev (project → Environment variables) in the **preview** and **production**
environments, visibility "Plain text". They are not in the repo. Nothing secret goes in the
app: the Play service-account key and Apple credentials live in EAS credentials only.

## Owner checklist

Run the `eas` commands from `apps/mobile`.

1. **Expo account.** Create one at expo.dev. Then `npm i -g eas-cli`, `eas login`,
   `eas init`. `eas init` adds `owner` and `extra.eas.projectId` to `app.json`: commit that.
2. **Env vars.** Add the three values above to the preview and production environments.
3. **Supabase (production project).** Authentication → URL Configuration → Redirect URLs:
   add `fincreador://auth/callback`. Google sign-in in the app uses the browser with PKCE
   through Supabase and the existing web Google client: no Android or iOS OAuth client and no
   SHA-1 needed. If the Google consent screen is still in "Testing", add testers as test users.
4. **First APK.** `eas build -p android --profile preview`. Let EAS generate the Android
   keystore (it keeps it; do not lose access to the Expo account).
5. **Install the APK.** Open the build page on expo.dev on the phone (or scan its QR code),
   download, allow "Install unknown apps" for the browser, install. Check: sign in with email,
   sign in with Google, add an expense, Roma answers.
6. **Testers (APK).** Send them the build page link; same install steps.
7. **Google Play.** Create a Play Console developer account (one-off fee). Create the app
   "FinCreador" (app, free). `eas build -p android --profile production`, download the AAB and
   upload this **first** one by hand to Testing → Closed testing (Play needs a manual first
   upload). Create a testers list (emails) and share the opt-in link. Complete the required
   App content forms (privacy policy link, data safety, ads: none, target audience).
8. **Later Android builds.** Create a Google Cloud service account with access to the Play
   app, add its JSON key to EAS (`eas credentials` → Android → Google Service Account), then
   `eas build -p android --profile production` and `eas submit -p android --latest`. It goes
   to the closed testing track as a draft: roll it out in Play Console.
9. **Apple (Shamanth).** In App Store Connect → Users and Access, invite you with the
   **Admin** role (EAS needs it to create the distribution certificate and profile), or he runs
   the first iOS build himself. Register the bundle ID `com.fincreador.app` and create the App
   Store Connect app "FinCreador". Send you the app's Apple ID (number) and the Team ID for
   PR 3's submit config.
10. **iOS build.** `eas build -p ios --profile production` (sign in with your Apple ID, pick
    Shamanth's team, let EAS manage credentials), then `eas submit -p ios --latest`.
11. **TestFlight.** Internal testers (people on the team, up to 100) get builds with no review.
    External testers (email or public link) need Beta App Review once per version: fill in the
    test information and a demo account (a test account, never a real person's data).

## Notes

- Free-tier EAS builds queue; a build can take a while to start.
- Every new build needs the env vars to already be set; changing them needs a new build.
- The app stays on Shamanth's Apple team for now; moving it later is an App Store transfer.
