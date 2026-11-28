"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { startOwnerCall, playOwnerAudio, endOwnerCall, disposeCallSession, ownerCallStatus } = require("../MÓDULOS/functions/callSession");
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

function audioTrack(file, disposed) {
  return async () => ({ file, dispose: async () => { disposed.push(file); } });
}
test("reutiliza callId para três áudios, inclusive depois de .call", async () => {
  const { conn, calls, log } = fixture();
  const disposed = [];
  await startOwnerCall(conn, "123@s.whatsapp.net");
  calls.emit("state", { callId: "call-1", status: "connected" });
  await tick();
  for (const file of ["a.mp3", "b.mp3", "c.mp3"]) {
    const result = await playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: audioTrack(file, disposed) });
    assert.deepEqual(result, { id: "call-1", mode: "replaced" });
  }
  assert.deepEqual(log.filter(x => x[0] === "start").length, 1);
  assert.deepEqual(log.filter(x => x[0] === "audio").map(x => x.slice(1)), [["call-1", "a.mp3"], ["call-1", "b.mp3"], ["call-1", "c.mp3"]]);
  assert.deepEqual(disposed, ["a.mp3", "b.mp3"]);
  assert.equal(ownerCallStatus(conn), "conectada");
  await endOwnerCall(conn);
  assert.deepEqual(disposed, ["a.mp3", "b.mp3", "c.mp3"]);
});
test("troca faixa pendente antes de atendimento sem tocar duas vezes", async () => {
  const { conn, calls, log } = fixture();
  const disposed = [];
  assert.equal((await playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: audioTrack("a.mp3", disposed) })).mode, "started");
  assert.equal((await playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: audioTrack("b.mp3", disposed) })).mode, "pending");
  assert.deepEqual(disposed, ["a.mp3"]);
  calls.emit("state", { callId: "call-1", status: "connected" });
  calls.emit("state", { callId: "call-1", status: "active" });
  await tick();
  assert.deepEqual(log.filter(x => x[0] === "audio"), [["audio", "call-1", "b.mp3"]]);
  await endOwnerCall(conn);
});
test("falha na troca não encerra chamada e permite tentar outro áudio", async () => {
  const { conn, calls, log } = fixture();
  const disposed = [];
  await startOwnerCall(conn, "123@s.whatsapp.net");
  calls.emit("state", { callId: "call-1", status: "connected" });
  await playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: audioTrack("a.mp3", disposed) });
  const load = calls.loadAudio;
  calls.loadAudio = async () => { throw Error("decode"); };
  await assert.rejects(playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: audioTrack("b.mp3", disposed) }), /decode/);
  assert.deepEqual(disposed, ["b.mp3"]);
  assert.equal(ownerCallStatus(conn), "conectada");
  calls.loadAudio = load;
  await playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: audioTrack("c.mp3", disposed) });
  assert.equal(log.filter(x => x[0] === "start").length, 1);
  assert.deepEqual(disposed, ["b.mp3", "a.mp3"]);
  await endOwnerCall(conn);
});
test("desconexão durante conversão descarta arquivo novo e não redisca", async () => {
  const { conn, calls, ev, log } = fixture();
  const disposed = [];
  await startOwnerCall(conn, "123@s.whatsapp.net");
  calls.emit("state", { callId: "call-1", status: "connected" });
  let finish;
  const pending = playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: () => new Promise(resolve => { finish = resolve; }) });
  ev.emit("connection.update", { connection: "close" });
  finish(await audioTrack("late.mp3", disposed)());
  await assert.rejects(pending, /Conexão encerrada/);
  assert.deepEqual(disposed, ["late.mp3"]);
  assert.equal(log.length, 1);
});
test("protege contra trocas simultâneas e destinatário diferente", async () => {
  const { conn, calls } = fixture();
  const disposed = [];
  await startOwnerCall(conn, "123@s.whatsapp.net");
  calls.emit("state", { callId: "call-1", status: "connected" });
  await assert.rejects(playOwnerAudio(conn, "456@s.whatsapp.net", { prepareAudio: audioTrack("other.mp3", disposed) }), /outro destinatário/);
  let finish;
  const pending = playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: () => new Promise(resolve => { finish = resolve; }) });
  await assert.rejects(playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: audioTrack("duplicate.mp3", disposed) }), /sendo preparado/);
  finish(await audioTrack("a.mp3", disposed)());
  await pending;
  await endOwnerCall(conn);
});
test("atendimento durante preparação do segundo áudio carrega apenas o novo", async () => {
  const { conn, calls, log } = fixture();
  const disposed = [];
  await playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: audioTrack("a.mp3", disposed) });
  let finish;
  const pending = playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: () => new Promise(resolve => { finish = resolve; }) });
  calls.emit("state", { callId: "call-1", status: "active" });
  finish(await audioTrack("b.mp3", disposed)());
  await pending;
  assert.deepEqual(log.filter(x => x[0] === "audio"), [["audio", "call-1", "b.mp3"]]);
  assert.deepEqual(disposed, ["a.mp3"]);
  await endOwnerCall(conn);
});
test("encerramento durante loadAudio aguarda a decodificação para apagar arquivo", async () => {
  const { conn, calls } = fixture();
  const disposed = [];
  await startOwnerCall(conn, "123@s.whatsapp.net");
  calls.emit("state", { callId: "call-1", status: "connected" });
  let finish;
  calls.loadAudio = () => new Promise(resolve => { finish = resolve; });
  const pending = playOwnerAudio(conn, "123@s.whatsapp.net", { prepareAudio: audioTrack("a.mp3", disposed) });
  await tick();
  await endOwnerCall(conn);
  assert.deepEqual(disposed, []);
  finish();
  await assert.rejects(pending, /Conexão encerrada/);
  assert.deepEqual(disposed, ["a.mp3"]);
});
