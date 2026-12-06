# Eon Launcher

Eon Launcher is a multi-platform project. The existing Electron Windows launcher and its Windows installer workflow remain at the repository root. The iPhone/iPad application is maintained separately under `apps/ios` but shares this repository and the original Eon branding.

## Platforms

- **Windows:** Electron desktop launcher. The automatic **Build Eon Launcher V2 (Windows EXE)** workflow builds and uploads the installer; **Build Eon Launcher Desktop (Manual)** is a manual fallback build.
- **iOS / iPadOS:** Expo + React Native app in `apps/ios`. It is a standalone mobile app and does not require the Windows launcher to be running.
- **Xbox:** Not implemented. Xbox will need its own supported app implementation and Microsoft developer/distribution access.

## Build Windows

Keep using the existing root-level commands:

```bash
npm install
npm start
npm run build
```

The Windows build uses Node.js 24 and current GitHub Actions v7 checkout, setup-node, and artifact actions. The installer build does not replace Fortnite/Easy Anti-Cheat authentication or guarantee that a legacy game client will pass its own anti-cheat checks.

## Build iOS / iPadOS

Requirements: Node.js 22+, npm, an Expo account, and Apple signing credentials for device/App Store builds.

```powershell
cd apps/ios
npm.cmd install
npx.cmd eas-cli login
npx.cmd eas-cli build:configure
```

For an internal device-test IPA:

```powershell
npx.cmd eas-cli build --platform ios --profile preview
```

For an App Store Connect IPA:

```powershell
npx.cmd eas-cli build --platform ios --profile production
```

EAS builds in the cloud; a Mac is not required for the cloud build. Apple Developer Program membership and signing/provisioning are required for a real-device distribution build. An internal ad hoc build also requires registering the target iPhone/iPad device with Apple provisioning. The EAS build must complete successfully before an IPA download is available.

## Important game compatibility note

The iOS launcher UI can run independently on iPhone and iPad. A Windows Fortnite `.exe` cannot run on iOS. Running a game on iOS requires a compatible iOS game client and a distribution method permitted by Apple and the game rights holder. The mobile launcher currently presents build information only; game authentication, downloads, and native game launching are not implemented.

## Security

Never commit private OAuth client secrets, bot tokens, Apple credentials, or signing certificates to this repository. Keep secrets in the appropriate provider's secure credential storage.
