# Eon Launcher

Eon Launcher is an Electron-based Windows launcher shell. The repository includes one GitHub Actions workflow that builds a Windows NSIS `.exe` installer.

## Build the Windows installer

1. Open the repository's **Actions** tab.
2. Select **Build Eon Launcher for Windows**.
3. Select **Run workflow** and confirm **Run workflow**.
4. When the run completes, open it and download the `Eon-Launcher-Windows-Installer` artifact. The ZIP contains the setup EXE.

The same workflow runs on pushes to `main`. To publish the installer in **Releases**, create and push a version tag, for example:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The workflow attaches the EXE to that GitHub Release.

## Current scope

This first build is the desktop launcher shell and packaging pipeline. It is **not yet** the public Discord sign-in / owner approval system and it does not download or launch Fortnite builds yet. Those features require a deployed HTTPS authentication service and your own Discord Developer Portal application.

Do not commit Discord client secrets, bot tokens, or other credentials. Store server credentials in the hosting provider's environment variables. A desktop application must never contain a Discord client secret or bot token.

## Local development

Requires Node.js and npm:

```bash
npm install
npm start
npm run build
```

The Windows installer is generated in `dist/`.

## Build target

The current workflow creates a Windows NSIS setup `.exe`. It does not create an MSI.
