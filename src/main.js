const { app, BrowserWindow, shell, ipcMain } = require("electron");
const path = require("node:path");
const http = require("node:http");
const { createClient } = require("@supabase/supabase-js");

const SUPABASE_URL = "https://psliqrenbdbwhdymaddr.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_mkm2AnvBv7gs0qj75SaLrA_ookWnBZV";
const CALLBACK_URL = "http://127.0.0.1:54321/auth/callback";

// PKCE verifier is kept in this process only; the public key is not a secret.
const authStorage = new Map();
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    flowType: "pkce",
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    storage: {
      getItem: async (key) => authStorage.get(key) ?? null,
      setItem: async (key, value) => { authStorage.set(key, value); },
      removeItem: async (key) => { authStorage.delete(key); }
    }
  }
});

let mainWindow;
let callbackServer;
let authReady = false;

function sendAuth(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("auth:state", payload);
}

function startCallbackServer() {
  if (callbackServer) return Promise.resolve();
  return new Promise((resolve, reject) => {
    callbackServer = http.createServer(async (req, res) => {
      const requestUrl = new URL(req.url, CALLBACK_URL);
      if (requestUrl.pathname !== "/auth/callback") {
        res.writeHead(404); res.end("Not found"); return;
      }
      const code = requestUrl.searchParams.get("code");
      const errorDescription = requestUrl.searchParams.get("error_description") || requestUrl.searchParams.get("error");
      if (errorDescription) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end("<h2>Eon sign-in was not completed.</h2>You can close this tab and return to Eon Launcher.");
        sendAuth({ status: "error", message: errorDescription });
        return;
      }
      if (!code) {
        res.writeHead(400); res.end("Missing authorization code."); return;
      }
      try {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) throw error;
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end("<!doctype html><html><body style='font-family:Arial;background:#100d19;color:white;padding:40px'><h2>You're signed in to Eon.</h2><p>You can close this tab and return to Eon Launcher.</p></body></html>");
        sendAuth({ status: "signed_in", user: data.user ? { id: data.user.id, email: data.user.email || null, metadata: data.user.user_metadata || {} } : null });
      } catch (error) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Eon sign-in failed. Return to the launcher and try again.");
        sendAuth({ status: "error", message: error.message || "Sign-in failed." });
      }
    });
    callbackServer.once("error", reject);
    callbackServer.listen(54321, "127.0.0.1", () => {
      callbackServer.removeListener("error", reject);
      resolve();
    });
  });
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
  mainWindow.webContents.once("did-finish-load", async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) sendAuth({ status: "signed_in", user: { id: data.session.user.id, email: data.session.user.email || null, metadata: data.session.user.user_metadata || {} } });
    else sendAuth({ status: "signed_out" });
  });
}

ipcMain.handle("auth:login", async () => {
  try {
    await startCallbackServer();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "discord",
      options: { redirectTo: CALLBACK_URL, skipBrowserRedirect: true }
    });
    if (error) throw error;
    if (!data.url) throw new Error("Supabase did not return an authorization URL.");
    await shell.openExternal(data.url);
    return { ok: true };
  } catch (error) {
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

ipcMain.handle("auth:logout", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) return { ok: false, message: error.message };
  sendAuth({ status: "signed_out" });
  return { ok: true };
});

app.whenReady().then(async () => {
  await createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => {
  if (callbackServer) callbackServer.close();
  if (process.platform !== "darwin") app.quit();
});
