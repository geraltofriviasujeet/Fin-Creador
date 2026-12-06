# iOS release (TestFlight)

App Store Connect app and Apple team are set in `apps/mobile/eas.json`
(`submit.production.ios`). Bundle ID: `com.fincreador.app`. The build number
increments remotely on every production build (`appVersionSource: remote`,
`autoIncrement: true`).

## First build

1. From `apps/mobile`: `eas build -p ios --profile production`.
2. The first run needs the Account Holder's Apple login, or an App Store
   Connect API key. Team members on an individual developer account cannot
   open Certificates, Identifiers & Profiles.
3. Let EAS create and manage the distribution certificate and provisioning
   profile.

## Submit

`eas submit -p ios --latest` uploads the latest build to TestFlight.

## Rules

- Never commit or paste Apple credentials or `.p8` keys. Give them to EAS
  only, through `eas credentials`.
- In App Store Connect → Pricing and Availability, exclude China mainland.

## Sign in with Apple (14.3): set up by hand

The iPhone app shows Apple's "Sign in with Apple" button above Google on the sign-in and
sign-up screens (iOS only; not on Android or the web). It uses the native Apple sheet and
Supabase's `signInWithIdToken`, so no Apple web OAuth (Services ID, return URL) is needed.
Deleting an Apple account happens only on the iPhone: the person signs in with Apple again,
and the web app's `POST /api/account/delete-apple` revokes their Apple tokens before deleting
the account. On the web, Apple accounts are told to delete from the iPhone.

Do these steps in order. Nothing secret goes in the repo or in `EXPO_PUBLIC_*` values.

1. **App ID capability** (Apple Developer → Certificates, Identifiers & Profiles →
   Identifiers → `com.fincreador.app`): tick **Sign in with Apple**, leave it as a primary
   App ID, Save. The next `eas build -p ios --profile production` regenerates the
   provisioning profile with the capability (`ios.usesAppleSignIn` is set in `app.json`).
2. **Apple key for token revoke** (same site → Keys → +): name it e.g. "FinCreador Sign in
   with Apple", tick **Sign in with Apple**, Configure → primary App ID
   `com.fincreador.app`, Save, Register, then **Download** the `.p8` file (Apple allows one
   download only; keep it in a password manager, never in the repo). Note the **Key ID**
   (10 characters) and the **Team ID** (top right of the developer site, 10 characters).
3. **Supabase, prod project** (Authentication → Sign In / Providers → Apple): enable Apple;
   **Client IDs**: `com.fincreador.app`. Leave the Secret Key (for OAuth) empty: the app
   uses the native flow only. Save.
4. **Supabase, dev project**: the same, with **Client IDs**
   `com.fincreador.app,host.exp.Exponent` (the second is Expo Go's bundle ID, so sign-in
   can be tried in Expo Go on an iPhone).
5. **Vercel, Production environment** (the TestFlight build talks to the production web
   app), server-only variables, never `NEXT_PUBLIC_`:

   | Variable | Value |
   | --- | --- |
   | `APPLE_TEAM_ID` | the Team ID from step 2 |
   | `APPLE_KEY_ID` | the Key ID from step 2 |
   | `APPLE_PRIVATE_KEY` | the whole `.p8` contents, including the BEGIN/END lines (multi-line paste, or one line with `\n`) |
   | `APPLE_CLIENT_ID` | `com.fincreador.app` (optional; this is the default) |

   Redeploy production afterwards. Add the same four to the Preview / Development
   environments only if a dev build pointed at the dev web app should delete Apple
   accounts. Without them, Apple-account deletion stops with "isn't available right now"
   and nothing is deleted.
6. Nothing to set on expo.dev or in `eas.json`: the three `EXPO_PUBLIC_*` values are
   unchanged.

### Testing notes

- Expo Go can test Apple **sign-in** against dev (step 4), but not Apple **account
  deletion**: Expo Go's codes are issued to `host.exp.Exponent`, which our key can't
  exchange. Test deletion on a TestFlight build.
- Apple gives the person's name only on their very first Apple sign-in for the app; it fills
  the profile's display name then. To repeat a first sign-in, remove FinCreador under iPhone
  Settings → Apple ID → Sign-In & Security → Sign in with Apple.
- After deletion, FinCreador no longer appears in that Apple ID list (the tokens were revoked).
