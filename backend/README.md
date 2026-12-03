# Eon 12.60 Backend — Foundation

This is an original Node.js backend foundation for Eon's community services. It currently provides:
- health/status endpoint
- Supabase access-token validation
- authenticated user identity
- persistent four-person party records
- a basic queue registry for future matchmaking integration
- safe loading and presence-checking of Eon's EOS product configuration

## Important status

This is **not yet a Fortnite game server** and it does **not** authenticate the Fortnite v12.60 client with EOS. The EOS values currently load from the backend's local environment and the health endpoint reports only whether configuration is present. No EOS SDK login, exchange-code handling, refresh-token flow, Fortnite session, gameplay protocol, Battle Royale, or playable matchmaking is implemented. A party or queue record is not a playable match. Do not advertise the service as playable until those components are implemented and tested with multiple clients.

Eon's EOS product credentials are not automatically Fortnite credentials. Their presence does not establish that the legacy Fortnite client will accept tokens from Eon's product.

## Requirements

- Windows 10/11 or another supported OS
- Node.js 22 or newer
- Your Supabase project URL and publishable/anon key
- Eon's EOS product identifiers and regenerated client secret (kept private)

## Run on Windows

1. Copy `.env.example` to a file named `.env` in this `backend` folder.
2. Fill in `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
3. The Eon EOS Product ID, Sandbox ID, Deployment ID, and Client ID are prefilled in `.env.example`.
4. Replace `PASTE_YOUR_REGENERATED_SECRET_HERE` in your local `.env` with the regenerated EOS Client Secret. **Never send it in chat, commit it to GitHub, or put it in the launcher/installer.**
5. Open PowerShell in this `backend` folder.
6. Run `npm.cmd start` (or `npm start` if PowerShell permits it).

The start script loads `.env` automatically using Node.js 22. The service listens on `127.0.0.1:3210` by default. Open http://127.0.0.1:3210/health to check it. The health response reports EOS configuration status only; it never returns the secret.

If you do not want to configure EOS yet, leave the EOS variables blank or leave the placeholder in place. The backend's existing Supabase, party, and queue foundation can still run.

To test from another computer on your home network, set `HOST=0.0.0.0` and use the Dell's LAN IP. Do not expose this development server directly to the public internet. Public hosting needs HTTPS, firewall rules, abuse protection, monitoring, and a hardened deployment.

## API

All `/v1` routes except `/health` require:
`Authorization: Bearer <Supabase access token>`

- `GET /health`
- `GET /v1/me`
- `POST /v1/parties`
- `GET /v1/parties/:partyId`
- `POST /v1/parties/:partyId/join`
- `POST /v1/parties/:partyId/leave`
- `POST /v1/matchmaking/queue` with JSON `{"mode":"solo"|"duo"|"squad"}`
- `GET /v1/matchmaking/status`
- `POST /v1/matchmaking/leave`

The matchmaking endpoint currently records queue membership only; it does not allocate or start a Fortnite match.
