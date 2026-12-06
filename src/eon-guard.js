"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");

const GUARD_DIR = "EONGuard";
const MANIFEST_NAME = "integrity-manifest.json";
const MAX_FILES = 20000;

async function hashFile(filePath) {
  const hash = crypto.createHash("sha256");
  await pipeline(fs.createReadStream(filePath), async function* (source) {
    for await (const chunk of source) hash.update(chunk);
  });
  return hash.digest("hex");
}

async function collectBinaries(root, onProgress = () => {}) {
  const files = [];
  const queue = [root];
  let visited = 0;

  while (queue.length) {
    const directory = queue.pop();
    let entries;
    try {
      entries = await fs.promises.readdir(directory, { withFileTypes: true });
    } catch (error) {
      throw new Error("Cannot read build folder " + directory + ": " + error.message);
    }

    for (const entry of entries) {
      visited += 1;
      if (visited > 250000) throw new Error("Build folder contains too many entries for the EON Guard scan.");
      const fullPath = path.join(directory, entry.name);
      const relative = path.relative(root, fullPath).split(path.sep).join("/");

      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (relative.toLowerCase() === GUARD_DIR.toLowerCase()) continue;
        if ([".git", "$recycle.bin", "system volume information"].includes(entry.name.toLowerCase())) continue;
        queue.push(fullPath);
        continue;
      }
      if (!entry.isFile() || !/\.(exe|dll)$/i.test(entry.name)) continue;
      files.push({ fullPath, relative });
      if (files.length > MAX_FILES) throw new Error("More than " + MAX_FILES + " executable files were found; scan stopped for safety.");
    }
  }

  files.sort((a, b) => a.relative.localeCompare(b.relative));
  const result = {};
  for (let index = 0; index < files.length; index += 1) {
    const item = files[index];
    result[item.relative] = await hashFile(item.fullPath);
    if (index % 10 === 0 || index === files.length - 1) {
      onProgress({ current: index + 1, total: files.length, file: item.relative });
    }
  }
  return result;
}

function getManifestPath(root) {
  return path.join(root, GUARD_DIR, MANIFEST_NAME);
}

async function installOrVerify(root, onProgress = () => {}) {
  const guardDirectory = path.join(root, GUARD_DIR);
  const manifestPath = getManifestPath(root);
  await fs.promises.mkdir(guardDirectory, { recursive: true });

  if (fs.existsSync(manifestPath)) {
    const result = await verify(root, onProgress);
    if (!result.ok) {
      throw new Error("An existing EON Guard baseline failed verification. " + result.message + " The baseline was not replaced.");
    }
    return { installed: false, verified: true, files: result.files, message: "EON Guard was already installed and the build passed its integrity check." };
  }

  onProgress({ stage: "scanning", current: 0, total: 0, file: "Preparing executable integrity baseline" });
  const binaries = await collectBinaries(root, onProgress);
  if (!Object.keys(binaries).length) throw new Error("No .exe or .dll files were found. Select the actual extracted Fortnite build folder.");

  const manifest = {
    format: 1,
    product: "EON Guard",
    build: "Fortnite v12.41 / CL 12905909",
    createdAt: new Date().toISOString(),
    method: "local SHA-256 snapshot of executable and DLL files",
    trustNote: "This local baseline detects later changes. It is not a publisher-signed reference and does not prove the original files are authentic.",
    files: binaries
  };

  const temporaryPath = manifestPath + ".tmp";
  await fs.promises.writeFile(temporaryPath, JSON.stringify(manifest, null, 2), { encoding: "utf8", flag: "wx" }).catch(async (error) => {
    if (error.code !== "EEXIST") throw error;
    await fs.promises.rm(temporaryPath, { force: true });
    await fs.promises.writeFile(temporaryPath, JSON.stringify(manifest, null, 2), "utf8");
  });
  await fs.promises.rename(temporaryPath, manifestPath);
  await fs.promises.writeFile(path.join(guardDirectory, "README.txt"),
    "EON GUARD — Fortnite v12.41\n\nThis folder contains the local executable integrity baseline used by EON Launcher.\nThe launcher checks SHA-256 hashes of .exe and .dll files before starting the imported build.\nThis is a user-mode integrity check, not a kernel anti-cheat and not a publisher authenticity check.\nDo not edit or replace integrity-manifest.json unless you intentionally want to establish a new baseline.\n", "utf8");

  return { installed: true, verified: true, files: Object.keys(binaries).length, message: "EON Guard installed and the initial executable baseline was created." };
}

async function verify(root, onProgress = () => {}) {
  const manifestPath = getManifestPath(root);
  let manifest;
  try {
    manifest = JSON.parse(await fs.promises.readFile(manifestPath, "utf8"));
  } catch {
    return { ok: false, files: 0, message: "EON Guard is not installed or its integrity manifest is unreadable. Import the build again." };
  }

  if (manifest.format !== 1 || manifest.product !== "EON Guard" || !manifest.files || typeof manifest.files !== "object") {
    return { ok: false, files: 0, message: "The EON Guard integrity manifest is invalid." };
  }

  const current = await collectBinaries(root, onProgress);
  const expectedPaths = Object.keys(manifest.files);
  const currentPaths = Object.keys(current);
  const changed = expectedPaths.filter((name) => !current[name] || current[name] !== manifest.files[name]);
  const added = currentPaths.filter((name) => !Object.prototype.hasOwnProperty.call(manifest.files, name));

  if (changed.length || added.length) {
    const details = [];
    if (changed.length) details.push(changed.length + " missing or modified file(s): " + changed.slice(0, 4).join(", "));
    if (added.length) details.push(added.length + " new executable/DLL file(s): " + added.slice(0, 4).join(", "));
    return { ok: false, files: currentPaths.length, message: details.join("; ") + ". Re-import only if you intentionally want a new local baseline." };
  }

  return { ok: true, files: currentPaths.length, message: "Integrity check passed for " + currentPaths.length + " executable/DLL file(s)." };
}

module.exports = { installOrVerify, verify };
