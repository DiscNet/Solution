"use strict";
// Estado fora do plugin para sobreviver ao hot reload de comandos.
const sessions = new WeakMap();
const connectedStates = new Set(["connected", "established", "in_call", "active", "media_connected"]);
const finalStates = new Set(["ended", "terminate", "terminated", "reject", "rejected", "declined", "timeout", "failed"]);

async function enable(conn) {
  if (typeof conn.calls?.enableVoip !== "function") throw new Error("Stone indisponível");
  return conn.calls.enableVoip({ maxConcurrentCalls: 1 });
}
function notify(session, text) {
  if (!session.closed && session.notify) Promise.resolve().then(() => session.notify(text)).catch(() => {});
}
async function disposeAudio(audio) {
  if (audio) await Promise.resolve().then(() => audio.dispose()).catch(() => {});
}
async function release(session) {
  if (session.closed) return;
  session.closed = true;
  const { conn } = session;
  if (sessions.get(conn) === session) sessions.delete(conn);
  try { conn.calls?.off?.("state", session.listener); } catch (_) {}
  try { conn.ev?.off?.("connection.update", session.onConnection); } catch (_) {}
  const audio = session.audio;
  session.audio = null;
  // Não apagar um arquivo ainda sendo decodificado. loadTrack limpa no finally.
  if (audio !== session.inFlight) await disposeAudio(audio);
}
function disposeCallSession(conn) {
  const session = sessions.get(conn);
  return session ? release(session) : Promise.resolve();
}

async function loadTrack(session, audio) {
  if (session.closed || session.ending || !session.connected || !session.id || session.inFlight) {
    throw new Error("Chamada indisponível");
  }
  const previous = session.audio;
  session.inFlight = audio;
  let installed = false;
  try {
    await session.conn.calls.loadAudio(session.id, audio.file);
    if (session.closed || session.ending) throw new Error("Conexão encerrada");
    session.audio = audio;
    session.loaded = true;
    installed = true;
    if (previous !== audio) await disposeAudio(previous);
  } finally {
    if (!installed && (session.closed || audio !== previous)) await disposeAudio(audio);
    session.inFlight = null;
  }
}

async function loadPending(session) {
  if (session.closed || session.ending || !session.connected || !session.audio ||
      session.preparing || session.inFlight || session.loaded) return;
  const pending = session.audio;
  // Uma tentativa por arquivo; novos .playcall podem recuperar uma falha.
  session.loaded = true;
  try {
    await loadTrack(session, pending);
    notify(session, "Áudio carregado. A entrega depende da conexão VoIP.");
  } catch (_) {
    if (!session.closed) notify(session, "A chamada foi atendida, mas o áudio não pôde ser carregado.");
  }
}

async function handleState(session, event) {
  if (session.closed || !session.id || String(event?.callId || event?.id) !== String(session.id)) return;
  const status = String(event.stateData?.state || event.status || "").toLowerCase();
  if (finalStates.has(status)) {
    notify(session, "Chamada finalizada.");
    return release(session);
  }
  if (!connectedStates.has(status)) return;
  session.connected = true;
  await loadPending(session);
}

async function startOwnerCall(conn, peerJid, { prepareAudio, notify: onNotify } = {}) {
  if (sessions.has(conn)) throw new Error("Já existe chamada em preparação ou ativa");
  if (!/@(?:s\.whatsapp\.net|lid)$/.test(peerJid || "")) throw new Error("Destino inválido");
  const session = { conn, peerJid, notify: onNotify, closed: false, ending: false, id: null,
    audio: null, inFlight: null, loaded: false, connected: false, preparing: true, caps: null };
  sessions.set(conn, session);
  session.listener = event => { void handleState(session, event).catch(() => {}); };
  session.onConnection = update => { if (update?.connection === "close") void release(session); };
  try {
    conn.ev.on("connection.update", session.onConnection);
    const caps = await enable(conn);
    session.caps = caps;
    if (session.closed || !caps.startCall || (prepareAudio && !caps.audioFiles)) throw new Error("VoIP indisponível");
    if (prepareAudio) {
      const audio = await prepareAudio();
      if (session.closed) { await disposeAudio(audio); throw new Error("Conexão encerrada"); }
      session.audio = audio;
    }
    conn.calls.on("state", session.listener);
    session.id = await conn.calls.startCall({ peerJid, isVideo: false });
    if (!session.id || session.closed) throw new Error("Chamada indisponível");
    session.preparing = false;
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

// Primeiro playcall cria uma chamada; os seguintes usam o mesmo callId.
// Não adota chamadas de outros contatos e nunca disca novamente após uma troca falhar.
async function playOwnerAudio(conn, peerJid, { prepareAudio, notify: onNotify } = {}) {
  if (typeof prepareAudio !== "function") throw new Error("Áudio inválido");
  const session = sessions.get(conn);
  if (!session) {
    const id = await startOwnerCall(conn, peerJid, { prepareAudio, notify: onNotify });
    return { id, mode: "started" };
  }
  if (session.peerJid !== peerJid) throw new Error("A chamada ativa pertence a outro destinatário.");
  if (session.closed || session.ending || !session.id) throw new Error("Chamada indisponível");
  if (session.preparing || session.inFlight) throw new Error("Já existe um áudio sendo preparado ou carregado.");
  if (!session.caps?.audioFiles) throw new Error("VoIP indisponível");
  session.preparing = true;
  let audio;
  let transferred = false;
  try {
    audio = await prepareAudio();
    if (session.closed || session.ending) throw new Error("Conexão encerrada");
    session.notify = onNotify || session.notify;
    if (session.connected) {
      // A partir daqui loadTrack assume a responsabilidade pelo arquivo.
      transferred = true;
      await loadTrack(session, audio);
      return { id: session.id, mode: "replaced" };
    }
    const previous = session.audio;
    session.audio = audio;
    session.loaded = false;
    transferred = true;
    await disposeAudio(previous);
    return { id: session.id, mode: "pending" };
  } finally {
    if (!transferred) await disposeAudio(audio);
    session.preparing = false;
    // Pode ter sido atendida enquanto o novo arquivo era preparado.
    await loadPending(session);
  }
}

async function endOwnerCall(conn) {
  const session = sessions.get(conn);
  if (!session || !session.id || session.ending) return false;
  session.ending = true;
  try {
    await conn.calls.endCall(session.id);
    await release(session);
    return true;
  } catch (error) {
    session.ending = false;
    await loadPending(session);
    throw error;
  }
}
function ownerCallStatus(conn) {
  const session = sessions.get(conn);
  if (!session || session.closed) return "nenhuma";
  if (session.ending) return "encerrando";
  if (session.connected) return session.preparing || session.inFlight ? "conectada (preparando áudio)" : "conectada";
  return session.id ? "aguardando atendimento" : "preparando";
}
module.exports = { enable, startOwnerCall, playOwnerAudio, endOwnerCall, disposeCallSession, ownerCallStatus };
