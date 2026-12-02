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
