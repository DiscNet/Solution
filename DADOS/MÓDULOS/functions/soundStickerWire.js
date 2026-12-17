'use strict';
const {createCipheriv,createHash,createHmac} = require('node:crypto');

// Streaming authentication data for the exact encrypted audio uploaded by Baileys.
async function audioSidecar(ogg, media, getMediaKeys) {
  const {iv,cipherKey,macKey} = await getMediaKeys(media.mediaKey, 'audio');
  const cipher = createCipheriv('aes-256-cbc', cipherKey, iv);
  const ciphertext = Buffer.concat([cipher.update(ogg), cipher.final()]);
  const tag = createHmac('sha256', macKey).update(iv).update(ciphertext).digest().subarray(0,10);
  const digest = createHash('sha256').update(ciphertext).update(tag).digest();
  if (!media.fileEncSha256 || !digest.equals(Buffer.from(media.fileEncSha256))) {
    throw new Error('O áudio enviado não corresponde ao arquivo preparado.');
  }
  const parts = [];
  for (let offset=0; offset<ciphertext.length; offset+=65536) {
    const previous = offset ? ciphertext.subarray(offset-16,offset) : iv;
    parts.push(createHmac('sha256',macKey).update(previous)
      .update(ciphertext.subarray(offset,offset+65536)).digest().subarray(0,10));
  }
  return Buffer.concat(parts);
}

// Encode only messages created by this command with the sound-sticker envelope.
const outgoing = new WeakSet();
const installed = new WeakSet();
function markSoundSticker(Message, message) {
  if (!installed.has(Message)) {
    const encode = Message.encode;
    Message.encode = function(value, writer) {
      if (!outgoing.has(value?.stickerMessage)) return encode.call(this,value,writer);
      const {stickerMessage,...context} = value;
      const root = encode.call(this,context,writer);
      const wrapper = root.uint32((134<<3)|2).fork();
      const inner = wrapper.uint32(10).fork();
      const sticker = inner.uint32((26<<3)|2).fork();
      Message.StickerMessage.encode(stickerMessage,sticker);
      sticker.uint32(24<<3).uint32(0);
      return sticker.ldelim().ldelim().ldelim();
    };
    installed.add(Message);
  }
  outgoing.add(message.stickerMessage);
  return message;
}
module.exports = {audioSidecar,markSoundSticker};
