"use strict";
// Estado fora do plugin para sobreviver ao hot reload de comandos.
const sessions = new WeakMap();
const connectedStates = new Set(["connected", "established", "in_call", "active", "media_connected"]);
async function enable(conn) {
  if (typeof conn.calls?.enableVoip !== "function") throw new Error("Stone indisponível");
  return conn.calls.enableVoip({ maxConcurrentCalls: 1 });
}
function notify(session, text) {
  if (!session.closed && session.notify) Promise.resolve().then(() => session.notify(text)).catch(() => {});
}
async function release(session) {
  session.closed = true;
  const { conn } = session;
  if (sessions.get(conn) === session) sessions.delete(conn);
  try { conn.calls?.off?.("state", session.listener); } catch (_) {}
  try { conn.ev?.off?.("connection.update", session.onConnection); } catch (_) {}
  const audio = session.audio;
  session.audio = null;
  if (audio) await Promise.resolve().then(() => audio.dispose()).catch(() => {});
}
function disposeCallSession(conn) {
  const session = sessions.get(conn);
  return session ? release(session) : Promise.resolve();
}
async function handleState(session, event) {
  if (session.closed || !session.id || String(event?.callId || event?.id) !== String(session.id)) return;
  const status = String(event.stateData?.state || event.status || "").toLowerCase();
  if (["ended", "terminate", "terminated", "reject", "rejected", "declined", "timeout", "failed"].includes(status)) {
    notify(session, "Chamada finalizada.");
    return release(session);
  }
  if (!connectedStates.has(status) || !session.audio || session.loading || session.loaded) return;
  session.loading = true;
  try {
    await session.conn.calls.loadAudio(session.id, session.audio.file);
    session.loaded = true;
    notify(session, "Áudio carregado. A entrega depende da conexão VoIP.");
  } catch (_) {
    session.loaded = true;
    notify(session, "A chamada foi atendida, mas o áudio não pôde ser carregado.");
  } finally { session.loading = false; }
}
async function startOwnerCall(conn, peerJid, { prepareAudio, notify: onNotify } = {}) {
  if (sessions.has(conn)) throw new Error("Já existe chamada em preparação ou ativa");
  if (!/@(?:s\.whatsapp\.net|lid)$/.test(peerJid || "")) throw new Error("Destino inválido");
  const session = { conn, notify: onNotify, closed: false, id: null, audio: null, loading: false, loaded: false };
  sessions.set(conn, session);
  session.listener = event => { void handleState(session, event).catch(() => {}); };
  session.onConnection = update => { if (update?.connection === "close") void release(session); };
  try {
    conn.ev.on("connection.update", session.onConnection);
    const caps = await enable(conn);
    if (session.closed || !caps.startCall || (prepareAudio && !caps.audioFiles)) throw new Error("VoIP indisponível");
    if (prepareAudio) {
      const audio = await prepareAudio();
      if (session.closed) { await audio.dispose(); throw new Error("Conexão encerrada"); }
      session.audio = audio;
    }
    conn.calls.on("state", session.listener);
    session.id = await conn.calls.startCall({ peerJid, isVideo: false });
    if (!session.id || session.closed) throw new Error("Chamada indisponível");
    const current = conn.calls.getCall?.(session.id);
    if (current) await handleState(session, current);
    return session.id;
  } catch (error) {
    if (session.id) {
      try { await conn.calls.endCall(session.id); } catch (_) {}
    }
    await release(session);
    throw error;
  }
}
async function endOwnerCall(conn) {
  const session = sessions.get(conn);
  if (!session || !session.id) return false;
  await conn.calls.endCall(session.id);
  await release(session);
  return true;
}
module.exports = { enable, startOwnerCall, endOwnerCall, disposeCallSession };
