const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { findFortniteExecutable } = require("../src/build-utils");

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "eon-import-test-"));
  return { root, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("finds the normal FortniteGame/Binaries/Win64 executable", () => {
  const f = fixture();
  try {
    const exe = path.join(f.root, "FortniteGame", "Binaries", "Win64", "FortniteClient-Win64-Shipping.exe");
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, "test");
    assert.equal(findFortniteExecutable(f.root), exe);
  } finally { f.cleanup(); }
});

test("does not stop because a folder contains more than 2500 unrelated files", () => {
  const f = fixture();
  try {
    for (let i = 0; i < 2605; i++) fs.writeFileSync(path.join(f.root, "unrelated-" + i + ".dat"), "");
    const exe = path.join(f.root, "nested-build", "FortniteGame", "Binaries", "Win64", "FortniteClient-Win64-Shipping.exe");
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, "test");
    assert.equal(findFortniteExecutable(f.root), exe);
  } finally { f.cleanup(); }
});

test("finds an executable when the selected folder is nested above FortniteGame", () => {
  const f = fixture();
  try {
    const exe = path.join(f.root, "download", "extracted", "v12.41", "FortniteGame", "Binaries", "Win64", "FortniteClient-Win64-Shipping.exe");
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, "test");
    assert.equal(findFortniteExecutable(path.join(f.root, "download")), exe);
  } finally { f.cleanup(); }
});

test("returns null for a folder without the Fortnite executable", () => {
  const f = fixture();
  try {
    fs.mkdirSync(path.join(f.root, "FortniteGame"), { recursive: true });
    assert.equal(findFortniteExecutable(f.root), null);
  } finally { f.cleanup(); }
});
