"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { backendName, projectParent, validateLibrary, fetchConnectionVersion } = require("../core/waBackend");
const { resolveAuthDir } = require("../conexão/sessao");

test("Baileys continua padrão; seleção explícita de Stone", () => {
  assert.equal(backendName({}), "baileys");
  assert.equal(backendName({ SOLUTION_WA_BACKEND: "STONE" }), "stone");
  assert.throws(() => backendName({ SOLUTION_WA_BACKEND: "outro" }));
});
test("redirecionamento restrito ao código do projeto", () => {
  assert.equal(projectParent(pathToFileURL(path.join(__dirname, "../core/startBot.js")).href), true);
  assert.equal(projectParent(pathToFileURL(path.join(__dirname, "../../node_modules/foo/index.js")).href), false);
  assert.equal(projectParent("node:fs"), false);
});
test("sessões separadas inclusive no Railway", () => {
  const old = resolveAuthDir({});
  const env = { SOLUTION_WA_BACKEND: "stone" };
  assert.notEqual(resolveAuthDir(env), old);
  assert.throws(() => resolveAuthDir({ ...env, STONE_AUTH_DIR: old }));
  assert.throws(() => resolveAuthDir({ ...env, STONE_AUTH_DIR: path.dirname(old) }));
  assert.throws(() => resolveAuthDir({ ...env, STONE_AUTH_DIR: "/tmp/auth/stone", AUTH_DIR: "/tmp/auth" }));
  assert.equal(resolveAuthDir({ ...env, RAILWAY_VOLUME_MOUNT_PATH: "/tmp/volume" }), "/tmp/volume/bot_auth_stone");
});
test("validação da interface e nomes de versão dos dois backends", async () => {
  assert.throws(() => validateLibrary({}), /export/);
  const sample = { default() {}, useMultiFileAuthState() {}, makeCacheableSignalKeyStore() {}, DisconnectReason: {}, Browsers: {}, proto: {}, DEFAULT_CONNECTION_CONFIG: { version: [2, 3000, 1] } };
  assert.equal(validateLibrary(sample), sample);
  assert.deepEqual(await fetchConnectionVersion({ ...sample, fetchLatestStoneWPPVersion: async () => ({ version: [2, 3000, 2] }) }), { version: [2, 3000, 2] });
  assert.deepEqual(await fetchConnectionVersion({ ...sample, fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 3] }) }), { version: [2, 3000, 3] });
});
