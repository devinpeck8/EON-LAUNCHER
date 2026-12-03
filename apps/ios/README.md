# Eon Launcher — iOS / iPadOS

This is the iPhone and iPad app project inside the main Eon Launcher repository. It uses the original Eon logo and runs independently from the Windows desktop launcher.

## Install and run

```powershell
npm.cmd install
npx.cmd expo start
```

Scan the QR code with Expo Go on an iPhone or iPad on the same network. Expo Go is for development preview; it is not the final installable IPA.

## Build an IPA with EAS

Sign in to Expo and configure the project:

```powershell
npx.cmd eas-cli login
npx.cmd eas-cli build:configure
```

Internal device test IPA:

```powershell
npx.cmd eas-cli build --platform ios --profile preview
```

App Store Connect IPA:

```powershell
npx.cmd eas-cli build --platform ios --profile production
```

The build runs on Expo's cloud build service, so a Mac is not required. Apple Developer Program membership and valid signing/provisioning are required. Internal ad hoc builds require the iPhone/iPad UDID to be registered. The completed IPA is provided by the EAS build page.

## Current app scope

The app currently contains the Eon welcome screen and dashboard preview, with a Chapter 2 Season 2 v12.60 information card. Discord authentication, account persistence, a live build catalogue, downloads, and game launching still need implementation. A Windows game executable cannot run on iOS.
