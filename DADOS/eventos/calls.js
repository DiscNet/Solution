"use strict";
const state = require("../MÓDULOS/functions/adminState");
const { isOwner } = require("../MÓDULOS/functions/permissions");

// AntiCall desativado por padrão; não bloqueia contatos nem atua em grupos.
function registerCallEvents(conn) {
  const seen = new Map();
  conn.ev.on("call", async calls => {
    if (!Array.isArray(calls)) return;
    try { if (!state.globalSettings().anticall) return; } catch (_) { return; }
    const now = Date.now();
    for (const [id, expiry] of seen) if (expiry <= now) seen.delete(id);
    for (const call of calls) {
      const from = call?.from;
      if (call?.status !== "offer" || !call.id || !from || call.isGroup || call.isGroupCall ||
          !/@(?:s\.whatsapp\.net|lid)$/.test(from) || call.fromMe ||
          isOwner({ key: { remoteJid: from, remoteJidAlt: call.callerPn } }) ||
          seen.has(call.id) || typeof conn.rejectCall !== "function") continue;
      if (seen.size >= 256) seen.delete(seen.keys().next().value);
      seen.set(call.id, now + 60000);
      try {
        // O Stone coordena a recusa no motor ativo, quando disponível.
        if (typeof conn.calls?.rejectCall === "function") await conn.calls.rejectCall(call.id);
        else await conn.rejectCall(call.id, from);
      } catch (error) {
        console.warn("[ANTICALL]", error?.code || "Falha ao recusar chamada");
      }
    }
  });
}
module.exports = { registerCallEvents };
