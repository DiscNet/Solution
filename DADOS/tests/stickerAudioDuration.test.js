'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { webpAnimationDuration, transcodeAudio } =
  require('../MÓDULOS/functions/stickerAudio');

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.write(type, 0, 'ascii');
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}
function animatedWebp(durations) {
  const frames = durations.map(ms => {
    const head = Buffer.alloc(16);
    head.writeUIntLE(ms, 12, 3);
    return chunk('ANMF', head);
  });
  const body = Buffer.concat([Buffer.from('WEBP'), chunk('ANIM', Buffer.alloc(6)), ...frames]);
  const riff = Buffer.alloc(8);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}

test('sums animated WebP frame durations, not the full source song duration', () => {
  assert.equal(webpAnimationDuration(animatedWebp([100, 200, 300])), 0.6);
  assert.equal(webpAnimationDuration(animatedWebp([0, 200])), 0.3);
  assert.equal(webpAnimationDuration(animatedWebp([9500])), 9.5);
  assert.equal(webpAnimationDuration(animatedWebp([30000, 30000, 30000])), 60);
});
test('returns null for static, invalid and truncated animated WebP files', () => {
  assert.equal(webpAnimationDuration(Buffer.from('not a webp')), null);
  assert.equal(webpAnimationDuration(animatedWebp([])), null);
  const bad = animatedWebp([100, 200]);
  assert.equal(webpAnimationDuration(bad.subarray(0, bad.length - 2)), null);
});

function wav(seconds, sampleRate=16000) {
  const n = seconds * sampleRate;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sampleRate, 24);
  b.writeUInt32LE(sampleRate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(n * 2, 40);
  for(let i=0; i<n; i++) b.writeInt16LE(Math.round(2000*Math.sin(2*Math.PI*330*i/sampleRate)),44+i*2);
  return b;
}
function available(binary) {
  try { execFileSync(binary, ['-version'], {stdio:'ignore', timeout:5000}); return true; }
  catch { return false; }
}

test('transcoding caps a longer track to the animated sticker duration', {
  skip: !(available(process.env.FFMPEG_PATH || 'ffmpeg') &&
          available(process.env.FFPROBE_PATH || 'ffprobe'))
}, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'solution-audio-duration-test-'));
  try {
    const audio = await transcodeAudio(wav(3), 'áudio', webpAnimationDuration(animatedWebp([250,250,250,250])));
    const file = path.join(dir,'trimmed.ogg');
    fs.writeFileSync(file,audio);
    const result = execFileSync(process.env.FFPROBE_PATH || 'ffprobe',
      ['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file],
      {encoding:'utf8',timeout:10000}).trim();
    const duration = Number(result);
    assert.ok(Number.isFinite(duration) && duration >= .95 && duration <= 1.12,
      'Audio duration should approximate one 1.0 second sticker cycle, got '+result);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
test('rejects invalid audio duration instead of creating an unbounded track', async () => {
  await assert.rejects(transcodeAudio(wav(1), 'áudio', 0), /maior que zero/i);
});
