# EON Launcher — rebuild

This branch is the clean rebuild workspace. The existing `main` branch is preserved.

## Configuration

Launcher defaults are being moved into `eon.config.json`:

- Fortnite target: v12.41 / CL 12905909
- Game executable: relative to the imported game root
- Sirius HTTP backend: configured separately from EON account/profile API
- Discord OAuth callback: local loopback callback

The configuration does **not** provide or forge Epic authentication. Discord is used for EON account identity. Any game authentication and backend integration must use the supported authentication flow for the selected game/backend.

## Development

```powershell
npm install
npm start
npm test
npm run build
```

## Rebuild stages

1. Config-driven launcher and diagnostics
2. Custom login screen and persistent Discord profile
3. Main dashboard with bottom-left Discord avatar/name
4. Game library and supported launch integration
5. Backend/profile integration and automated tests
6. Branding assets and Windows installer

Do not commit OAuth client secrets, refresh tokens, cookies, or private keys. Supabase publishable keys may be public; service-role keys must remain server-side.
