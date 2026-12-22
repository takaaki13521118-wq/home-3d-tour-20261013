import assert from 'node:assert/strict';
import {reconstruct,encodeCloud,decodeCloud} from '../scan-core.mjs';
const w=320,h=200;
let seed=47;
const texture=Uint8Array.from({length:w*h},()=>((seed=Math.imul(1664525,seed)+1013904223)>>>16)&255);
function image(step,dy=0){
  const frame=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x+step*(x<w/2?16:8),v=y-dy;
    frame.fill(texture[v*w+u]||0,4*(y*w+x),4*(y*w+x)+3);
  }
  return frame;
}
const left=image(0),right=image(1,3);
const cloud=reconstruct({w,h,frames:[left,left,right]});
assert.equal(cloud.index,2);
assert.ok(cloud.coverage>60);
const near=[],far=[];
for(let i=0;i<cloud.xyz.length;i+=3){
  (cloud.xyz[i]<0?near:far).push(1-cloud.xyz[i+2]);
}
const median=a=>a.sort((a,b)=>a-b)[a.length>>1];
assert.ok(Math.abs(median(far)/median(near)-2)<.03);
for(const frames of [[left,left],[right,left],[left,new Uint8Array(w*h*4)]]){
  assert.throws(()=>reconstruct({w,h,frames}),/奥行き/);
}
const bytes=encodeCloud(cloud),restored=decodeCloud(bytes.buffer);
assert.deepEqual(restored.xyz,cloud.xyz);
assert.deepEqual(restored.rgb,cloud.rgb);
assert.throws(()=>decodeCloud(bytes.buffer.slice(0,-1)));
console.log('Stereo depth, vertical alignment, bad inputs, PLY roundtrip passed',cloud.coverage+'%');
