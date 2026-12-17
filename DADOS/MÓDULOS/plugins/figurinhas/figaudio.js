'use strict';
const system = require('../../functions/stickerAudio');
const permissions = require('../../functions/permissions');

const commands = [
  {
    name: 'rgfigaudio',
    aliases: [],
    permissions: { owner: true },
    description: 'Registra a figurinha usada nos envios com áudio.',
    async execute(conn, msg, args, from) {
      if (!permissions.isOwner(msg)) return conn.sendMessage(from, { text: 'Este comando é exclusivo do dono.' }, { quoted: msg });
      try {
        await system.registerSticker(conn, msg);
        return conn.sendMessage(from, { text: 'Figurinha registrada. Responda a um áudio com .figaudio.' }, { quoted: msg });
      } catch (error) {
        return conn.sendMessage(from, { text: 'Não foi possível registrar: ' + error.message }, { quoted: msg });
      }
    }
  },
  {
    name: 'figaudio',
    description: 'Cria uma figurinha sonora com vídeo, áudio respondido ou música por nome ou link do YouTube.',
    async execute(conn, msg, args, from) {
      try {
        const sources = system.currentMedia(msg);
        const media = sources.audio || sources.video;
        await system.sendStickerAudio(conn, from, msg, media, args.join(' '));
      } catch (error) {
        return conn.sendMessage(from, { text: 'Não foi possível enviar: ' + error.message }, { quoted: msg });
      }
    }
  },
  {
    name: 'verfigaudio',
    description: 'Visualiza a figurinha sonora registrada.',
    async execute(conn, msg, args, from) {
      try { return await system.viewSticker(conn, from, msg); }
      catch (error) { return conn.sendMessage(from, { text: error.message }, { quoted: msg }); }
    }
  },
  {
    name: 'delfigaudio',
    permissions: { owner: true },
    description: 'Remove a figurinha sonora registrada.',
    async execute(conn, msg, args, from) {
      if (!permissions.isOwner(msg)) return conn.sendMessage(from, { text: 'Este comando é exclusivo do dono.' }, { quoted: msg });
      const removed = system.removeSticker();
      return conn.sendMessage(from, { text: removed ? 'Registro removido.' : 'Não há figurinha registrada.' }, { quoted: msg });
    }
  }
];
module.exports = { commands };
