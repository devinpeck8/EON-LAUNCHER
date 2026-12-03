# Eon 12.60 Backend — Foundation

This is an original Node.js backend foundation for Eon's community services. It currently provides:
- health/status endpoint
- Supabase access-token validation
- authenticated user identity
- persistent four-person party records
- a basic queue registry for future matchmaking integration

## Important status

This is **not yet a Fortnite game server**. It does not implement the Fortnite v12.60 network protocol, gameplay simulation, Battle Royale, dedicated match hosting, or the client-side version handshake. A party or queue record is not a playable match. Those components require separate protocol research, implementation, and multi-client testing. Do not advertise the service as playable until those tests pass.

## Requirements

- Windows 10/11 or another supported OS
- Node.js 22 or newer
- Your Supabase project URL and publishable/anon key

## Run on Windows

1. Copy `.env.example` to `.env`.
2. Fill in `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
3. Open PowerShell in this `backend` folder.
4. Run `npm start`.

The service listens on `127.0.0.1:3210` by default. Open http://127.0.0.1:3210/health to check it.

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
