import assert from 'node:assert/strict';
import {panorama} from '../walk-photos.mjs';
import {boundary,missingFraction,composite} from '../walk-iris.mjs';
import {generateIris} from '../walk-iris-service.mjs';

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
  return new Response('event: heartbeat\r\ndata: null\r\n\r\nevent: complete\ndata: '+JSON.stringify(results)+'\n\n');
};
try{
  const result=await generateIris([shot],new AbortController().signal);
  assert.equal(await result.text(),'result');assert.equal(requests,6);
  fail=true;
  await assert.rejects(generateIris([shot],new AbortController().signal),/無料枠/);
  assert.equal(requests,7);
}finally{globalThis.fetch=oldFetch}
console.log('PASS: one anonymous session, metadata boundaries, event handling, no retry after quota error');
