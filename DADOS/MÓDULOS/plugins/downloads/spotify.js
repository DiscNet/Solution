// Menu: Downloads - Spotify | Comando: spotify
const axios = require("axios");
const { createStatusQuoted } = require("../../functions/statusCard");
const configLoader = require("../../functions/configLoader");

function spotifyTrackUrl(value) {
  try {
    const url = new URL(String(value));
    if (url.protocol !== "https:" || url.hostname !== "open.spotify.com") return "";
    const id = url.pathname.match(/^\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{22})\/?$/i)?.[1];
    return id ? "https://open.spotify.com/track/" + id : "";
  } catch { return ""; }
}
function isSpotifyUrl(value) { return Boolean(spotifyTrackUrl(value)); }

function publicError(message) {
  const error = new Error(message);
  error.spotifyPublic = true;
  return error;
}


function field(value, fallback = "") {
  if (Array.isArray(value)) return value.map(item => field(item)).filter(Boolean).join(", ") || fallback;
  if (value && typeof value === "object") return field(value.name || value.title || value.url, fallback);
  return String(value ?? fallback).trim() || fallback;
}

function imageUrl(value) {
  if (Array.isArray(value)) return imageUrl(value[0]);
  const text = field(value);
  return /^https?:\/\//i.test(text) ? text : "";
}

function duration(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const seconds = Math.floor(value);
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }
  return field(value);
}

function trackInfo(track = {}, input = "") {
  return {
    title: field(track.nome || track.titulo, input || "Música do Spotify"),
    artist: field(track.artistas || track.autor, "Desconhecido"),
    album: field(track.album, "Não informado"),
    duration: field(track.duracao) || (Number.isFinite(track.duracao_ms)
      ? duration(Math.floor(track.duracao_ms / 1000)) : "Não informada"),
    link: spotifyTrackUrl(track.spotify_url || track.spotifyUrl || input),
    cover: imageUrl(track.capa_url || track.thumbnail),
  };
}

function downloadAudio(result) {
  const audio = Array.isArray(result.audios) ? result.audios : [];
  const media = Array.isArray(result.medias) ? result.medias : [];
  // Cover images and Spotify page URLs are never candidates for the audio.
  const candidates = [
    ...audio.filter(item => !item?.extension || String(item.extension).toLowerCase() === "mp3").map(item => item?.url),
    ...media.filter(item => item?.type === "audio" && (!item?.extension || String(item.extension).toLowerCase() === "mp3")).map(item => item?.url),
    ...(result.tipo === "audio" ? [result.videoUrl] : []),
  ];
  return candidates.map(imageUrl).find(Boolean) || "";
}

const MAX_AUDIO_BYTES = 32 * 1024 * 1024;

function validMp3(bytes) {
  if (bytes.length < 4) return false;
  if (bytes.subarray(0, 3).toString("ascii") === "ID3") return true;
  // MPEG audio frame header, including MPEG-2/2.5 Layer III.
  return bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 &&
    (bytes[1] & 0x18) !== 0x08 && (bytes[1] & 0x06) !== 0 &&
    (bytes[2] & 0xf0) !== 0xf0 && (bytes[2] & 0x0c) !== 0x0c;
}

function failureDetails(error) {
  const status = Number(error?.response?.status || error?.output?.statusCode) || null;
  const code = /^[A-Z][A-Z0-9_]{0,63}$/.test(String(error?.code || "")) ? error.code : null;
  return { status, code };
}

async function fetchAudio(url) {
  try {
    const response = await axios.get(url, {
      responseType: "arraybuffer", timeout: 120000, maxRedirects: 5,
      maxContentLength: MAX_AUDIO_BYTES, maxBodyLength: MAX_AUDIO_BYTES,
      // Spotidown rejects requests without its browser download headers.
      headers: {
        Accept: "*/*",
        "User-Agent": "Mozilla/5.0",
        ...(new URL(url).hostname === "rapid.spotidown.app"
          ? { Referer: "https://spotidown.app/" } : {}),
      },
    });
    const bytes = Buffer.from(response.data || []);
    const contentType = String(response.headers?.["content-type"] || "");
    if (bytes.length > MAX_AUDIO_BYTES) throw publicError("O MP3 ultrapassou o limite de 32 MB deste comando.");
    if (!bytes.length) throw publicError("O servidor de download devolveu um arquivo vazio.");
    if (/text\/|json|image\//i.test(contentType) || !validMp3(bytes)) {
      throw publicError("O servidor de download não devolveu um MP3 válido. Tente novamente em instantes.");
    }
    return bytes;
  } catch (cause) {
    if (cause.spotifyPublic) throw cause;
    const details = failureDetails(cause);
    const error = publicError(details.status
      ? "O servidor do MP3 recusou o download (HTTP " + details.status + "). Tente novamente em instantes."
      : "Não foi possível baixar o MP3 do servidor de áudio. Tente novamente em instantes.");
    error.details = details;
    error.refreshAudio = [401, 403, 404, 410].includes(details.status);
    throw error;
  }
}

async function prepareAudio(track) {
  try {
    return await fetchAudio(track.audio);
  } catch (error) {
    if (!error.refreshAudio) throw error;
    // Refresh an expired signed URL once, before attempting any WhatsApp send.
    const fresh = await resolveTrack(track.link);
    return fetchAudio(fresh.audio);
  }
}

async function resolveTrack(input) {
  const key=String(process.env.VIMO_API_KEY || configLoader.getBaseConfig().vimoApiKey || "").trim();
  if(!key)throw publicError("Configure VIMO_API_KEY no ambiente ou vimoApiKey no config.js local.");
  try {
    const {data}=await axios.get("https://www.vimobr.space/api/spotify/play",{params:{q:input,apikey:key},timeout:90000,maxRedirects:0});
    const link=spotifyTrackUrl(data?.link||data?.url);
    const audio=imageUrl(data?.audio);
    if(!link||!audio)throw publicError("O VimoBr não retornou uma faixa com áudio válido.");
    return {title:field(data.title,"Música do Spotify"),artist:field(data.artist,"Desconhecido"),album:field(data.album,"Não informado"),duration:field(data.duration,"Não informada"),cover:imageUrl(data.cover),link,audio};
  }catch(error){
    if(error.spotifyPublic)throw error;
    const status=error.response?.status;
    console.warn("[VIMOBR SPOTIFY]",failureDetails(error));
    throw publicError(status===401||status===403?"Acesso ao VimoBr recusado. Verifique VIMO_API_KEY.":status===429?"Limite de requisições do VimoBr atingido.":"Não foi possível consultar o Spotify pelo VimoBr.");
  }
}

function infoCaption(track) {
  return [
    "╭─〔 🎧 SPOTIFY 〕",
    "├̬⌑ؔ͟ 🎵 *Título:* " + track.title,
    "├̬⌑ؔ͟ 👤 *Artista:* " + track.artist,
    "├̬⌑ؔ͟ 💿 *Álbum:* " + track.album,
    "├̬⌑ؔ͟ ⏱️ *Duração:* " + track.duration,
    ...(track.link ? ["├̬⌑ؔ͟ 🔗 *Link:* " + track.link] : []),
    "╰─〔 🎼 Enviando o áudio 〕",
  ].join("\n");
}

async function sendTrackInfo(conn, msg, from, track) {
  const caption = infoCaption(track);
  if (track.cover) {
    try {
      return await conn.sendMessage(from, {
        image: { url: track.cover }, caption,
      }, { quoted: createStatusQuoted(msg) });
    } catch (error) {
      console.warn("[SPOTIFY CAPA] Falha ao enviar a imagem; usando texto.");
    }
  }
  return conn.sendMessage(from, { text: caption }, { quoted: createStatusQuoted(msg) });
}

module.exports = {
  name: "spotify",
  aliases: ["sp", "spotify_audio", "spotifymp3"],
  menuCategory: "Downloads",
  menuSection: "Spotify",
  usage: "spotify música ou link",
  description: "Mostra as informações da música e envia o áudio",
  async execute(conn, msg, args, from) {
    const input = args.join(" ").trim();
    if (!input) return conn.sendMessage(from, { text: "❌ Uso: .spotify <música ou link do Spotify>" }, { quoted: createStatusQuoted(msg) });

    let stage = "busca";
    try {
      await conn.sendMessage(from, { react: { text: "🎧", key: msg.key } }).catch(() => {});
      const track = await resolveTrack(input);
      stage = "download";
      const audio = await prepareAudio(track);
      stage = "card";
      await sendTrackInfo(conn, msg, from, track);
      stage = "envio";

      await conn.sendMessage(from, {
        audio,
        mimetype: "audio/mpeg",
        fileName: (track.title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80) || "spotify") + ".mp3",
        ptt: false,
      }, { quoted: createStatusQuoted(msg) });
      await conn.sendMessage(from, { react: { text: "✅", key: msg.key } }).catch(() => {});
    } catch (error) {
      const message = error.spotifyPublic ? error.message : stage === "envio"
        ? "O MP3 foi baixado, mas o WhatsApp recusou o envio. Tente novamente."
        : "Não foi possível enviar as informações dessa música. Tente novamente.";
      console.error("[SPOTIFY]", stage, message, error.details || failureDetails(error));
      await conn.sendMessage(from, { text: "❌ " + message }, { quoted: createStatusQuoted(msg) });
    }
  },
  _internals: { isSpotifyUrl, spotifyTrackUrl, trackInfo, infoCaption, resolveTrack, downloadAudio, fetchAudio, prepareAudio, validMp3 },
};
