const { app, BrowserWindow, shell, ipcMain, dialog, safeStorage } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { createClient } = require("@supabase/supabase-js");

const SUPABASE_URL = "https://psliqrenbdbwhdymaddr.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_mkm2AnvBv7gs0qj75SaLrA_ookWnBZV";
const CALLBACK_URL = "eonlauncher://auth/callback";
const GAME_VERSION = "12.41";
const GAME_BUILD = "12905909";
const GAME_BUILD_LABEL = "Fortnite Chapter 2 Season 2 v12.41";
const BUILD_DOWNLOAD_URL = "https://dl.fortforge.co.uk/t/6e3109652dcea73e05ca454af47f7e2023e4d5c3d8410845";
const BACKEND_URL = "http://192.168.86.119:5555";
const EON_PROFILE_API_URL = process.env.EON_PROFILE_API_URL || "http://192.168.86.119:3210";

const authStorage = new Map();
const authStorageFile = path.join(app.getPath("userData"), "supabase-auth.enc");

async function loadAuthStorage() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return;
    const encrypted = await fs.promises.readFile(authStorageFile);
    const entries = JSON.parse(safeStorage.decryptString(encrypted));
    if (Array.isArray(entries)) {
      for (const [key, value] of entries) if (typeof key === "string" && typeof value === "string") authStorage.set(key, value);
    }
  } catch {}
}

async function persistAuthStorage() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return;
    const encrypted = safeStorage.encryptString(JSON.stringify([...authStorage.entries()]));
    await fs.promises.mkdir(path.dirname(authStorageFile), { recursive: true });
    await fs.promises.writeFile(authStorageFile, encrypted);
  } catch (error) {
    console.error("[Eon auth] Could not persist encrypted session:", error.message);
  }
}
let supabase;

function initializeSupabase() {
  supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      flowType: "pkce",
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      storage: {
        getItem: async (key) => authStorage.get(key) ?? null,
        setItem: async (key, value) => { authStorage.set(key, value); await persistAuthStorage(); },
        removeItem: async (key) => { authStorage.delete(key); await persistAuthStorage(); }
      }
    }
  });
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_IN" && session?.user) {
      sendAuth({ status: "signed_in", user: {
        id: session.user.id,
        email: session.user.email || null,
        metadata: session.user.user_metadata || {}
      } });
    } else if (event === "SIGNED_OUT") {
      sendAuth({ status: "signed_out" });
    }
  });
}

let mainWindow;
let activeDownload = false;
let pendingOAuthUrl = null;
const importedBuildFile = path.join(app.getPath("userData"), "imported-build.json");
const buildLibraryFile = path.join(app.getPath("userData"), "build-library.json");

const launchLogFile = path.join(app.getPath("userData"), "launch-diagnostics.log");

function writeLaunchLog(event, details = {}) {
  const entry = { time: new Date().toISOString(), event, ...details };
  try {
    fs.mkdirSync(path.dirname(launchLogFile), { recursive: true });
    fs.appendFileSync(launchLogFile, JSON.stringify(entry) + "\n", "utf8");
  } catch (error) {
    console.error("[EON launch diagnostics] Could not write log:", error.message);
  }
}


function findFortniteExecutable(root) {
  const filename = "FortniteClient-Win64-Shipping.exe";
  const expected = path.join(root, "FortniteGame", "Binaries", "Win64", filename);
  if (fs.existsSync(expected) && fs.statSync(expected).isFile()) return expected;
  const direct = path.join(root, filename);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  let visited = 0;
  const queue = [{ dir: root, depth: 0 }];
  while (queue.length && visited < 2500) {
    const current = queue.shift();
    if (current.depth > 5) continue;
    let entries;
    try { entries = fs.readdirSync(current.dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      visited++;
      if (visited >= 2500) break;
      const full = path.join(current.dir, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === filename.toLowerCase()) return full;
      if (entry.isDirectory() && current.depth < 5 && ![".git", "node_modules", "$recycle.bin"].includes(entry.name.toLowerCase())) queue.push({ dir: full, depth: current.depth + 1 });
    }
  }
  return null;
}

function readImportedBuild() {
  try {
    const saved = JSON.parse(fs.readFileSync(importedBuildFile, "utf8"));
    if (saved && saved.build === GAME_BUILD_LABEL && saved.executable &&
        path.basename(saved.executable).toLowerCase() === "fortniteclient-win64-shipping.exe" &&
        fs.existsSync(saved.executable)) return saved;
  } catch {}
  return null;
}

let pendingAuthState = null;
const authLogFile = path.join(app.getPath("userData"), "auth-diagnostics.log");

function writeAuthLog(event, details = {}) {
  // Never write authorization codes, access tokens, refresh tokens, or PKCE verifiers.
  const entry = { time: new Date().toISOString(), event, ...details };
  try {
    fs.mkdirSync(path.dirname(authLogFile), { recursive: true });
    fs.appendFileSync(authLogFile, JSON.stringify(entry) + "\n", "utf8");
  } catch (error) {
    console.error("[EON auth diagnostics] Could not write log:", error.message);
  }
}

function sendAuth(payload) {
  pendingAuthState = payload;
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
    mainWindow.webContents.send("auth:state", payload);
    pendingAuthState = null;
  }
}

function sendBuildProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("build:progress", payload);
}

async function handleOAuthDeepLink(rawUrl) {
  if (!supabase) {
    pendingOAuthUrl = rawUrl;
    writeAuthLog("callback_queued_until_auth_ready");
    return;
  }

  let callback;
  try {
    // Windows may pass a quoted command-line argument; trim quotes without
    // changing the callback query or exposing its one-time credentials.
    const candidate = String(rawUrl || "").trim().replace(/^["']|["']$/g, "");
    callback = new URL(candidate);
  } catch {
    writeAuthLog("callback_invalid_url");
    sendAuth({ status: "error", message: "EON received an invalid Discord return link. Please try signing in again." });
    return;
  }

  if (callback.protocol !== "eonlauncher:" || callback.hostname !== "auth" ||
      callback.pathname.replace(/\/$/, "") !== "/callback") {
    writeAuthLog("callback_invalid_route", { protocol: callback.protocol, host: callback.hostname, path: callback.pathname });
    return;
  }

  const query = callback.searchParams;
  const fragment = new URLSearchParams(callback.hash.replace(/^#/, ""));
  const errorDescription = query.get("error_description") || query.get("error") ||
    fragment.get("error_description") || fragment.get("error");
  if (errorDescription) {
    writeAuthLog("oauth_provider_error", { message: errorDescription });
    sendAuth({ status: "error", message: errorDescription });
    return;
  }

  // Match the iOS app's Supabase PKCE flow exactly. Both platforms use
  // eonlauncher://auth/callback; the one-time code is exchanged by this
  // same Supabase client, which owns the PKCE verifier created at login.
  const code = query.get("code") || fragment.get("code");
  const accessToken = fragment.get("access_token") || query.get("access_token");
  const refreshToken = fragment.get("refresh_token") || query.get("refresh_token");
  const verifierEntry = [...authStorage.entries()].find(([key]) => key.includes("code-verifier"));
  writeAuthLog("callback_received", {
    scheme: callback.protocol,
    flow: "pkce",
    hasCode: Boolean(code),
    hasAccessToken: Boolean(accessToken),
    hasRefreshToken: Boolean(refreshToken),
    hasStoredPkceVerifier: Boolean(verifierEntry)
  });

  try {
    let authResult;
    if (code) {
      if (!verifierEntry) {
        throw new Error("The PKCE verifier is missing. Keep EON open while Discord opens and returns to the same EON installation, then try again.");
      }
      authResult = await supabase.auth.exchangeCodeForSession(code);
    } else if (accessToken && refreshToken) {
      // Accept an implicit response only as a compatibility fallback; normal
      // Windows and iOS sign-in uses the PKCE authorization-code exchange.
      authResult = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken
      });
    } else {
      writeAuthLog("callback_missing_credentials", {
        queryKeys: [...query.keys()],
        fragmentKeys: [...fragment.keys()]
      });
      throw new Error("Supabase returned to EON without an authorization code. Check that eonlauncher://auth/callback is allowed in Supabase Redirect URLs.");
    }
    if (authResult?.error) throw authResult.error;
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    const session = sessionData.session || authResult?.data?.session;
    if (!session?.access_token || !session.user?.id) {
      throw new Error("Discord authorized the request, but Supabase did not create a signed-in session.");
    }

    await persistAuthStorage();
    const user = {
      id: session.user.id,
      email: session.user.email || null,
      metadata: session.user.user_metadata || {}
    };
    writeAuthLog("session_established", {
      userId: user.id,
      provider: session.user.app_metadata?.provider || "unknown"
    });
    sendAuth({ status: "signed_in", user });
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  } catch (error) {
    const message = error?.message || "Unknown Supabase session exchange error";
    writeAuthLog("session_exchange_failed", { message });
    sendAuth({ status: "error", message: "Discord returned to EON, but sign-in could not be completed: " + message });
  }
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100, height: 720, minWidth: 850, minHeight: 560,
    backgroundColor: "#100d19", title: "Eon Launcher", autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  mainWindow.loadFile(path.join(__dirname, "index.html"));
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("did-finish-load", async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) writeAuthLog("startup_session_check_failed", { message: error.message });
    if (data?.session?.user) {
      sendAuth({ status: "signed_in", user: {
        id: data.session.user.id,
        email: data.session.user.email || null,
        metadata: data.session.user.user_metadata || {}
      } });
    } else if (pendingAuthState) {
      const queuedState = pendingAuthState;
      mainWindow.webContents.send("auth:state", queuedState);
      pendingAuthState = null;
    } else {
      sendAuth({ status: "signed_out" });
    }
  });
}

function safeFilenameFromHeader(value) {
  if (!value) return null;
  const utf8 = value.match(/filename\*=UTF-8''([^;]+)/i);
  const plain = value.match(/filename="?([^";]+)"?/i);
  let name = utf8 ? decodeURIComponent(utf8[1]) : (plain ? plain[1] : null);
  if (!name) return null;
  name = path.basename(name).replace(/[<>:"|?*]/g, "_").slice(0, 180);
  return name || null;
}

function readBuildLibrary() {
  try {
    const data = JSON.parse(fs.readFileSync(buildLibraryFile, "utf8"));
    if (Array.isArray(data.builds)) return data;
  } catch {}
  const legacy = readImportedBuild();
  return { selectedId: legacy ? legacy.id || legacy.executable : null, builds: legacy ? [{ ...legacy, id: legacy.id || legacy.executable, name: path.basename(legacy.folder) || GAME_BUILD_LABEL }] : [] };
}
function writeBuildLibrary(library) {
  fs.mkdirSync(path.dirname(buildLibraryFile), { recursive: true });
  fs.writeFileSync(buildLibraryFile, JSON.stringify(library, null, 2), "utf8");
}
function normalizeBuildRoot(selectedPath, executable) {
  const executableDir = path.dirname(executable);
  const parts = path.normalize(executableDir).split(path.sep);
  const tail = parts.slice(-3).map((part) => part.toLowerCase());
  if (tail[0] === "fortnitegame" && tail[1] === "binaries" && tail[2] === "win64") {
    return path.resolve(executableDir, "..", "..", "..");
  }
  return fs.statSync(selectedPath).isDirectory() ? path.resolve(selectedPath) : executableDir;
}
function saveSelectedBuild(build) {
  fs.writeFileSync(importedBuildFile, JSON.stringify(build, null, 2), "utf8");
}
ipcMain.handle("build:get-imported", async () => {
  const saved = readImportedBuild();
  return saved ? { imported: true, folder: saved.folder, executable: saved.executable } : { imported: false };
});
ipcMain.handle("build:list", async () => {
  const library = readBuildLibrary();
  return { builds: library.builds.map((b) => ({ id: b.id, name: b.name, folder: b.folder, executable: b.executable, available: fs.existsSync(b.executable) })), selectedId: library.selectedId };
});
ipcMain.handle("build:select", async (_event, id) => {
  const library = readBuildLibrary();
  const build = library.builds.find((b) => b.id === id);
  if (!build || !fs.existsSync(build.executable)) return { ok: false, message: "That build is missing. Import its folder again." };
  library.selectedId = id;
  writeBuildLibrary(library);
  saveSelectedBuild(build);
  return { ok: true };
});
ipcMain.handle("build:remove", async (_event, id) => {
  const library = readBuildLibrary();
  library.builds = library.builds.filter((b) => b.id !== id);
  if (library.selectedId === id) {
    const next = library.builds.find((b) => fs.existsSync(b.executable));
    library.selectedId = next ? next.id : null;
    if (next) saveSelectedBuild(next);
    else fs.rmSync(importedBuildFile, { force: true });
  }
  writeBuildLibrary(library);
  return { ok: true };
});
function getBuildPickerRoots() {
  if (process.platform === "win32") {
    const roots = [];
    for (let code = 65; code <= 90; code++) {
      const root = String.fromCharCode(code) + ":\\";
      try { if (fs.statSync(root).isDirectory()) roots.push({ name: root, path: root }); } catch {}
    }
    return roots;
  }
  return [{ name: path.parse(process.cwd()).root || "/", path: path.parse(process.cwd()).root || "/" }];
}
ipcMain.handle("build:picker-roots", async () => getBuildPickerRoots());
ipcMain.handle("build:picker-list", async (_event, requestedPath) => {
  try {
    const current = path.resolve(String(requestedPath || ""));
    if (!fs.existsSync(current) || !fs.statSync(current).isDirectory()) {
      return { ok: false, message: "That folder is not available." };
    }
    const entries = fs.readdirSync(current, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("$") && entry.name !== "System Volume Information")
      .map((entry) => ({ name: entry.name, path: path.join(current, entry.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const parent = path.dirname(current);
    return { ok: true, current, parent: parent !== current ? parent : null, entries };
  } catch (error) {
    return { ok: false, message: error.message || "Windows could not read this folder." };
  }
});
ipcMain.handle("build:import-folder", async (_event, selectedPath) => {
  try {
    const folderPath = path.resolve(String(selectedPath || ""));
    if (!fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
      return { ok: false, message: "Choose an existing folder." };
    }
    const executable = findFortniteExecutable(folderPath);
    if (!executable) {
      return { ok: false, message: "FortniteClient-Win64-Shipping.exe was not found here. Browse to the folder that contains FortniteGame, or select the folder above it." };
    }
    const folder = normalizeBuildRoot(folderPath, executable);
    const id = path.resolve(executable).toLowerCase();
    const build = { id, name: path.basename(folder) || "Fortnite Build", folder, executable, importedAt: new Date().toISOString(), build: GAME_BUILD_LABEL, buildNumber: GAME_BUILD };
    const library = readBuildLibrary();
    const existing = library.builds.findIndex((item) => item.id === id);
    if (existing >= 0) library.builds[existing] = build;
    else library.builds.push(build);
    library.selectedId = id;
    writeBuildLibrary(library);
    saveSelectedBuild(build);
    writeLaunchLog("build_imported", { folder, executable });
    return { ok: true, imported: [{ id, name: build.name, folder, executable }] };
  } catch (error) {
    return { ok: false, message: error.message || "EON could not import that folder." };
  }
});

ipcMain.handle("build:play", async () => {
  const saved = readImportedBuild();
  if (!saved || !saved.executable) {
    return { ok: false, message: "Import the extracted Fortnite v12.41 build folder first." };
  }

  const executable = path.resolve(saved.executable);
  if (path.basename(executable).toLowerCase() !== "fortniteclient-win64-shipping.exe" ||
      !fs.existsSync(executable) || !fs.statSync(executable).isFile()) {
    writeLaunchLog("validation_failed", { executable, reason: "Missing or invalid FortniteClient-Win64-Shipping.exe" });
    return { ok: false, message: "The saved FortniteClient-Win64-Shipping.exe is missing or invalid. Import the build folder again." };
  }

  const workingDirectory = path.dirname(executable);
  writeLaunchLog("launch_requested", {
    executable,
    workingDirectory,
    launchMethod: "windows-shell",
    arguments: []
  });

  // Ask Windows to open the executable through its normal shell launch path.
  // This does not bypass Epic authentication, anti-cheat, or game protections.
  try {
    const shellError = await shell.openPath(executable);
    if (!shellError) {
      writeLaunchLog("shell_launch_accepted", { executable, workingDirectory });
      return {
        ok: true,
        launchMethod: "windows-shell",
        diagnosticLog: launchLogFile,
        message: "Windows accepted the Fortnite launch request. If the game does not appear, open the Launch Log in EON Settings; the game may be exiting during startup or requiring its normal supported sign-in flow."
      };
    }
    writeLaunchLog("shell_launch_failed", { executable, error: shellError });
  } catch (error) {
    writeLaunchLog("shell_launch_error", { executable, error: error.message || String(error) });
  }

  // Fallback to a direct process launch if the Windows shell could not open it.
  try {
    const child = spawn(executable, [], {
      cwd: workingDirectory,
      detached: true,
      stdio: "ignore",
      windowsHide: false
    });
    const spawnResult = await new Promise((resolve, reject) => {
      child.once("error", (error) => {
        writeLaunchLog("spawn_error", { executable, error: error.message, code: error.code || null });
        reject(error);
      });
      child.once("spawn", () => {
        writeLaunchLog("process_started", { executable, pid: child.pid || null });
        resolve({ pid: child.pid || null });
      });
      child.once("exit", (code, signal) => {
        writeLaunchLog("process_exited", { executable, pid: child.pid || null, exitCode: code, signal });
      });
    });
    child.unref();
    return {
      ok: true,
      launchMethod: "direct-process-fallback",
      pid: spawnResult.pid,
      diagnosticLog: launchLogFile,
      message: "Windows started the Fortnite process using the fallback launch method. This does not confirm the game reached its menu or authenticated with Sirius."
    };
  } catch (error) {
    return {
      ok: false,
      diagnosticLog: launchLogFile,
      message: "Windows could not open Fortnite: " + (error.message || String(error))
    };
  }
});

ipcMain.handle("build:open-launch-log", async () => {
  try {
    if (!fs.existsSync(launchLogFile)) fs.writeFileSync(launchLogFile, "", "utf8");
    const error = await shell.openPath(launchLogFile);
    return { ok: !error, path: launchLogFile, message: error || null };
  } catch (error) {
    return { ok: false, path: launchLogFile, message: error.message || "Could not open the diagnostic log." };
  }
});

ipcMain.handle("build:download", async () => {
  if (activeDownload) return { ok: false, message: "A build download is already running." };
  activeDownload = true;
  let outputPath;
  try {
    sendBuildProgress({ status: "connecting", received: 0, total: 0, percent: 0 });
    const response = await fetch(BUILD_DOWNLOAD_URL, { redirect: "follow" });
    if (!response.ok) throw new Error("The build server returned HTTP " + response.status + ".");
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("text/html")) throw new Error("The server returned a webpage instead of the build file. Check that this is the direct download link.");
    if (!response.body) throw new Error("The build server did not provide a downloadable file.");

    const suggestedName = safeFilenameFromHeader(response.headers.get("content-disposition")) || "Eon-Fortnite-Chapter-2-Season-2-v12.41.zip";
    const choice = await dialog.showSaveDialog(mainWindow, {
      title: "Save Chapter 2 Season 2 build",
      defaultPath: path.join(app.getPath("downloads"), suggestedName),
      buttonLabel: "Save build"
    });
    if (choice.canceled || !choice.filePath) {
      await response.body.cancel();
      sendBuildProgress({ status: "cancelled", received: 0, total: 0, percent: 0 });
      return { ok: false, cancelled: true };
    }

    outputPath = choice.filePath;
    const total = Number(response.headers.get("content-length")) || 0;
    let received = 0;
    sendBuildProgress({ status: "downloading", received: 0, total, percent: 0 });
    const meter = new Transform({
      transform(chunk, encoding, callback) {
        received += chunk.length;
        sendBuildProgress({
          status: "downloading", received, total,
          percent: total ? Math.min(100, Math.round(received / total * 100)) : null
        });
        callback(null, chunk);
      }
    });
    await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(outputPath));
    sendBuildProgress({ status: "complete", received, total, percent: 100, filePath: outputPath });
    return { ok: true, filePath: outputPath };
  } catch (error) {
    if (outputPath) {
      try { fs.rmSync(outputPath, { force: true }); } catch {}
    }
    sendBuildProgress({ status: "error", message: error.message || "Build download failed." });
    return { ok: false, message: error.message || "Build download failed." };
  } finally {
    activeDownload = false;
  }
});


ipcMain.handle("backend:status", async () => {
  const result = {
    online: false,
    url: BACKEND_URL,
    service: "Sirius Fortnite Backend",
    version: null,
    targetGameBuild: GAME_VERSION,
    services: { versionApi: "not_checked", xmpp: "not_checked", matchmaker: "not_checked", gameplay: "not_verified" },
    account: "not_checked",
    error: null,
    accountMessage: "This check confirms the Sirius version endpoint only. It does not verify Fortnite authentication or gameplay services."
  };
  try {
    const response = await fetch(BACKEND_URL + "/fortnite/api/version", {
      signal: AbortSignal.timeout(5000),
      cache: "no-store"
    });
    if (!response.ok) throw new Error("Sirius returned HTTP " + response.status);
    const versionInfo = await response.json();
    result.version = versionInfo.version || null;
    result.targetGameBuild = versionInfo.cln || GAME_BUILD;
    result.services.versionApi = "available";
    result.online = versionInfo.app === "fortnite" &&
      versionInfo.version === GAME_VERSION &&
      String(versionInfo.cln) === GAME_BUILD;
    if (!result.online) {
      throw new Error("Sirius responded, but its Fortnite version/CL does not match Eon's target " + GAME_VERSION + " / " + GAME_BUILD + ".");
    }
    return result;
  } catch (error) {
    result.error = error.message || "Could not reach the Sirius server";
    return result;
  }
});

ipcMain.handle("auth:login", async () => {
  try {
    writeAuthLog("login_started", { provider: "discord", redirectUri: CALLBACK_URL });
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "discord",
      options: { redirectTo: CALLBACK_URL, skipBrowserRedirect: true }
    });
    if (error) throw error;
    if (!data?.url) throw new Error("Supabase did not return an authorization URL.");
    await shell.openExternal(data.url);
    return { ok: true, waitingForCallback: true };
  } catch (error) {
    writeAuthLog("login_start_failed", { message: error.message || "Unknown sign-in startup error" });
    sendAuth({ status: "error", message: error.message || "Could not start Discord sign-in." });
    return { ok: false, message: error.message || "Could not start Discord sign-in." };
  }
});

ipcMain.handle("auth:get-session", async () => {
  const { data, error } = await supabase.auth.getSession();
  if (error) return { signedIn: false };
  return { signedIn: !!data.session, user: data.session ? {
    id: data.session.user.id, email: data.session.user.email || null,
    metadata: data.session.user.user_metadata || {}
  } : null };
});

ipcMain.handle("profile:get", async () => {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) return { ok: false, message: "Sign in with Discord first." };
  try {
    const response = await fetch(EON_PROFILE_API_URL + "/v1/profile", {
      headers: { authorization: "Bearer " + data.session.access_token },
      signal: AbortSignal.timeout(8000),
      cache: "no-store"
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "EON profile service returned HTTP " + response.status);
    return { ok: true, profile: payload.profile, serviceUrl: EON_PROFILE_API_URL };
  } catch (error) {
    return { ok: false, message: error.message || "Could not load your EON player profile." };
  }
});

ipcMain.handle("profile:save-locker", async (_event, locker) => {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) return { ok: false, message: "Sign in with Discord first." };
  try {
    const response = await fetch(EON_PROFILE_API_URL + "/v1/profile/locker", {
      method: "PATCH",
      headers: { authorization: "Bearer " + data.session.access_token, "content-type": "application/json" },
      body: JSON.stringify({ locker }),
      signal: AbortSignal.timeout(8000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "EON profile service returned HTTP " + response.status);
    return { ok: true, profile: payload.profile };
  } catch (error) {
    return { ok: false, message: error.message || "Could not save your locker." };
  }
});

ipcMain.handle("auth:logout", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) return { ok: false, message: error.message };
  sendAuth({ status: "signed_out" });
  return { ok: true };
});

// NSIS registers this scheme during installation. Verify the Windows handler
// at runtime as a second line of defense and record the result without secrets.
const protocolRegistrationSucceeded = app.setAsDefaultProtocolClient("eonlauncher");
writeAuthLog("protocol_registration", {
  platform: process.platform,
  packaged: app.isPackaged,
  registrationCallSucceeded: protocolRegistrationSucceeded,
  isDefaultHandler: app.isDefaultProtocolClient("eonlauncher"),
  executable: process.execPath
});

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, commandLine) => {
    const deepLinkArg = commandLine.find((arg) => String(arg).includes("eonlauncher://"));
    if (deepLinkArg) {
      const deepLink = String(deepLinkArg).slice(String(deepLinkArg).indexOf("eonlauncher://")).replace(/["']$/, "");
      void handleOAuthDeepLink(deepLink);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.on("open-url", (event, url) => {
    event.preventDefault();
    handleOAuthDeepLink(url);
  });
}

app.whenReady().then(async () => {
  await loadAuthStorage();
  initializeSupabase();
  await createWindow();
  const startupArg = process.argv.find((arg) => String(arg).includes("eonlauncher://"));
  if (startupArg) {
    const startupDeepLink = String(startupArg).slice(String(startupArg).indexOf("eonlauncher://")).replace(/["']$/, "");
    await handleOAuthDeepLink(startupDeepLink);
  }
  if (pendingOAuthUrl) {
    const queuedUrl = pendingOAuthUrl;
    pendingOAuthUrl = null;
    await handleOAuthDeepLink(queuedUrl);
  }
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
