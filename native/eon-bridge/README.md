# EON Native Bridge

A small Windows x64 native DLL with a stable C ABI for EON Launcher.

## Build

The GitHub Actions workflow **Build EON Native Bridge** configures this project
with Visual Studio and publishes the compiled `EONAuthBridge.dll` as an artifact.

To build locally from a Visual Studio Developer PowerShell:

```powershell
cmake -S native/eon-bridge -B native/eon-bridge/build -A x64
cmake --build native/eon-bridge/build --config Release
```

The DLL is written to `native/eon-bridge/build/out/EONAuthBridge.dll`.

## Exported interface

- `EonBridge_GetVersion()`
- `EonBridge_GetCapabilities()`
- `EonBridge_Initialize()`

This initial scaffold is intentionally limited to version and capability
reporting. It does not inject into Fortnite, bypass Epic authentication, create
game credentials, or modify another process. Those functions require the
specific authorized integration contract and server-side authentication
protocol. Never pass a Supabase/Discord session token to the game as though it
were an Epic game credential.
