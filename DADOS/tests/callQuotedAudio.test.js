"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { quotedAudioSource, downloadQuotedAudio, MAX_AUDIO_BYTES } = require("../MÓDULOS/functions/callQuotedAudio");
const reply = quotedMessage => ({ message: { extendedTextMessage: { text: ".playcall", contextInfo: { quotedMessage } } } });
test("identifica áudio e PTT respondidos", () => {
  for (const ptt of [true, false]) {
    const media = { ptt, mimetype: "audio/ogg" };
    assert.deepEqual(quotedAudioSource(reply({ audioMessage: media })), { media, downloadType: "audio" });
  }
});
test("identifica documento de áudio e mensagem temporária", () => {
  const media = { mimetype: "audio/mpeg" };
  assert.deepEqual(quotedAudioSource(reply({ documentMessage: media })), { media, downloadType: "document" });
  assert.deepEqual(quotedAudioSource(reply({ ephemeralMessage: { message: { audioMessage: media } } })), { media, downloadType: "audio" });
});
test("ignora mensagem sem áudio e mídia de visualização única", () => {
  assert.equal(quotedAudioSource(reply({ imageMessage: {} })), null);
  assert.equal(quotedAudioSource(reply({ audioMessage: { viewOnce: true } })), null);
  assert.equal(quotedAudioSource(reply({ viewOnceMessageV2: { message: { audioMessage: {} } } })), null);
  assert.equal(quotedAudioSource({ message: { conversation: ".playcall" } }), null);
});
test("baixa usando tipo correto e junta chunks", async () => {
  const media = { mimetype: "audio/mpeg" };
  const data = await downloadQuotedAudio({ media, downloadType: "document" }, async (input, type) => {
    assert.equal(input, media);
    assert.equal(type, "document");
    return (async function* () { yield Buffer.from("ab"); yield Buffer.from("cd"); })();
  });
  assert.equal(data.toString(), "abcd");
});
test("rejeita tamanho declarado antes de baixar", async () => {
  let called = false;
  await assert.rejects(downloadQuotedAudio({ media: { fileLength: MAX_AUDIO_BYTES + 1 }, downloadType: "audio" }, async () => { called = true; }), /80 MB/);
  assert.equal(called, false);
});
test("rejeita stream que excede limite sem acumular todos os dados", async () => {
  const chunk = Buffer.alloc(1024 * 1024);
  await assert.rejects(downloadQuotedAudio({ media: {}, downloadType: "audio" }, async () => (async function* () {
    for (let i = 0; i < 81; i++) yield chunk;
  })()), /80 MB/);
});
test("trata áudio vazio e falha de download", async () => {
  const source = { media: {}, downloadType: "audio" };
  await assert.rejects(downloadQuotedAudio(source, async () => (async function* () {})()), /vazio/);
  await assert.rejects(downloadQuotedAudio(source, async () => { throw Error("expired"); }), /Tente reenviá-lo/);
});
