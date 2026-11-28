"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { startOwnerCall, endOwnerCall, disposeCallSession } = require("../MÓDULOS/functions/callSession");
function fixture() {
  const calls = new EventEmitter(), ev = new EventEmitter(), log = [];
  calls.enableVoip = async () => ({ startCall: true, audioFiles: true });
  calls.startCall = async params => { log.push(["start", params]); return "call-1"; };
  calls.getCall = () => null;
  calls.loadAudio = async (...args) => { log.push(["audio", ...args]); };
  calls.endCall = async id => { log.push(["end", id]); };
  return { conn: { calls, ev }, calls, ev, log };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
test("PlayCall carrega áudio uma vez somente após estado conectado e limpa recursos", async () => {
  const { conn, calls, log } = fixture();
  let disposed = 0;
  await startOwnerCall(conn, "123@s.whatsapp.net", { prepareAudio: async () => ({ file: "test.mp3", dispose: async () => { disposed++; } }) });
  calls.emit("state", { callId: "call-1", status: "ringing" });
  calls.emit("state", { callId: "other", status: "connected" });
  assert.equal(log.length, 1);
  calls.emit("state", { callId: "call-1", status: "connected" });
  calls.emit("state", { callId: "call-1", status: "connected" });
  await tick();
  assert.deepEqual(log[1], ["audio", "call-1", "test.mp3"]);
  assert.equal(log.length, 2);
  calls.emit("state", { callId: "call-1", status: "ended" });
  await tick();
  assert.equal(disposed, 1);
  assert.equal(calls.listenerCount("state"), 0);
  assert.equal(await endOwnerCall(conn), false);
});
test("chamada duplicada é recusada e desconexão remove listeners", async () => {
  const { conn, calls, ev } = fixture();
  await startOwnerCall(conn, "123@s.whatsapp.net");
  await assert.rejects(startOwnerCall(conn, "123@s.whatsapp.net"), /Já existe/);
  ev.emit("connection.update", { connection: "close" });
  await tick();
  assert.equal(calls.listenerCount("state"), 0);
  assert.equal(await endOwnerCall(conn), false);
  await disposeCallSession(conn);
});
test("não prepara mídia se VoIP não suporta arquivos", async () => {
  const { conn, calls, ev } = fixture();
  calls.enableVoip = async () => ({ startCall: true, audioFiles: false });
  let called = false;
  await assert.rejects(startOwnerCall(conn, "123@s.whatsapp.net", { prepareAudio: async () => { called = true; } }), /VoIP indisponível/);
  assert.equal(called, false);
  assert.equal(ev.listenerCount("connection.update"), 0);
});
test("endcall solicita encerramento e permite nova chamada", async () => {
  const { conn, log } = fixture();
  await startOwnerCall(conn, "123@s.whatsapp.net");
  assert.equal(await endOwnerCall(conn), true);
  assert.deepEqual(log[1], ["end", "call-1"]);
  await startOwnerCall(conn, "123@s.whatsapp.net");
  await disposeCallSession(conn);
});

test("estado timeout encerra a sessão como no Tokito", async () => {
  const { conn, calls } = fixture();
  await startOwnerCall(conn, "123@s.whatsapp.net");
  calls.emit("state", { callId: "call-1", status: "timeout" });
  await tick();
  assert.equal(calls.listenerCount("state"), 0);
  assert.equal(await endOwnerCall(conn), false);
});
