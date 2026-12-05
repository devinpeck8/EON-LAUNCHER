import http from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3210);
const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const supabaseKey = process.env.SUPABASE_ANON_KEY || "";
const adminToken = process.env.EON_ADMIN_TOKEN || "";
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

let state = { parties: {}, queues: {}, profiles: {} };

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, POST, PATCH, OPTIONS"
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
        queues: parsed.queues && typeof parsed.queues === "object" ? parsed.queues : {},
        profiles: parsed.profiles && typeof parsed.profiles === "object" ? parsed.profiles : {}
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
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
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
    username: String(user.user_metadata?.global_name || user.user_metadata?.full_name || user.user_metadata?.name || user.email || "Eon Player").slice(0, 64),
    discordId: String(user.identities?.find(identity => identity.provider === "discord")?.id || user.user_metadata?.provider_id || "") || null
  };
}


function getOrCreateProfile(user) {
  let profile = state.profiles[user.id];
  if (!profile) {
    const now = new Date().toISOString();
    profile = {
      accountId: user.id,
      authProvider: "discord",
      discordUserId: user.discordId,
      displayName: user.username,
      ownedCosmetics: [],
      locker: { character: null, backpack: null, pickaxe: null, glider: null, emote: null, wrap: null, contrail: null },
      progression: { level: 1, xp: 0 },
      createdAt: now,
      updatedAt: now
    };
    state.profiles[user.id] = profile;
  } else {
    profile.displayName = user.username;
    if (user.discordId) profile.discordUserId = user.discordId;
    profile.updatedAt = new Date().toISOString();
  }
  return profile;
}

function authenticateAdmin(req) {
  if (!adminToken) throw Object.assign(new Error("Admin rewards are disabled. Configure EON_ADMIN_TOKEN on the backend."), { status: 503 });
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  if (!match) throw Object.assign(new Error("Admin authorization required"), { status: 401 });
  const supplied = Buffer.from(match[1]);
  const expected = Buffer.from(adminToken);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw Object.assign(new Error("Invalid admin authorization"), { status: 403 });
  }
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
      service: "Eon 12.41 Backend",
      status: "online",
      version: "0.1.0",
      targetGameBuild: "12.41",
      services: { accounts: "discord-via-supabase", profiles: "persistent", cosmetics: "admin-award-foundation", parties: "available", matchmaking: "queue-registry-only", gameServer: "not-implemented" },
      epicOnlineServices: { configuration: eosConfigured ? "credentials-configured" : eosPartiallyConfigured ? "incomplete-configuration" : "not-configured", authentication: "not-integrated" },
      timestamp: new Date().toISOString()
    });
  }

  if (!pathname.startsWith("/v1/")) return send(res, 404, { error: "Not found" });

  const adminCosmeticMatch = /^\/v1\/admin\/profiles\/([0-9a-f-]+)\/cosmetics$/i.exec(pathname);
  if (adminCosmeticMatch) {
    if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
    authenticateAdmin(req);
    const profile = state.profiles[adminCosmeticMatch[1]];
    if (!profile) return send(res, 404, { error: "EON profile not found" });
    const body = await readBody(req);
    const item = body.cosmetic;
    if (!item || typeof item.id !== "string" || typeof item.name !== "string" || typeof item.type !== "string" ||
        !item.id.trim() || !item.name.trim() || !item.type.trim() ||
        item.id.length > 128 || item.name.length > 100 || item.type.length > 32) {
      return send(res, 400, { error: "cosmetic must include a valid id, name, and type" });
    }
    if (!profile.ownedCosmetics.some(existing => existing.id === item.id)) {
      profile.ownedCosmetics.push({ id: item.id.trim(), name: item.name.trim(), type: item.type.trim(), awardedAt: new Date().toISOString() });
      profile.updatedAt = new Date().toISOString();
      await persist();
    }
    return send(res, 200, { profile });
  }

  const user = await authenticate(req);
  if (req.method === "GET" && pathname === "/v1/me") {
    return send(res, 200, { user });
  }

  if (req.method === "GET" && pathname === "/v1/profile") {
    const profile = getOrCreateProfile(user);
    await persist();
    return send(res, 200, { profile });
  }

  if (req.method === "PATCH" && pathname === "/v1/profile/locker") {
    const body = await readBody(req);
    if (!body.locker || typeof body.locker !== "object" || Array.isArray(body.locker)) {
      return send(res, 400, { error: "locker must be an object" });
    }
    const profile = getOrCreateProfile(user);
    const slots = ["character", "backpack", "pickaxe", "glider", "emote", "wrap", "contrail"];
    const nextLocker = { ...profile.locker };
    for (const slot of slots) {
      if (!(slot in body.locker)) continue;
      const cosmeticId = body.locker[slot];
      if (cosmeticId !== null && typeof cosmeticId !== "string") {
        return send(res, 400, { error: "Locker slot values must be cosmetic IDs or null" });
      }
      if (cosmeticId !== null && !profile.ownedCosmetics.some(item => item.id === cosmeticId)) {
        return send(res, 409, { error: "You cannot equip a cosmetic that this account does not own", slot, cosmeticId });
      }
      nextLocker[slot] = cosmeticId;
    }
    profile.locker = nextLocker;
    profile.updatedAt = new Date().toISOString();
    await persist();
    return send(res, 200, { profile });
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
  console.log(`Eon 12.41 account and community backend listening on http://${host}:${port}`);
  console.log("EOS configuration:", eosConfigured ? "present (secret hidden)" : eosPartiallyConfigured ? "incomplete" : "not configured");
  console.log("EOS SDK authentication and Fortnite v12.41 game-server protocol are not implemented.");
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
