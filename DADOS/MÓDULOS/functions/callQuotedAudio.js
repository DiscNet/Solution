"use strict";
const MAX_AUDIO_BYTES = 80 * 1024 * 1024;

function unwrap(content) {
  let current = content;
  for (let i = 0; i < 8 && current && typeof current === "object"; i++) {
    // Não tenta recuperar mídia de visualização única.
    if (current.viewOnceMessage || current.viewOnceMessageV2 || current.viewOnceMessageV2Extension) return null;
    const nested = current.ephemeralMessage?.message || current.documentWithCaptionMessage?.message;
    if (!nested) return current;
    if (nested === current) return null;
    current = nested;
  }
  return null;
}

function quotedAudioSource(msg) {
  const current = unwrap(msg?.message);
  if (!current) return null;
  const context = current.extendedTextMessage?.contextInfo || current.documentMessage?.contextInfo ||
    current.imageMessage?.contextInfo || current.videoMessage?.contextInfo;
  const quoted = unwrap(context?.quotedMessage);
  if (!quoted) return null;
  if (quoted.audioMessage && !quoted.audioMessage.viewOnce) {
    return { media: quoted.audioMessage, downloadType: "audio" };
  }
  const document = quoted.documentMessage;
  if (document && !document.viewOnce && /^audio\//i.test(String(document.mimetype || ""))) {
    return { media: document, downloadType: "document" };
  }
  return null;
}

async function downloadQuotedAudio(source, download) {
  if (!source?.media || !["audio", "document"].includes(source.downloadType)) {
    throw new Error("Responda a um áudio ou mensagem de voz com .playcall.");
  }
  if (Number(source.media.fileLength || 0) > MAX_AUDIO_BYTES) {
    throw new Error("Áudio acima do limite de 80 MB.");
  }
  let stream;
  try {
    stream = await download(source.media, source.downloadType);
  } catch (cause) {
    throw new Error("Não foi possível baixar o áudio respondido. Tente reenviá-lo.", { cause });
  }
  const chunks = [];
  let length = 0;
  try {
    for await (const chunk of stream) {
      const buffer = Buffer.from(chunk);
      length += buffer.length;
      if (length > MAX_AUDIO_BYTES) throw new Error("Áudio acima do limite de 80 MB.");
      chunks.push(buffer);
    }
  } catch (cause) {
    if (cause.message === "Áudio acima do limite de 80 MB.") throw cause;
    throw new Error("Não foi possível baixar o áudio respondido. Tente reenviá-lo.", { cause });
  } finally {
    stream?.destroy?.();
  }
  if (!length) throw new Error("O áudio respondido está vazio.");
  return Buffer.concat(chunks, length);
}

module.exports = { quotedAudioSource, downloadQuotedAudio, MAX_AUDIO_BYTES };
