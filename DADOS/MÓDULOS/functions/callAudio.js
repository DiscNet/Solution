"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { writableTempDir, execFileCompat } = require("./runtimeCompat");
const { downloadQuotedAudio, MAX_AUDIO_BYTES } = require("./callQuotedAudio");
async function prepareAudioBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_AUDIO_BYTES) {
    throw new Error("Áudio inválido ou acima do limite");
  }
  const folder = await fs.mkdtemp(path.join(writableTempDir("solution"), "call-"));
  const inputFile = path.join(folder, "input.media");
  const file = path.join(folder, "audio.mp3");
  const dispose = () => fs.rm(folder, { recursive: true, force: true, maxRetries: 3 });
  try {
    await fs.writeFile(inputFile, buffer, { mode: 0o600 });
    await execFileCompat("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", inputFile, "-vn", "-t", "600", "-ac", "1", "-ar", "48000", "-codec:a", "libmp3lame", "-b:a", "96k", file], { timeout: 120000 });
    await fs.unlink(inputFile);
    return { file, dispose };
  } catch (error) {
    await dispose().catch(() => {});
    throw error;
  }
}
async function prepareCallAudio(input) {
  const { resolveAudioSource, materializeAudioSource } = require("./youtubeMedia");
  const source = await resolveAudioSource(input);
  const audio = await materializeAudioSource(source);
  return prepareAudioBuffer(audio.buffer);
}

async function prepareQuotedCallAudio(source) {
  const { downloadContentFromMessage } = require("@whiskeysockets/baileys");
  const buffer = await downloadQuotedAudio(source, downloadContentFromMessage);
  return prepareAudioBuffer(buffer);
}

module.exports = { prepareCallAudio, prepareQuotedCallAudio };

