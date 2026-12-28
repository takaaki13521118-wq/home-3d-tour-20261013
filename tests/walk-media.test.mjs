import assert from 'node:assert/strict';
import {recordView,createFilmExport,inspectObjects} from '../walk-media.mjs';

// Encoder and DOM doubles: failure/lifecycle checks, not real codec or phone QA.
let mode='normal',supported=true,captures=0,instances=[];
const tracks=[];
const canvas={captureStream(){captures++;const track={stops:0,stop(){this.stops++;}};tracks.push(track);return {getTracks:()=>[track]};}};
class Recorder {
 static isTypeSupported(type){return supported&&(mode!=='webm'||type==='video/webm');}
 constructor(_stream,{mimeType}){if(mode==='constructor-error')throw Error('constructor failed');this.state='inactive';this.mimeType=mimeType;instances.push(this);}
 start(){if(mode==='start-error')throw Error('start failed');this.state='recording';}
 stop(){if(mode==='stop-error')throw Error('stop failed');this.state='inactive';}
 finish(text='frames'){this.state='inactive';if(text)this.ondataavailable?.({data:new Blob([text])});this.onstop?.();}
}
globalThis.window={MediaRecorder:Recorder};
let values=[];
const start=signal=>recordView(canvas,signal??new AbortController().signal,b=>values.push(b));
const last=()=>instances.at(-1),track=()=>tracks.at(-1);
let stop=start();last().ondataavailable({data:new Blob(['first'])});stop();stop();
assert.equal(track().stops,0,'wait for the encoder final chunk before releasing');
last().finish('last');assert.equal(await values.at(-1).text(),'firstlast');assert.equal(track().stops,1);
const resultCount=values.length;stop();assert.equal(values.length,resultCount);

for(const failure of ['constructor-error','start-error']){
 mode=failure;assert.throws(()=>start());assert.equal(track().stops,1,`${failure} releases captured track`);
}
mode='stop-error';stop=start();assert.doesNotThrow(stop);assert.equal(track().stops,1);assert.equal(values.at(-1),null);
mode='normal';stop=start();last().onerror();assert.equal(track().stops,1);assert.equal(values.at(-1),null);stop();assert.equal(track().stops,1);
stop=start();stop();last().finish('');assert.equal(values.at(-1),null,'empty recording is a failure');

for(const duringFlush of [false,true]){
 const controller=new AbortController();const before=values.length;
 stop=start(controller.signal);if(duringFlush)stop();controller.abort();last().finish();stop();
 assert.equal(track().stops,1);assert.equal(values.length,before,'cancel never publishes a partial recording');
}
const already=new AbortController();already.abort();const beforeCaptures=captures;
assert.throws(()=>start(already.signal),/中止/);assert.equal(captures,beforeCaptures);
supported=false;assert.throws(()=>start(),/形式/);assert.equal(captures,beforeCaptures);supported=true;
assert.throws(()=>recordView({},new AbortController().signal,()=>{}),/録画/);

// A missing stop event must not leave the export button/stream stuck forever.
const realTimeout=globalThis.setTimeout,realClear=globalThis.clearTimeout;let watchdog;
try{
 globalThis.setTimeout=(fn,ms)=>{assert.equal(ms,5000);watchdog=fn;return 1;};globalThis.clearTimeout=()=>{};
 stop=start();stop();watchdog();assert.equal(track().stops,1);assert.equal(values.at(-1),null);
}finally{globalThis.setTimeout=realTimeout;globalThis.clearTimeout=realClear;}

const oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL;let serial=0,urlFail=false;const revoked=[];
URL.createObjectURL=()=>{if(urlFail)throw Error('URL allocation failed');return `blob:test-${++serial}`;};
URL.revokeObjectURL=url=>revoked.push(url);
const preview={hidden:true,pause(){},load(){},removeAttribute(k){delete this[k];}};
const link={hidden:true,removeAttribute(k){delete this[k];}},button={},info={};
const controller=new AbortController();
try{
 const output=createFilmExport({signal:controller.signal,button,info,preview,link});
 stop=output.record(canvas);assert.equal(button.disabled,true);assert.equal(output.record(canvas),null,'no overlapping recording');
 stop();last().finish();const goodURL=preview.src;assert.equal(link.href,goodURL);assert.equal(button.disabled,false);assert.match(link.download,/mp4$/);
 for(const failure of ['start-error','stop-error','empty','url-error']){
  mode=failure==='start-error'||failure==='stop-error'?failure:'normal';
  stop=output.record(canvas);
  assert.equal(preview.src,goodURL,'old export stays available while starting');
  if(stop){stop();urlFail=failure==='url-error';last().finish(failure==='empty'?'':'frames');urlFail=false;}
  assert.equal(preview.src,goodURL,`${failure} preserves previous video`);
  assert.equal(link.href,goodURL);assert.equal(preview.hidden,false);assert.equal(button.disabled,false);
  assert.match(info.textContent,/前の動画/);assert.ok(!revoked.includes(goodURL));
 }
 mode='webm';stop=output.record(canvas);stop();last().finish();
 assert.notEqual(preview.src,goodURL);assert.match(link.download,/webm$/);assert.equal(revoked.filter(u=>u===goodURL).length,1);
 const replacement=preview.src;stop=output.record(canvas);controller.abort();last().finish();
 assert.equal(preview.hidden,true);assert.equal(link.href,undefined);assert.equal(button.disabled,false);
 assert.equal(revoked.filter(u=>u===replacement).length,1);assert.equal(track().stops,1);
 assert.equal(output.record(canvas),null,'disposed screen cannot restart');
}finally{URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke;}
console.log('PASS: video final chunks, empty/error/timeout, cancellation, track cleanup, retry, MP4/WebM and previous export preservation');

// Dropped camera frames must not renumber the source image shown in a caption.
let bitmapClosed=0,detectorClosed=0;
globalThis.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(10*8*4)}),strokeRect(){}})})};
globalThis.createImageBitmap=async file=>{assert.equal(file,'frame-42');return {width:10,height:8,close(){bitmapClosed++}}};
globalThis.Worker=class{postMessage(){queueMicrotask(()=>this.onmessage({data:{items:[{class:'chair',score:.9,bbox:[1,1,4,4]}]}}))}terminate(){detectorClosed++}};
const objects=await inspectObjects(Array.from({length:43},(_,i)=>'frame-'+i),[{i:42}],new AbortController().signal,()=>{});
assert.equal(objects[0].index,42,'object captions retain original capture IDs after tracking gaps');
assert.equal(bitmapClosed,1);assert.equal(detectorClosed,1);
console.log('PASS: object source-frame IDs and detector/bitmap cleanup');
