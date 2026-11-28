"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { writableTempDir, execFileCompat } = require("./runtimeCompat");
const { resolveAudioSource, materializeAudioSource } = require("./youtubeMedia");
async function prepareCallAudio(input) {
  const source = await resolveAudioSource(input);
  const audio = await materializeAudioSource(source);
  if (!Buffer.isBuffer(audio.buffer) || !audio.buffer.length || audio.buffer.length > 80 * 1024 * 1024) {
    throw new Error("Áudio inválido ou acima do limite");
  }
  const folder = await fs.mkdtemp(path.join(writableTempDir("solution"), "call-"));
  const inputFile = path.join(folder, "input.media");
  const file = path.join(folder, "audio.mp3");
  const dispose = () => fs.rm(folder, { recursive: true, force: true, maxRetries: 3 });
  try {
    await fs.writeFile(inputFile, audio.buffer, { mode: 0o600 });
    await execFileCompat("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", inputFile, "-vn", "-t", "600", "-ac", "1", "-ar", "48000", "-codec:a", "libmp3lame", "-b:a", "96k", file], { timeout: 120000 });
    await fs.unlink(inputFile);
    return { file, dispose };
  } catch (error) {
    await dispose().catch(() => {});
    throw error;
  }
}
module.exports = { prepareCallAudio };
