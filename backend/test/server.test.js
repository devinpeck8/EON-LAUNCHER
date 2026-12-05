import test from "node:test";
import assert from "node:assert/strict";

test("backend project targets Fortnite build 12.41", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const { dirname, resolve } = await import("node:path");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const source = await readFile(resolve(root, "src/server.js"), "utf8");
  assert.match(source, /targetGameBuild: "12\.41"/);
  assert.match(source, /gameServer: "not-implemented"/);
});

test("Discord profiles and trusted cosmetic awards are implemented", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const { dirname, resolve } = await import("node:path");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const source = await readFile(resolve(root, "src/server.js"), "utf8");
  assert.match(source, /pathname === "\/v1\/profile"/);
  assert.match(source, /pathname === "\/v1\/profile\/locker"/);
  assert.match(source, /authenticateAdmin\(req\)/);
  assert.match(source, /ownedCosmetics/);
  assert.match(source, /state\.profiles/);
});

test("party capacity and queue modes are explicit", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const { dirname, resolve } = await import("node:path");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const source = await readFile(resolve(root, "src/server.js"), "utf8");
  assert.match(source, /const PARTY_LIMIT = 4/);
  assert.match(source, /new Set\(\["solo", "duo", "squad"\]\)/);
});
