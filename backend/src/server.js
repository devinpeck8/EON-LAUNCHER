import http from "node:http";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3210);
const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const supabaseKey = process.env.SUPABASE_ANON_KEY || "";
const eosConfig = {
  productId: process.env.EOS_PRODUCT_ID || "",
  sandboxId: process.env.EOS_SANDBOX_ID || "",
  deploymentId: process.env.EOS_DEPLOYMENT_ID || "",
  clientId: process.env.EOS_CLIENT_ID || "",
  clientSecret: process.env.EOS_CLIENT_SECRET || ""
};
const eosFields = Object.values(eosConfig);
const eosConfigured = eosFields.every(Boolean) &&
  eosConfig.clientSecret !== "PASTE_YOUR_REGENERATED_SECRET_HERE";
const eosPartiallyConfigured = eosFields.some(Boolean) && !eosConfigured;
const dataFile = path.resolve(root, process.env.DATA_FILE || "./data/eon-state.json");
const MAX_BODY = 16 * 1024;
const PARTY_LIMIT = 4;
const QUEUE_MODES = new Set(["solo", "duo", "squad"]);
const rateBuckets = new Map();

let state = { parties: {}, queues: {} };

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, POST, OPTIONS"
  });
  res.end(body);
}

function rateLimit(req) {
  const ip = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const entry = rateBuckets.get(ip) || { start: now, count: 0 };
  if (now - entry.start > 60_000) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  rateBuckets.set(ip, entry);
  return entry.count <= 120;
}

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > MAX_BODY) throw Object.assign(new Error("Request body too large"), { status: 413 });
  }
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw Object.assign(new Error("Invalid JSON body"), { status: 400 });
  }
}

async function persist() {
  await mkdir(path.dirname(dataFile), { recursive: true });
  const temp = dataFile + ".tmp";
  await writeFile(temp, JSON.stringify(state, null, 2), "utf8");
  await rename(temp, dataFile);
}

async function load() {
  try {
    const parsed = JSON.parse(await readFile(dataFile, "utf8"));
    if (parsed && typeof parsed === "object") {
      state = {
        parties: parsed.parties && typeof parsed.parties === "object" ? parsed.parties : {},
        queues: parsed.queues && typeof parsed.queues === "object" ? parsed.queues : {}
      };
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function authenticate(req) {
  if (!supabaseUrl || !supabaseKey) {
    throw Object.assign(new Error("Backend is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY"), { status: 503 });
  }
  const header = req.headers.authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw Object.assign(new Error("Sign-in required"), { status: 401 });

  const response = await fetch(supabaseUrl + "/auth/v1/user", {
    headers: { apikey: supabaseKey, authorization: "Bearer " + match[1] },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw Object.assign(new Error("Invalid or expired sign-in session"), { status: 401 });
  const user = await response.json();
  if (!user?.id) throw Object.assign(new Error("Could not verify account"), { status: 401 });
  return {
    id: String(user.id),
    username: String(user.user_metadata?.full_name || user.user_metadata?.name || user.email || "Eon Player").slice(0, 64)
  };
}

function publicParty(party) {
  return {
    id: party.id,
    leaderId: party.leaderId,
    members: party.members,
    maxMembers: PARTY_LIMIT,
    createdAt: party.createdAt
  };
}

function removeFromQueues(userId) {
  for (const [mode, queue] of Object.entries(state.queues)) {
    state.queues[mode] = queue.filter(item => item.userId !== userId);
    if (!state.queues[mode].length) delete state.queues[mode];
  }
}

async function route(req, res) {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (!rateLimit(req)) return send(res, 429, { error: "Rate limit exceeded" });

  const url = new URL(req.url, "http://localhost");
  const pathname = url.pathname;

  if (req.method === "GET" && pathname === "/health") {
    return send(res, 200, {
      service: "Eon 12.60 Backend",
      status: "online",
      version: "0.1.0",
      targetGameBuild: "12.60",
      services: { accounts: "configured-by-environment", parties: "available", matchmaking: "queue-registry-only", gameServer: "not-implemented" },\n      epicOnlineServices: { configuration: eosConfigured ? "credentials-configured" : eosPartiallyConfigured ? "incomplete-configuration" : "not-configured", authentication: "not-integrated" },
      timestamp: new Date().toISOString()
    });
  }

  if (!pathname.startsWith("/v1/")) return send(res, 404, { error: "Not found" });

  const user = await authenticate(req);
  if (req.method === "GET" && pathname === "/v1/me") {
    return send(res, 200, { user });
  }

  if (req.method === "POST" && pathname === "/v1/parties") {
    const existing = Object.values(state.parties).find(p => p.members.some(m => m.id === user.id));
    if (existing) return send(res, 200, { party: publicParty(existing) });
    const party = {
      id: randomUUID(),
      leaderId: user.id,
      members: [{ id: user.id, username: user.username, joinedAt: new Date().toISOString() }],
      createdAt: new Date().toISOString()
    };
    state.parties[party.id] = party;
    await persist();
    return send(res, 201, { party: publicParty(party) });
  }

  const partyMatch = /^\/v1\/parties\/([0-9a-f-]+)(?:\/(join|leave))?$/i.exec(pathname);
  if (partyMatch) {
    const [, partyId, action] = partyMatch;
    const party = state.parties[partyId];
    if (!party) return send(res, 404, { error: "Party not found" });
    if (req.method === "GET" && !action) return send(res, 200, { party: publicParty(party) });
    if (req.method === "POST" && action === "join") {
      if (!party.members.some(m => m.id === user.id)) {
        if (party.members.length >= PARTY_LIMIT) return send(res, 409, { error: "Party is full" });
        const current = Object.values(state.parties).find(p => p.members.some(m => m.id === user.id));
        if (current) return send(res, 409, { error: "Leave your current party first" });
        party.members.push({ id: user.id, username: user.username, joinedAt: new Date().toISOString() });
        await persist();
      }
      return send(res, 200, { party: publicParty(party) });
    }
    if (req.method === "POST" && action === "leave") {
      party.members = party.members.filter(m => m.id !== user.id);
      if (!party.members.length) delete state.parties[partyId];
      else if (party.leaderId === user.id) party.leaderId = party.members[0].id;
      await persist();
      return send(res, 200, { left: true });
    }
    return send(res, 405, { error: "Method not allowed" });
  }

  if (req.method === "POST" && pathname === "/v1/matchmaking/queue") {
    const body = await readBody(req);
    const mode = String(body.mode || "").toLowerCase();
    if (!QUEUE_MODES.has(mode)) return send(res, 400, { error: "Mode must be solo, duo, or squad" });
    const party = Object.values(state.parties).find(p => p.members.some(m => m.id === user.id));
    const members = party ? party.members : [{ id: user.id, username: user.username }];
    const capacity = mode === "squad" ? 4 : mode === "duo" ? 2 : 1;
    if (members.length > capacity) return send(res, 409, { error: "Your party is larger than this mode allows" });
    removeFromQueues(user.id);
    state.queues[mode] ||= [];
    state.queues[mode].push({ userId: user.id, partyId: party?.id || null, memberCount: members.length, queuedAt: new Date().toISOString() });
    await persist();
    return send(res, 202, { queued: true, mode, partySize: members.length, status: "waiting_for_matchmaker", note: "Queue registration only; no game session is created yet." });
  }

  if (req.method === "GET" && pathname === "/v1/matchmaking/status") {
    const found = Object.entries(state.queues).find(([, queue]) => queue.some(item => item.userId === user.id));
    return send(res, 200, found ? { queued: true, mode: found[0], status: "waiting_for_matchmaker" } : { queued: false, status: "not_queued" });
  }

  if (req.method === "POST" && pathname === "/v1/matchmaking/leave") {
    removeFromQueues(user.id);
    await persist();
    return send(res, 200, { queued: false });
  }

  return send(res, 404, { error: "Endpoint not found" });
}

await load();
const server = http.createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (error) {
    const status = Number(error.status) || 500;
    if (status >= 500) console.error("[Eon backend]", error);
    if (!res.headersSent) send(res, status, { error: status === 500 ? "Internal server error" : error.message });
    else res.destroy();
  }
});

server.listen(port, host, () => {
  console.log(`Eon 12.60 backend listening on http://${host}:${port}`);
  console.log("EOS configuration:", eosConfigured ? "present (secret hidden)" : eosPartiallyConfigured ? "incomplete" : "not configured");\n  console.log("EOS SDK authentication and Fortnite v12.60 game-server protocol are not implemented.");
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
