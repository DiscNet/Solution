'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { promisify } = require('util');
const { execFile } = require('child_process');
const { randomBytes } = require('crypto');
const { runWithoutMessageDefaults } = require('./messageDefaults');
const { forwardedNewsletterContext, createStatusQuoted } = require('./statusCard');
const { Image } = require('node-webpmux');
const config = require('../../config/config');
const {audioSidecar,markSoundSticker} = require("./soundStickerWire");
const { proto, prepareWAMessageMedia, downloadMediaMessage, getMediaKeys, generateWAMessageFromContent } = require('@whiskeysockets/baileys');

const runFile = promisify(execFile);
const ROOT = path.join(__dirname, '..', '..');
const STICKER_FILE = path.join(ROOT, 'database', 'sticker-audio.webp');
const META_FILE = path.join(ROOT, 'database', 'sticker-audio.json');
const AUTO_FILE = path.join(ROOT, 'database', 'autostickeraudio.json');
const MAX_STICKER = 1024 * 1024;
const MAX_AUDIO = 20 * 1024 * 1024;
const MAX_VIDEO = 85 * 1024 * 1024;
const MAX_SECONDS = 60;
const PATCH = Symbol.for('solution.stickerAudio.field26.v1');

function unwrap(message) {
  let current = message || {};
  for (let i = 0; i < 12; i++) {
    const next = current.ephemeralMessage?.message || current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message || current.viewOnceMessageV2Extension?.message ||
      current.documentWithCaptionMessage?.message || current.editedMessage?.message;
    if (!next) break;
    current = next;
  }
  return current || {};
}
function quoted(msg) {
  const current = unwrap(msg?.message);
  const context = current.extendedTextMessage?.contextInfo ||
    current.imageMessage?.contextInfo || current.audioMessage?.contextInfo ||
    current.stickerMessage?.contextInfo || current.videoMessage?.contextInfo || {};
  return unwrap(context.quotedMessage);
}
function mediaSource(msg, type) {
  const current = unwrap(msg?.message);
  const currentMedia = current[type + 'Message'];
  if (currentMedia) return { key: msg.key, message: { [type + 'Message']: currentMedia } };
  const context = current.extendedTextMessage?.contextInfo ||
    current.imageMessage?.contextInfo || current.audioMessage?.contextInfo ||
    current.stickerMessage?.contextInfo || current.videoMessage?.contextInfo || {};
  const reply = unwrap(context.quotedMessage);
  const media = reply[type + 'Message'];
  if (!media) return null;
  return {
    key: {
      remoteJid: msg.key?.remoteJid,
      id: context.stanzaId,
      participant: context.participant,
      fromMe: false
    },
    message: { [type + 'Message']: media }
  };
}
function currentMedia(msg) {
  const stickerSource = mediaSource(msg, 'sticker');
  const audioSource = mediaSource(msg, 'audio');
  const videoSource = mediaSource(msg, 'video');
  return {
    sticker: stickerSource?.message?.stickerMessage || null,
    audio: audioSource?.message?.audioMessage || null,
    video: videoSource?.message?.videoMessage || null,
    stickerSource,
    audioSource,
    videoSource
  };
}
function readJson(file, fallback = {}) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n'); fs.renameSync(tmp, file); }
  finally { try { fs.rmSync(tmp, { force: true }); } catch (_) {} }
}
function isRegistered() { return fs.existsSync(STICKER_FILE); }
function metadata() { return readJson(META_FILE, {}); }
async function getBuffer(conn, msg) {
  const buffer = await downloadMediaMessage(msg, 'buffer', {}, {
    logger: require('pino')({ level: 'silent' }),
    reuploadRequest: conn.updateMediaMessage
  });
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Não foi possível baixar a mídia.');
  return buffer;
}
async function registerSticker(conn, msg) {
  const source = currentMedia(msg).stickerSource;
  const media = source?.message?.stickerMessage;
  if (!media) throw new Error('Responda a uma figurinha com .rgfigaudio.');
  if (media.isLottie) throw new Error('Figurinhas Lottie não são suportadas.');
  const buffer = await getBuffer(conn, source);
  if (buffer.length > MAX_STICKER || buffer.toString('ascii', 0, 4) !== 'RIFF' ||
      buffer.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('A figurinha precisa ser WebP válida e ter até 1 MB.');
  }
  fs.mkdirSync(path.dirname(STICKER_FILE), { recursive: true });
  const tmp = STICKER_FILE + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(tmp, buffer);
    fs.renameSync(tmp, STICKER_FILE);
    writeJsonAtomic(META_FILE, {
      width: Number(media.width) || 512,
      height: Number(media.height) || 512,
      isAnimated: media.isAnimated === true,
      savedAt: new Date().toISOString()
    });
  } finally { try { fs.rmSync(tmp, { force: true }); } catch (_) {} }
}
function removeSticker() {
  if (!isRegistered()) return false;
  fs.rmSync(STICKER_FILE, { force: true });
  fs.rmSync(META_FILE, { force: true });
  return true;
}
async function viewSticker(conn, from, msg) {
  if (!isRegistered()) throw new Error('Nenhuma figurinha foi registrada ainda.');
  return conn.sendMessage(from, { sticker: fs.readFileSync(STICKER_FILE), isAnimated: metadata().isAnimated === true }, { quoted: msg });
}
function validOpus(buffer, mime) {
  return /audio\/ogg/i.test(mime || '') && buffer.length > 8 &&
    buffer.subarray(0, 4).toString('ascii') === 'OggS' &&
    buffer.includes(Buffer.from('OpusHead'));
}
function opusDuration(buffer) {
  let position = 0;
  let lastGranule = 0;
  while (position + 27 <= buffer.length) {
    const offset = buffer.indexOf('OggS', position, 'ascii');
    if (offset < 0 || offset + 27 > buffer.length) break;
    const segments = buffer[offset + 26];
    const table = offset + 27;
    if (table + segments > buffer.length) break;
    let packetBytes = 0;
    for (let i = 0; i < segments; i++) packetBytes += buffer[table + i];
    const granule = Number(buffer.readBigUInt64LE(offset + 6));
    if (Number.isSafeInteger(granule) && granule > lastGranule) lastGranule = granule;
    position = table + segments + packetBytes;
  }
  return lastGranule / 48000;
}
// The ANMF chunk records the duration of each animated WebP frame in milliseconds.
 // Audio belongs to a single animation cycle, not the full source audio track.
function webpAnimationDuration(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12 ||
      buffer.toString('ascii', 0, 4) !== 'RIFF' ||
      buffer.toString('ascii', 8, 12) !== 'WEBP') return null;
  const end = Math.min(buffer.length, buffer.readUInt32LE(4) + 8);
  let offset = 12, frames = 0, totalMs = 0;
  while (offset + 8 <= end) {
    const length = buffer.readUInt32LE(offset + 4);
    const payload = offset + 8;
    if (payload + length > end) return null;
    if (buffer.toString('ascii', offset, offset + 4) === 'ANMF') {
      if (length < 16) return null;
      const ms = buffer.readUIntLE(payload + 12, 3);
      // Animated WebP specifies a 100 ms display time for zero-duration frames.
      totalMs += ms || 100;
      frames++;
    }
    offset = payload + length + (length & 1);
  }
  return frames && totalMs > 0 ? Math.min(MAX_SECONDS, totalMs / 1000) : null;
}
function visualDuration(visual) {
  if (visual?.isAnimated !== true) return null;
  const seconds = webpAnimationDuration(visual.bytes);
  if (!seconds) throw new Error('Não foi possível determinar a duração da figurinha animada.');
  return seconds;
}
async function transcodeAudio(buffer, label, maxSeconds = MAX_SECONDS) {
  const seconds = Number(maxSeconds);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error('A duração do áudio precisa ser maior que zero.');
  }
  const limit = Math.min(MAX_SECONDS, seconds);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solution-sticker-audio-'));
  const input = path.join(dir, 'input.bin');
  const output = path.join(dir, 'output.ogg');
  try {
    fs.writeFileSync(input, buffer);
    await runFile(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-protocol_whitelist','file,pipe', '-i', input,
      '-map', '0:a:0', '-t', String(limit), '-vn',
      '-ac', '1', '-ar', '48000', '-c:a', 'libopus',
      '-application', 'audio', '-b:a', '48k', '-vbr', 'on', '-f', 'ogg', output
    ], { timeout: 60000, maxBuffer: 2 * 1024 * 1024 });
    const converted = fs.readFileSync(output);
    if (!validOpus(converted, 'audio/ogg; codecs=opus')) {
      throw new Error('O FFmpeg não gerou OGG/Opus válido.');
    }
    return converted;
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('FFmpeg não encontrado. Instale com pkg install ffmpeg no Termux.');
    if (/matches no streams|does not contain any stream/i.test(error.message || '')) {
      throw new Error(label + ' não contém uma faixa de áudio.');
    }
    throw new Error('Falha ao converter ' + label.toLowerCase() + ': ' + error.message);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
async function normalizeAudio(conn, msg, media, maxSeconds = null) {
  const sources = currentMedia(msg);
  const isAudio = sources.audio === media && sources.audioSource;
  const isVideo = sources.video === media && sources.videoSource;
  if (!isAudio && !isVideo) throw new Error('Não foi possível localizar a mensagem original do áudio ou vídeo.');
  const source = isAudio ? sources.audioSource : sources.videoSource;
  const buffer = await getBuffer(conn, source);
  const limit = isVideo ? MAX_VIDEO : MAX_AUDIO;
  if (buffer.length > limit) {
    throw new Error((isVideo ? 'O vídeo' : 'O áudio') + ' excede o limite de ' + (isVideo ? '85 MB' : '20 MB') + '.');
  }
  if (!maxSeconds && isAudio && validOpus(buffer, media.mimetype) && Number(media.seconds || 0) > 0 &&
      Number(media.seconds) <= MAX_SECONDS && opusDuration(buffer)>0 && opusDuration(buffer)<=MAX_SECONDS) return buffer;
  return transcodeAudio(buffer, isVideo ? 'vídeo' : 'áudio', maxSeconds || MAX_SECONDS);
}
function patchStickerEncoder() {
  const sticker = proto?.Message?.StickerMessage;
  const audio = proto?.Message?.AudioMessage;
  if (!sticker?.encode || !audio?.encode) throw new Error('Esta versão do Baileys não expõe o encoder necessário para figurinhas sonoras.');
  if (sticker[PATCH]) return;
  const original = sticker.encode;
  if (/\baudioMessage\b/.test(Function.prototype.toString.call(original))) {
    Object.defineProperty(sticker, PATCH, { value: true }); return;
  }
  sticker.encode = function(value, writer) {
    const result = original.call(this, value, writer);
    if (value?.audioMessage) audio.encode(value.audioMessage, result.uint32(210).fork()).ldelim();
    return result;
  };
  Object.defineProperty(sticker, PATCH, { value: true });
}
async function visualFromBytes(input, animated) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'solution-figaudio-'));
  try {
    const source = path.join(dir,'source');
    const output = path.join(dir,'sticker.webp');
    await fs.promises.writeFile(source,input);
    for (const quality of [55,40,25,15,8]) {
      const size = 512;
      const filter = (animated ? 'fps=10,' : '') + 'scale='+size+':'+size+
        ':flags=lanczos,setsar=1';
      const timing = animated ? ['-t','9.5','-loop','0'] : ['-frames:v','1'];
      await runFile(process.env.FFMPEG_PATH || 'ffmpeg',['-nostdin','-loglevel','error','-y',
        '-protocol_whitelist','file,pipe','-i',source,'-map','0:v:0','-an',...timing,'-vf',filter,'-c:v','libwebp','-q:v',String(quality),
        '-threads','1',output],{timeout:45000});
      const bytes = await fs.promises.readFile(output);
      if (bytes.length && bytes.length<=MAX_STICKER-4096) return {bytes,width:size,height:size,isAnimated:animated};
    }
    throw new Error('Não foi possível reduzir a figurinha a 1 MB.');
  } finally { await fs.promises.rm(dir,{recursive:true,force:true}); }
}

async function prepareSoundSticker(conn,msg,media,query) {
  const sources = currentMedia(msg);
  const image = mediaSource(msg,'image');
  if (query && sources.video) throw new Error('Use .figaudio sem pesquisa para usar o som do vídeo.');
  if (!query && !media) throw new Error('Responda a um áudio ou vídeo ou informe o nome da música.');
  let visual, audio;
  if (sources.video && !query && media === sources.video) {
    const video = await getBuffer(conn,sources.videoSource);
    if (video.length>MAX_VIDEO) throw new Error('O vídeo excede 85 MB.');
    visual = await visualFromBytes(video,true);
    audio = await transcodeAudio(video,'vídeo',visualDuration(visual));
    return {visual,audio};
  }
  if (image) {
    const bytes = await getBuffer(conn,image);
    if (bytes.length>10*1024*1024) throw new Error('A imagem excede 10 MB.');
    visual = await visualFromBytes(bytes,false);
  } else if (sources.sticker) {
    const bytes = await getBuffer(conn,sources.stickerSource);
    if (bytes.length>MAX_STICKER || bytes.toString('ascii',8,12)!=='WEBP') throw new Error('Use uma figurinha WebP de até 1 MB.');
    visual = {bytes,width:sources.sticker.width,height:sources.sticker.height,isAnimated:sources.sticker.isAnimated};
  } else {
    if (!isRegistered()) throw new Error('Registre a figurinha padrão com .rgfigaudio.');
    visual = {...metadata(),bytes:fs.readFileSync(STICKER_FILE)};
  }
  if (query) {
    if (/^https?:/i.test(query)) {
      let url;
      try { url = new URL(query); } catch {}
      if (!url || url.protocol!=='https:' || !['www.youtube.com','youtube.com','music.youtube.com','m.youtube.com','youtu.be'].includes(url.hostname) || url.username || url.password || url.port) {
        throw new Error('Envie um link HTTPS do YouTube ou um nome de música.');
      }
    }
    const music = require('./youtubeMedia');
    const source = await music.resolveAudioSource(query);
    const {buffer} = await music.materializeAudioSource(source);
    if (!buffer?.length || buffer.length>MAX_AUDIO) throw new Error('Use um áudio de até 20 MB.');
    audio = await transcodeAudio(buffer,'áudio',visualDuration(visual) || MAX_SECONDS);
  } else audio = await normalizeAudio(conn,msg,media,visualDuration(visual));

  return {visual,audio};
}

async function waveformFor(ogg) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(),'solution-wave-'));
  try {
    const input = path.join(dir,'track.ogg');
    await fs.promises.writeFile(input,ogg);
    const {stdout} = await runFile(process.env.FFMPEG_PATH || 'ffmpeg',[
      '-nostdin','-loglevel','error','-f','ogg','-i',input,'-t','60',
      '-ac','1','-ar','8000','-f','s16le','pipe:1'
    ],{encoding:'buffer',maxBuffer:1024*1024,timeout:30000});
    const samples = Math.floor(stdout.length/2);
    const peaks = new Uint16Array(64);
    for(let i=0;i<samples;i++){
      const bin = Math.floor(i*peaks.length/samples);
      peaks[bin] = Math.max(peaks[bin],Math.abs(stdout.readInt16LE(i*2)));
    }
    const maximum = Math.max(1,...peaks);
    return Buffer.from(peaks.map(peak=>Math.round(100*peak/maximum)));
  } finally { await fs.promises.rm(dir,{recursive:true,force:true}); }
}

async function addStickerMetadata(bytes) {
  const image = new Image();
  await image.load(bytes);
  const json = Buffer.from(JSON.stringify({
    'sticker-pack-id': 'solution.sound',
    'sticker-pack-name': config.botName || 'Solution',
    'sticker-pack-publisher': config.ownerName || 'Solution',
    emojis: []
  }), 'utf8');
  const header = Buffer.from([0x49,0x49,0x2a,0,8,0,0,0,1,0,0x41,0x57,7,0,0,0,0,0,0x16,0,0,0]);
  header.writeUInt32LE(json.length,14);
  image.exif = Buffer.concat([header,json]);
  const result = await image.save(null);
  if (result.length > MAX_STICKER) throw new Error('Figurinha excede 1 MB após adicionar metadados.');
  return result;
}

const commandSends = new Map();
async function sendStickerAudio(conn, from, msg, audioMedia, query='') {
  const key = msg?.key?.id ? from + ':' + msg.key.id : null;
  if (key && commandSends.has(key)) return;
  if (key) {
    commandSends.set(key, true);
    if (commandSends.size > 2048) commandSends.delete(commandSends.keys().next().value);
  }
  try {
    return await sendStickerAudioOnce(conn, from, msg, audioMedia, query);
  } catch (error) {
    if (key) commandSends.delete(key);
    throw error;
  }
}
async function sendStickerAudioOnce(conn, from, msg, audioMedia, query='') {
  const {visual:meta,audio} = await prepareSoundSticker(conn,msg,audioMedia,query.trim());
  if (typeof conn.waUploadToServer !== 'function' || typeof conn.relayMessage !== 'function') {
    throw new Error('A conexão Baileys não oferece suporte ao envio de mídia necessário.');
  }
  const [stickerUpload, audioUpload] = await Promise.all([
    prepareWAMessageMedia({
      sticker: await addStickerMetadata(meta.bytes), mimetype: 'image/webp',
      isAnimated: meta.isAnimated === true, width: meta.width || 512, height: meta.height || 512
    }, { upload: conn.waUploadToServer }),
    prepareWAMessageMedia({ audio, mimetype: 'audio/ogg; codecs=opus', ptt: false }, { upload: conn.waUploadToServer })
  ]);
  if (!stickerUpload?.stickerMessage || !audioUpload?.audioMessage) throw new Error('Falha ao preparar upload da figurinha ou do áudio.');
  audioUpload.audioMessage.mimetype = 'audio/ogg; codecs=opus';
  audioUpload.audioMessage.ptt = false;
  audioUpload.audioMessage.seconds = Math.max(1, Math.min(MAX_SECONDS, Math.round(opusDuration(audio))));
  audioUpload.audioMessage.waveform = await waveformFor(audio);
  patchStickerEncoder();
  const message = proto.Message.fromObject({
    stickerMessage: stickerUpload.stickerMessage,
    messageContextInfo: { messageSecret: randomBytes(32) }
  });
  message.stickerMessage.audioMessage = audioUpload.audioMessage;
  if (!message.stickerMessage.audioMessage?.mediaKey ||
      !(message.stickerMessage.audioMessage?.directPath || message.stickerMessage.audioMessage?.url)) {
    throw new Error('O upload não retornou os metadados necessários do áudio.');
  }
  const track = audioUpload.audioMessage;
  track.streamingSidecar = await audioSidecar(audio,track,getMediaKeys);
  const outgoing = generateWAMessageFromContent(from,message,{userJid:conn.user?.id,quoted:createStatusQuoted(msg)});
  outgoing.message.stickerMessage.audioMessage = track;
  outgoing.message.stickerMessage.contextInfo = {
    ...outgoing.message.stickerMessage.contextInfo,
    ...forwardedNewsletterContext()
  };
  markSoundSticker(proto.Message,outgoing.message);
  await runWithoutMessageDefaults(() => conn.relayMessage(from,outgoing.message,{messageId:outgoing.key.id}));
}
function loadAuto() { return readJson(AUTO_FILE, {}); }
function setAuto(group, enabled) {
  const data = loadAuto();
  data[group] = enabled === true;
  writeJsonAtomic(AUTO_FILE, data);
}
const processed = new Map();
async function autoHandler(conn, msg, from) {
  if (!from?.endsWith('@g.us') || msg?.key?.fromMe) return;
  const media = unwrap(msg?.message).audioMessage;
  if (!media || !loadAuto()[from] || !isRegistered()) return;
  const id = msg.key?.id;
  if (!id || processed.has(id)) return;
  processed.set(id, Date.now());
  if (processed.size > 1000) {
    const cutoff = Date.now() - 60 * 60 * 1000;
    for (const [key, time] of processed) if (time < cutoff) processed.delete(key);
  }
  try { await sendStickerAudio(conn, from, msg, media); }
  catch (error) { console.error('[AUTOSTICKERAUDIO]', error.message || error); }
}
module.exports = {
  isRegistered, metadata, registerSticker, removeSticker, viewSticker,
  prepareSoundSticker, sendStickerAudio, loadAuto, setAuto, autoHandler, currentMedia,
  webpAnimationDuration, transcodeAudio
};
