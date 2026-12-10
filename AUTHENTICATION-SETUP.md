# EON Desktop Sign-In Setup

EON Desktop uses Discord OAuth through Supabase. The launcher starts a short-lived local HTTP callback listener on:

`http://127.0.0.1:54321/auth/callback`

The listener exchanges Supabase's PKCE authorization code for a session and then updates the EON window. Keep EON Launcher open while the browser sign-in is in progress. When the browser displays **You're signed in to EON**, close that browser tab and return to the launcher.

## Supabase configuration

In the Supabase project used by EON:

1. Open **Authentication → URL Configuration**.
2. Under **Redirect URLs**, add this exact URL:
   `http://127.0.0.1:54321/auth/callback`
3. Save the configuration.
4. Open **Authentication → Providers → Discord** and make sure Discord is enabled and its OAuth client ID and client secret are correct.
5. In the Discord Developer Portal, the OAuth redirect/callback URL must be Supabase's provider callback, not EON's localhost callback:
   `https://psliqrenbdbwhdymaddr.supabase.co/auth/v1/callback`

These two URLs have different jobs:
- Discord sends the browser back to Supabase.
- Supabase sends the completed PKCE flow back to the local EON callback.

The iOS redirect `eonlauncher://auth/callback` does not replace the Windows desktop redirect above.

## If EON still stays on the sign-in screen

- Do not close EON itself while the browser is authenticating.
- Confirm the browser's final URL begins with `http://127.0.0.1:54321/auth/callback`.
- If the browser says the redirect URL is not allowed, add the exact URL in Supabase's Redirect URLs list.
- If the browser shows a successful EON sign-in page but the app does not change screens, open the EON authentication diagnostics file from:
  `%APPDATA%\eon-launcher\auth-diagnostics.log`
  (The exact app-data folder can vary with the Windows user profile.)
- The diagnostics intentionally omit OAuth codes, access tokens, refresh tokens, and PKCE verifiers.

## Scope

A successful Discord sign-in creates an EON account session. It does not by itself mint an Epic/Fortnite exchange code or authenticate the legacy Fortnite client with Sirius. Those require a separate compatible game-authentication integration.
