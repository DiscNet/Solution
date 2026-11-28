"use strict";
const { backendName } = require("../../../core/waBackend");
const state = require("../../functions/adminState");
const { isOwner } = require("../../functions/permissions");
const { enable, startOwnerCall, playOwnerAudio, endOwnerCall, ownerCallStatus } = require("../../functions/callSession");
const { quotedAudioSource } = require("../../functions/callQuotedAudio");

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
        const detail = error?.message;
      const known = ["Não foi possível resolver o telefone do dono (LID).", "Não é possível ligar para a própria conta do bot.", "Já existe chamada em preparação ou ativa", "VoIP indisponível", "Chamada indisponível", "Conexão encerrada", "A chamada ativa pertence a outro destinatário.", "Já existe um áudio sendo preparado ou carregado.", "Áudio acima do limite de 80 MB.", "O áudio respondido está vazio.", "Não foi possível baixar o áudio respondido. Tente reenviá-lo."];
      await reply(known.includes(detail) ? detail : "Não foi possível concluir a operação de chamada. Consulte .callstatus.");
      }
    }
  };
}

function normalizeJid(value) {
  return String(value || "").trim().replace(/:\d+(?=@)/, "");
}
async function peer(conn, msg, from) {
  const ids = [msg?.key?.remoteJidAlt, msg?.key?.remoteJid, from].map(normalizeJid);
  let pn = ids.find(id => /^\d+@s\.whatsapp\.net$/.test(id));
  if (!pn) {
    const map = conn.signalRepository?.lidMapping;
    for (const id of ids.filter(id => /^\d+@lid$/.test(id))) {
      try {
        const found = normalizeJid(await map?.getPNForLID?.(id));
        if (/^\d+@s\.whatsapp\.net$/.test(found)) { pn = found; break; }
      } catch (_) {}
    }
  }
  if (!pn) throw new Error("Não foi possível resolver o telefone do dono (LID).");
  if ([conn.user?.id, conn.user?.lid].map(normalizeJid).includes(pn)) throw new Error("Não é possível ligar para a própria conta do bot.");
  return pn;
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
      "Transporte: " + (status.transport || "não inicializado"),
      "Chamada atual: " + ownerCallStatus(conn),
      "Erro VoIP: " + (status.error?.code || "nenhum"),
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
    await startOwnerCall(conn, await peer(conn, msg, from), { notify: reply });
    await reply("Solicitação de chamada enviada. A conexão depende do WhatsApp.");
  }),
  command("playcall", "playcall [música ou link] (ou responda a um áudio)", "Reproduz ou troca áudio autorizado na chamada privada ativa do próprio dono.", async ({ conn, msg, args, from, reply }) => {
    const input = args.join(" ").trim();
    // Com argumentos, mantém a busca anterior; sem argumentos usa o áudio respondido.
    const quoted = input ? null : quotedAudioSource(msg);
    if (!input && !quoted) return reply("Uso: .playcall música ou link, ou responda a um áudio com .playcall.");
    if (!conn.calls) return reply("Ative o backend Stone para reproduzir áudio em chamada.");
    const { prepareCallAudio, prepareQuotedCallAudio } = require("../../functions/callAudio");
    const result = await playOwnerAudio(conn, await peer(conn, msg, from), {
      prepareAudio: () => quoted ? prepareQuotedCallAudio(quoted) : prepareCallAudio(input),
      notify: reply
    });
    await reply(result.mode === "replaced" ? "Novo áudio carregado na mesma chamada." :
      result.mode === "pending" ? "Áudio atualizado; será carregado após o atendimento." :
      "Solicitação de chamada enviada. O áudio será carregado após o atendimento.");
  }),
  command("endcall", "endcall", "Encerra a chamada iniciada por call ou playcall.", async ({ conn, reply }) => {
    if (!await endOwnerCall(conn)) return reply("Nenhuma chamada iniciada pelo comando.");
    await reply("Encerramento solicitado.");
  })
];
