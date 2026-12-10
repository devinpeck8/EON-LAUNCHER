const fs = require("node:fs");
const path = require("node:path");

const EXECUTABLE = "FortniteClient-Win64-Shipping.exe";
const SKIP = new Set([".git", "node_modules", "$recycle.bin", "system volume information"]);

function isFile(candidate) {
  try { return fs.statSync(candidate).isFile(); } catch { return false; }
}

function findFortniteExecutable(root, options = {}) {
  const start = path.resolve(String(root || ""));
  let rootStat;
  try { rootStat = fs.statSync(start); } catch { return null; }
  if (!rootStat.isDirectory()) return null;

  const candidates = [
    path.join(start, "FortniteGame", "Binaries", "Win64", EXECUTABLE),
    path.join(start, "Binaries", "Win64", EXECUTABLE),
    path.join(start, "Win64", EXECUTABLE),
    path.join(start, EXECUTABLE)
  ];
  for (const candidate of candidates) if (isFile(candidate)) return candidate;

  const maxDepth = Number.isInteger(options.maxDepth) ? options.maxDepth : 12;
  const maxDirectories = Number.isInteger(options.maxDirectories) ? options.maxDirectories : 50000;
  const queue = [{ dir: start, depth: 0 }];
  const visited = new Set();

  while (queue.length && visited.size < maxDirectories) {
    const current = queue.shift();
    const normalized = path.resolve(current.dir).toLowerCase();
    if (visited.has(normalized) || current.depth > maxDepth) continue;
    visited.add(normalized);

    let entries;
    try { entries = fs.readdirSync(current.dir, { withFileTypes: true }); } catch { continue; }

    for (const entry of entries) {
      if (entry.isFile() && entry.name.toLowerCase() === EXECUTABLE.toLowerCase()) {
        return path.join(current.dir, entry.name);
      }
    }

    const directories = entries
      .filter((entry) => entry.isDirectory() && !SKIP.has(entry.name.toLowerCase()))
      .map((entry) => ({ dir: path.join(current.dir, entry.name), depth: current.depth + 1, name: entry.name.toLowerCase() }))
      .sort((a, b) => {
        const priority = (name) => name === "fortnitegame" ? 0 : name === "binaries" ? 1 : name === "win64" ? 2 : 3;
        return priority(a.name) - priority(b.name) || a.name.localeCompare(b.name);
      });
    queue.push(...directories);
  }
  return null;
}

function detectBuildMetadata(root, executable) {
  const haystack = [String(root || ""), String(executable || "")].join(path.sep);
  const matches = [...haystack.matchAll(/\\+\\+Fortnite\\+Release-(\\d+(?:\\.\\d+)?|Cert)-CL-(\\d+)/gi)];
  if (matches.length) {
    const match = matches[matches.length - 1];
    let version = match[1];
    if (version !== "Cert" && /^\\d+\\.\\d$/.test(version)) version += "0";
    return {
      version,
      changelist: match[2],
      label: version === "Cert" ? "Fortnite Cert · CL " + match[2] : "Fortnite " + version + " · CL " + match[2]
    };
  }

  const candidates = [
    path.join(root, "FortniteGame", "Build", "Build.version"),
    path.join(root, "Engine", "Build", "Build.version"),
    path.join(path.dirname(executable || root), "..", "..", "..", "FortniteGame", "Build", "Build.version")
  ];
  for (const file of candidates) {
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      const major = Number(data.MajorVersion);
      const minor = Number(data.MinorVersion);
      const patch = Number(data.PatchVersion);
      const changelist = data.Changelist != null ? String(data.Changelist) : null;
      if ([major, minor, patch].every(Number.isFinite) && (major || minor || patch)) {
        const version = major + "." + minor + (patch ? "." + patch : "");
        return { version, changelist, label: "Fortnite " + version + (changelist ? " · CL " + changelist : "") };
      }
    } catch {}
  }
  return { version: "Unknown", changelist: null, label: "Fortnite build · version unknown" };
}

module.exports = { findFortniteExecutable, detectBuildMetadata };
