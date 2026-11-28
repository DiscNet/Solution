"use strict";
const path = require("node:path");
const { fileURLToPath } = require("node:url");
const { registerHooks } = require("node:module");
const sourceRoot = path.resolve(__dirname, "..");
const OFFICIAL = "@whiskeysockets/baileys";
const STONE = "@stone-wpp/ofc";
let installed = false;
let library;

function backendName(env = process.env) {
  const value = String(env.SOLUTION_WA_BACKEND || "baileys").trim().toLowerCase();
  if (value !== "baileys" && value !== "stone") {
    throw new Error("SOLUTION_WA_BACKEND deve ser baileys ou stone.");
  }
  return value;
}

function projectParent(parentURL) {
  if (!parentURL || !parentURL.startsWith("file:")) return false;
  const rel = path.relative(sourceRoot, fileURLToPath(parentURL));
  return rel !== "" && !path.isAbsolute(rel) && rel !== ".." &&
    !rel.startsWith(".." + path.sep) && !rel.split(path.sep).includes("node_modules");
}

function validateLibrary(value) {
  for (const name of ["default", "useMultiFileAuthState", "makeCacheableSignalKeyStore"]) {
    if (typeof value[name] !== "function") throw new Error("Backend WhatsApp sem export " + name);
  }
  for (const name of ["DisconnectReason", "Browsers", "proto", "DEFAULT_CONNECTION_CONFIG"]) {
    if (!value[name]) throw new Error("Backend WhatsApp sem export " + name);
  }
  return value;
}

function getLibrary() {
  if (library) return library;
  const name = backendName();
  try {
    library = validateLibrary(name === "stone" ? require(STONE) : require(OFFICIAL));
    return library;
  } catch (cause) {
    if (name !== "stone") throw cause;
    throw new Error("Stone indisponível. Instale as dependências opcionais e execute npm run check:stone. Para voltar, use SOLUTION_WA_BACKEND=baileys.", { cause });
  }
}

function installBackend() {
  if (backendName() !== "stone" || installed) return;
  // Carrega e valida antes de redirecionar qualquer import do projeto.
  getLibrary();
  if (typeof registerHooks !== "function") throw new Error("Stone requer Node com module.registerHooks (use a versão indicada no package.json).");
  registerHooks({
    resolve(specifier, context, nextResolve) {
      // Somente imports diretos do Solution; não altera dependências de terceiros.
      if (specifier === OFFICIAL && projectParent(context.parentURL)) {
        return nextResolve(STONE, context);
      }
      return nextResolve(specifier, context);
    }
  });
  installed = true;
}

async function fetchConnectionVersion(value = getLibrary()) {
  const fetchVersion = value.fetchLatestStoneWPPVersion || value.fetchLatestBaileysVersion || value.fetchLatestWaWebVersion;
  if (typeof fetchVersion === "function") return fetchVersion();
  return { version: value.DEFAULT_CONNECTION_CONFIG.version, isLatest: false };
}

function socketOptions({ registered = false } = {}) {
  if (backendName() !== "stone") return {};
  // O Tokito usa Web no pareamento e um perfil Android na sessão registrada.
  const { Browsers } = getLibrary();
  const browser = registered && typeof Browsers.android === "function"
    ? Browsers.android(process.env.STONE_WHATSAPP_TYPE === "business" ? "SMB_ANDROID" : "13")
    : ["Linux", "Opera", "10.0.22631"];
  return { browser, mobile: false, fireInitQueries: true, emitOwnEvents: false,
    downloadHistory: false, retryRequestDelayMs: 5000, maxMsgRetryCount: 5 };
}

module.exports = { backendName, getLibrary, installBackend, fetchConnectionVersion, projectParent, validateLibrary, socketOptions };
