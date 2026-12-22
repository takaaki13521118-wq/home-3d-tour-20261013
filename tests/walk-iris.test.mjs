import assert from 'node:assert/strict';
import {panorama} from '../walk-photos.mjs';
import {boundary,missingFraction,composite} from '../walk-iris.mjs';
import {generateIris,readIrisImage} from '../walk-iris-service.mjs';

const width=256,height=128;
const cameras=angles=>angles.map((angle,imgIdx)=>{
  const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return {imgIdx,R:[c,0,-s,0,1,0,s,0,c],t:[0,0,0],f:22,cx:16,cy:16};
});
function sky(angles){
  const cams=cameras(angles);
  // Deliberately match the grid colour. The mask must use projection, never a colour key.
  const frames=cams.map(()=>({fw:32,fh:32,tw:32,th:32,rgb:Float32Array.from({length:32*32*3},(_,i)=>[20,40,43][i%3]/255)}));
  return panorama({cams,points:[{X:[0,0,2]}]},frames,width);
}
const ring=sky([0,60,120,180,240,300]);
assert.ok(ring.observed.slice(width*64,width*65).every(Boolean));
assert.ok(missingFraction(ring)>0&&missingFraction(ring)<.6);
const gap=sky([0,60,120,240,300]);
assert.equal(gap.observed[64*width],0);assert.equal(gap.observed[65*width-1],0);
assert.ok(missingFraction(gap)>missingFraction(ring));
const edges=boundary(gap),before=gap.pixels.slice();
const sample=Uint8ClampedArray.from({length:before.length},(_,i)=>i%4===0?(i/4)%width:255);
for(const yaw of [-180,0,90,450]){
  for(const mark of [false,true]){
    const merged=composite(gap,sample,{yaw,mark,edges});
    for(let i=0;i<gap.observed.length;i++){
      if(gap.observed[i])for(let j=4*i;j<4*i+4;j++)assert.equal(merged[j],before[j]);
      else if(!mark)assert.equal(merged[4*i],((i+Math.round(yaw*width/360))%width+width)%width);
    }
  }
}
assert.deepEqual(before,gap.pixels);
assert.throws(()=>composite(gap,sample.slice(4)));
const seam={width:12,height:6,observed:new Uint8Array(72)};
seam.observed[0]=1;
assert.equal(boundary(seam)[11],1);
assert.equal(boundary(seam)[60],5);
assert.equal(missingFraction({...seam,observed:new Uint8Array(72).fill(1)}),0);
await assert.rejects(generateIris([],null));
console.log('PASS: overlapping ring, missing rear wall, seam wrap, pitch edges, rotation, original pixels preserved');

// An optional generation must not send filenames, credentials, or retry on failures.
const oldFetch=globalThis.fetch;
const shot=new Blob(['fixture'],{type:'image/jpeg'});
const origin='https://speridlabs-iris-360.hf.space/gradio_api';
let session,requests=0,fail=false;
globalThis.fetch=async(url,options)=>{
  requests++;
  assert.equal(options.credentials,'omit');
  assert.equal(options.referrerPolicy,'no-referrer');
  assert.equal(options.redirect,'error');
  if(url===origin+'/upload'){
    assert.deepEqual(options.body.getAll('files').map(f=>f.name),['view-1.jpg']);
    if(fail)return new Response('quota exceeded',{status:429});
    return Response.json(['/tmp/gradio/file.jpg']);
  }
  if(options.method==='POST'){
    const body=JSON.parse(options.body);
    if(url.endsWith('/attach')){
      session=body.session_hash;
      assert.equal(body.data[0].length,1);
    }else{
      assert.equal(url,origin+'/call/generate');
      assert.equal(session,body.session_hash);
      assert.equal(body.data[0],'fast');
    }
    return Response.json({event_id:'12345678'});
  }
  if(url===origin+'/file=/tmp/out.png')return new Response('result',{headers:{'content-type':'image/png'}});
  const results=url.endsWith('attach/12345678')?[{value:[{}]}]:[null,null,{url:origin+'/file=/tmp/out.png'}];
  const stream=new TextEncoder().encode('event: heartbeat\r\ndata: null\r\n\r\nevent: complete\ndata: '+JSON.stringify(results)+'\n\n');
  return new Response(new ReadableStream({start(c){
    for(let i=0;i<stream.length;i+=3)c.enqueue(stream.slice(i,i+3));c.close();
  }}));
};
try{
  const result=await generateIris([shot],new AbortController().signal);
  assert.equal(await result.text(),'result');assert.equal(requests,6);
  fail=true;
  await assert.rejects(generateIris([shot],new AbortController().signal),/無料枠/);
  assert.equal(requests,7);
}finally{globalThis.fetch=oldFetch}
console.log('PASS: one anonymous session, metadata boundaries, event handling, no retry after quota error');

// Exercise external failures without uploading any photos or consuming a demo quota.
for(const [status,detail,expected] of [
  [429,'quota exceeded',/無料枠/],
  [500,'ZeroGPU worker unavailable',/生成用GPU/],
  [503,'service busy',/混雑/],
  [500,'unknown service error',/結果を取得できません/]
]){
  let calls=0,cancelled=false;
  globalThis.fetch=async()=>{calls++;return new Response(new ReadableStream({
    start(c){c.enqueue(new TextEncoder().encode(detail))},
    cancel(){cancelled=true}
  }),{status})};
  try{await assert.rejects(generateIris([shot],new AbortController().signal),expected)}
  finally{globalThis.fetch=oldFetch}
  assert.equal(calls,1);assert.equal(cancelled,true);
}
// No content-length is common for streamed output. Do not wait for an oversized body to end.
let cancelled=false;
const huge=new Response(new ReadableStream({
  start(c){for(let i=0;i<5;i++)c.enqueue(new Uint8Array(10e6))},
  cancel(){cancelled=true}
}),{headers:{'Content-Type':'image/png'}});
await assert.rejects(readIrisImage(huge),/40MB/);assert.equal(cancelled,true);
await assert.rejects(readIrisImage(new Response('oops',{headers:{'Content-Type':'text/html'}})));
await assert.rejects(readIrisImage(new Response('',{headers:{'Content-Type':'image/png'}})));
const aborted=new AbortController();aborted.abort();
await assert.rejects(readIrisImage(new Response('png',{headers:{'Content-Type':'image/png'}}),aborted.signal),{name:'AbortError'});
const midstream=new AbortController();let readCount=0,stopped=false;
const interrupted=new Response(new ReadableStream({
  pull(c){readCount++;midstream.abort();c.enqueue(new Uint8Array([1,2,3]))},
  cancel(){stopped=true}
}),{headers:{'Content-Type':'image/png'}});
await assert.rejects(readIrisImage(interrupted,midstream.signal),{name:'AbortError'});
assert.equal(stopped,true);assert.ok(readCount<=2);
const valid=await readIrisImage(new Response('png',{headers:{'Content-Type':'image/png; charset=binary'}}));
assert.equal(valid.type,'image/png');assert.equal(await valid.text(),'png');
console.log('PASS: quota vs GPU vs busy errors, no resend, partial body cancellation, oversized/chunked/empty/wrong-type response, abort and retry');
