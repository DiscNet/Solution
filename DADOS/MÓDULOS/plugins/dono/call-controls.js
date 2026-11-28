"use strict";
const { backendName } = require("../../../core/waBackend");
const state = require("../../functions/adminState");
const { isOwner } = require("../../functions/permissions");
const locks = new WeakSet();
const active = new WeakMap();

function command(name, usage, description, handler) {
  return {
    name, aliases: [], menuCategory: "Dono", menuSection: "Chamadas",
    usage, description, permissions: { owner: true, private: true },
    async execute(conn, msg, args = [], from) {
      if (!isOwner(msg) || !/@(?:s\.whatsapp\.net|lid)$/.test(from || "")) return;
      const reply = text => conn.sendMessage(from, { text });
      try { await handler({ conn, msg, args, from, reply }); }
      catch (error) {
        console.warn("[CALL]", error?.code || "Falha na operação");
        await reply("Não foi possível concluir a operação de chamada. Consulte .callstatus.");
      }
    }
  };
}

async function enable(conn) {
  if (!conn.calls || typeof conn.calls.enableVoip !== "function") throw new Error("Stone indisponível");
  return conn.calls.enableVoip({ maxConcurrentCalls: 1 });
}

function peer(msg, from) {
  const alt = msg?.key?.remoteJidAlt;
  return typeof alt === "string" && alt.endsWith("@s.whatsapp.net") ? alt : from;
}

module.exports = [
  command("callstatus", "callstatus [on]", "Consulta ou inicializa o motor experimental de chamadas.", async ({ conn, args, reply }) => {
    if (args[0] === "on" && conn.calls) await enable(conn);
    const caps = conn.calls?.getCapabilities?.() || {};
    const status = conn.calls?.getVoipStatus?.() || {};
    await reply(["Backend: " + backendName(), "VoIP inicializado: " + (status.initialized ? "sim" : "não"),
      "Iniciar: " + (caps.startCall ? "disponível" : "indisponível"),
      "Atender: " + (caps.acceptCall ? "disponível" : "indisponível"),
      "Áudio: " + (caps.audioFiles ? "disponível" : "indisponível"),
      "Link: " + (typeof conn.createCallLink === "function" ? "disponível" : "indisponível"),
      "AntiCall: " + (state.globalSettings().anticall ? "ativado" : "desativado"),
      "VoIP experimental; disponibilidade não comprova conexão."].join("\n"));
  }),
  command("anticall", "anticall 1/0", "Recusa chamadas privadas de não proprietários.", async ({ args, reply }) => {
    if (!["1", "0"].includes(args[0])) return reply("Uso: .anticall 1/0");
    state.update(data => { data.global.anticall = args[0] === "1"; });
    await reply("AntiCall " + (args[0] === "1" ? "ativado" : "desativado") + ".");
  }),
  command("linkchamada", "linkchamada audio|video", "Gera um link de chamada.", async ({ conn, args, reply }) => {
    const type = args[0];
    if (!["audio", "video"].includes(type)) return reply("Uso: .linkchamada audio|video");
    if (typeof conn.createCallLink !== "function") return reply("Link de chamada indisponível.");
    const token = await conn.createCallLink(type);
    if (!token) throw new Error("Link vazio");
    const url = String(token);
    if (!/^[A-Za-z0-9_-]+$/.test(url) && !/^https:\/\/call\.whatsapp\.com\/(?:voice\/|video\/)?[A-Za-z0-9_-]+$/.test(url)) throw new Error("Link inválido");
    await reply(url.startsWith("https://") ? url : "https://call.whatsapp.com/" + (type === "video" ? "video/" : "voice/") + url);
  }),
  command("call", "call", "Inicia chamada de áudio para o próprio dono, no privado.", async ({ conn, msg, from, reply }) => {
    if (!conn.calls) return reply("Ative o backend Stone para realizar chamadas.");
    if (locks.has(conn) || active.has(conn)) return reply("Já existe uma chamada em andamento.");
    locks.add(conn);
    let listener;
    try {
      const caps = await enable(conn);
      if (!caps.startCall) return reply("Motor de chamada indisponível.");
      const id = await conn.calls.startCall({ peerJid: peer(msg, from), isVideo: false });
      active.set(conn, id);
      listener = event => {
        if (String(event?.callId || event?.id) !== String(id)) return;
        if (event.status === "ended" || event.stateData?.state === "ended") {
          active.delete(conn);
          conn.calls.off("state", listener);
        }
      };
      conn.calls.on("state", listener);
      const current = conn.calls.getCall?.(id);
      if (current) listener(current);
      await reply("Solicitação de chamada enviada. A conexão depende do WhatsApp.");
    } finally { locks.delete(conn); }
  }),
  command("endcall", "endcall", "Encerra a chamada iniciada pelo comando call.", async ({ conn, reply }) => {
    const id = active.get(conn);
    if (!id || !conn.calls) return reply("Nenhuma chamada iniciada pelo comando.");
    await conn.calls.endCall(id);
    active.delete(conn);
    await reply("Encerramento solicitado.");
  })
];
