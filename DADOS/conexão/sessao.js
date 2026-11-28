const path = require("node:path");
const fs = require("node:fs");
const { backendName } = require("../core/waBackend");
const legacyDir = path.join(__dirname, "bot_auth");

function canonical(value) {
  const absolute = path.resolve(value);
  try { return fs.realpathSync(absolute); } catch (_) {
    const parent = path.dirname(absolute);
    return parent === absolute ? absolute : path.join(canonical(parent), path.basename(absolute));
  }
}

function overlaps(a, b) {
  const rel = path.relative(a, b);
  return rel === "" || (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep));
}

function resolveAuthDir(env = process.env) {
  if (backendName(env) !== "stone") return legacyDir;
  const candidate = path.resolve(env.STONE_AUTH_DIR || (env.RAILWAY_VOLUME_MOUNT_PATH
    ? path.join(env.RAILWAY_VOLUME_MOUNT_PATH, "bot_auth_stone")
    : path.join(__dirname, "bot_auth_stone")));
  const protectedDirs = [legacyDir, env.AUTH_DIR, env.RAILWAY_VOLUME_MOUNT_PATH && path.join(env.RAILWAY_VOLUME_MOUNT_PATH, "bot_auth")].filter(Boolean);
  for (const old of protectedDirs) {
    if (overlaps(canonical(old), canonical(candidate)) || overlaps(canonical(candidate), canonical(old))) {
      throw new Error("STONE_AUTH_DIR deve ser separado da sessão original do Baileys.");
    }
  }
  return candidate;
}

const authDir = resolveAuthDir();
const credsPath = path.join(authDir, "creds.json");
module.exports = { authDir, credsPath, resolveAuthDir };
