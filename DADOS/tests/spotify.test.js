const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../MÓDULOS/plugins/downloads/spotify.js'), 'utf8');
const link = 'https://open.spotify.com/track/0vmFuEhyHR8SbOhDFq021Y';
const audio = 'https://media.example/audio?token=test';
const cover = 'https://i.scdn.co/image/test';
const track = {nome:'Faixa', artistas:['Artista A','Artista B'], album:'Álbum', duracao_ms:113465, capa_url:cover, spotify_url:link};
const search = {status:true, resultado:[track,{...track,nome:'Outra faixa',spotify_url:'https://open.spotify.com/track/19IqfP3VMU1znnY9bbQKKQ'}]};
const download = {status:true,resultados:{tipo:'audio',titulo:'Faixa',autor:'Artista A',album:'',duracao:'',thumbnail:cover,audios:[{url:audio,extension:'mp3'}],medias:[{type:'image',url:cover}],videoUrl:audio}};
const mp3Bytes = Buffer.from([0x49,0x44,0x33,4,0,0,0,0,0,0,0xff,0xfb,0x90,0]);
function harness(replies, env={ZERO_TWO_API_KEY:'private-test-key'}, config={}) {
 const requests=[],sent=[],logs=[],attempts=[];
 const context={module:{exports:{}},URL,Buffer,process:{env},console:{warn:(...x)=>logs.push(x),error:(...x)=>logs.push(x)},require(id){
  if(id==='axios') return {get:async(url,options)=>{requests.push({url,options});const result=replies.shift();if(result instanceof Error)throw result;return result?.httpResponse || {data:result}}};
  if(id.endsWith('/configLoader'))return {getBaseConfig:()=>config};
  if(id.endsWith('/statusCard'))return {createStatusQuoted:()=>({key:{id:'status'}})};
  throw Error('Unexpected dependency '+id);
 }};
 vm.runInNewContext(source,context);
 const plugin=context.module.exports;
 const execute=async(input,failCover=false,failAudio=false)=>plugin.execute({sendMessage:async(from,payload)=>{
  attempts.push(payload);
  if(payload.image&&failCover)throw Error('cover failed');
  if(payload.audio&&failAudio)throw Error('private-test-key https://media.example/?token=secret');
  sent.push(payload);
 }},{key:{id:'message'}},input?[input]:[],'chat');
 return {plugin,execute,requests,sent,logs,attempts};
}
test('search downloads only the first result and sends its metadata and MP3',async()=>{
 const h=harness([search,download,mp3Bytes]);await h.execute('phonk & música');
 assert.equal(h.requests.length,3);
 assert.equal(h.requests[0].url,'https://zero-two-apis.store/api/spotify/search');
 assert.equal(JSON.stringify(h.requests[0].options.params),JSON.stringify({q:'phonk & música',type:'track',limit:5,apikey:'private-test-key'}));
 assert.equal(h.requests[1].url,'https://zero-two-apis.store/api/dl/spotify');
 assert.equal(h.requests[1].options.params.url,link);
 assert.equal(h.requests[2].url,audio);
 assert.equal(h.requests[2].options.responseType,'arraybuffer');
 assert.equal(h.requests[2].options.maxContentLength,32*1024*1024);
 assert.equal(h.requests[2].options.maxRedirects,5);
 assert.equal(h.requests[2].options.params,undefined);
 const card=h.sent.find(p=>p.image);
 assert.equal(card.image.url,cover);
 assert.match(card.caption,/Artista A, Artista B/);assert.match(card.caption,/1:53/);assert.match(card.caption,/Álbum/);
 const mp3=h.sent.find(p=>p.audio);
 assert.ok(Buffer.isBuffer(mp3.audio));assert.deepEqual(mp3.audio,mp3Bytes);assert.equal(mp3.mimetype,'audio/mpeg');assert.equal(mp3.fileName,'Faixa.mp3');assert.equal(mp3.ptt,false);
 assert.equal(h.sent.at(-1).react.text,'✅');
});
test('track links skip search and accept locale and query parameters',async()=>{
 const h=harness([download,mp3Bytes]);await h.execute(link.replace('/track/','/intl-pt/track/')+'?si=abc');
 assert.equal(h.requests.length,2);assert.equal(h.requests[0].options.params.url,link);
 assert.ok(h.sent.some(p=>p.audio));
});
test('media fallback selects audio and never a cover',()=>{
 const api=harness([]).plugin._internals;
 assert.equal(api.downloadAudio({medias:[{type:'image',url:cover},{type:'audio',extension:'mp3',url:audio}]}),audio);
 assert.equal(api.downloadAudio({tipo:'audio',videoUrl:audio}),audio);
 assert.equal(api.downloadAudio({medias:[{type:'image',url:cover}]}),'');
 assert.equal(api.downloadAudio({audios:[{url:'javascript:alert(1)'}]}),'');
});
test('empty search, failed API and missing audio never send a success reaction',async()=>{
 for(const replies of [[{status:true,resultado:[]}],[{status:false}],[search,{status:true,resultados:{medias:[{type:'image',url:cover}]}}],[search,{status:true,resultados:[]}]] ) {
  const h=harness(replies);await h.execute('song');
  assert.ok(h.sent.at(-1).text.startsWith('❌'));
  assert.ok(!h.sent.some(p=>p.audio||p.react?.text==='✅'));
 }
});
test('no input, non-track link and missing configuration do not call the provider',async()=>{
 for(const input of ['', 'https://open.spotify.com/album/abc', 'https://open.spotify.com.attacker.example/track/0vmFuEhyHR8SbOhDFq021Y']){
  const h=harness([]);await h.execute(input);assert.equal(h.requests.length,0);assert.ok(h.sent.at(-1).text.startsWith('❌'));
 }
 const h=harness([],{});await h.execute('song');assert.equal(h.requests.length,0);assert.match(h.sent.at(-1).text,/ZERO_TWO_API_KEY/);
});
test('local configuration works and environment takes precedence',async()=>{
 for(const [env,key] of [[{},'local-key'],[{ZERO_TWO_API_KEY:'env-key'},'env-key']]){
  const h=harness([download,mp3Bytes],env,{zeroTwoApiKey:'local-key'});await h.execute(link);assert.equal(h.requests[0].options.params.apikey,key);
 }
});
test('cover failure falls back to text and still sends audio',async()=>{
 const h=harness([search,download,mp3Bytes]);await h.execute('song',true);assert.ok(h.sent.some(p=>p.text?.includes('Faixa')));assert.ok(h.sent.some(p=>p.audio));
});
test('HTTP failures and send failures do not expose keys or signed URLs',async()=>{
 for(const status of [401,403,429,500]){
  const err=Object.assign(Error('private-test-key'),{response:{status,data:{message:'private-test-key'}}});
  const h=harness([err]);await h.execute('song');
  assert.ok(!JSON.stringify([h.sent,h.logs]).includes('private-test-key'));assert.ok(h.sent.at(-1).text.startsWith('❌'));
 }
 const h=harness([search,download,mp3Bytes]);await h.execute('song',false,true);
 assert.ok(!JSON.stringify([h.sent,h.logs]).includes('private-test-key'));assert.ok(!JSON.stringify(h.logs).includes('token=secret'));assert.ok(h.sent.at(-1).text.startsWith('❌'));
});

test('rejects empty, HTML, JSON, cover images and oversized responses before sending the card',async()=>{
 const bodies=[
  {data:Buffer.alloc(0)},
  {data:Buffer.from('<html>Access denied</html>'),headers:{'content-type':'text/html'}},
  {data:Buffer.from('{"error":"denied"}'),headers:{'content-type':'application/json'}},
  {data:Buffer.from([0xff,0xd8,0xff,0xe0]),headers:{'content-type':'image/jpeg'}},
  {data:Buffer.alloc(32*1024*1024+1)},
 ];
 for(const body of bodies){
  const h=harness([search,download,{httpResponse:body}]);await h.execute('song');
  assert.ok(h.sent.at(-1).text.startsWith('❌'));
  assert.ok(!h.sent.some(p=>p.image||p.audio||p.react?.text==='✅'));
  assert.equal(h.requests.length,3);
 }
});
test('expired signed URLs are refreshed once and only the downloaded bytes are sent',async()=>{
 for(const status of [401,403,404,410]){
  const error=Object.assign(Error('secret token'),{response:{status}});
  const next='https://media.example/audio?token=renewed';
  const fresh={status:true,resultados:{audios:[{url:next,extension:'mp3'}]}};
  const h=harness([search,download,error,fresh,mp3Bytes]);await h.execute('song');
  assert.equal(h.requests.length,5);assert.equal(h.requests[3].options.params.url,link);
  assert.equal(h.requests[4].url,next);
  assert.equal(h.sent.filter(p=>p.audio).length,1);
  assert.deepEqual(h.sent.find(p=>p.audio).audio,mp3Bytes);
 }
});
test('persistent download rejection stops after one refresh and shows the HTTP status',async()=>{
 const error=Object.assign(Error('secret token'),{response:{status:403}});
 const h=harness([search,download,error,download,error]);await h.execute('song');
 assert.equal(h.requests.length,5);assert.match(h.sent.at(-1).text,/HTTP 403/);
 assert.ok(!h.sent.some(p=>p.image||p.audio||p.react?.text==='✅'));
 assert.ok(!JSON.stringify(h.logs).includes('secret token'));
});
test('a timeout does not refresh the signed URL or announce an upload',async()=>{
 const error=Object.assign(Error('secret token'),{code:'ECONNABORTED'});
 const h=harness([search,download,error]);await h.execute('song');
 assert.equal(h.requests.length,3);assert.match(h.sent.at(-1).text,/baixar o MP3/);
 assert.ok(!h.sent.some(p=>p.image||p.audio));
 assert.match(JSON.stringify(h.logs),/ECONNABORTED/);
});
test('WhatsApp upload failures do not retry or refresh the download',async()=>{
 const h=harness([search,download,mp3Bytes]);await h.execute('song',false,true);
 assert.equal(h.requests.length,3);assert.equal(h.attempts.filter(p=>p.audio).length,1);
 assert.match(h.sent.at(-1).text,/WhatsApp recusou o envio/);
 assert.ok(!h.sent.some(p=>p.react?.text==='✅'));
});
test('recognizes ID3 and MPEG audio headers but rejects unrelated files',()=>{
 const {validMp3}=harness([]).plugin._internals;
 assert.equal(validMp3(mp3Bytes),true);
 assert.equal(validMp3(Buffer.from([0xff,0xfb,0x90,0])),true);
 assert.equal(validMp3(Buffer.from('RIFF')),false);
 assert.equal(validMp3(Buffer.from('PNG')),false);
});

test('Spotidown receives the working browser headers, without API credentials',async()=>{
 for(const url of ['https://rapid.spotidown.app/v2?token=signed',audio]){
  const h=harness([mp3Bytes]);
  await h.plugin._internals.fetchAudio(url);
  const {options}=h.requests[0];
  assert.equal(options.headers['User-Agent'],'Mozilla/5.0');
  assert.equal(options.headers.Accept,'*/*');
  assert.equal(options.headers.Referer,url.includes('rapid.spotidown.app')?'https://spotidown.app/':undefined);
  assert.ok(!JSON.stringify(options).includes('private-test-key'));
 }
});
