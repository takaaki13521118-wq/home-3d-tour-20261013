import assert from 'node:assert/strict';
import {houseFrames} from './walk-scene.mjs';
import {runSfM} from '../vendor/splat/src/sfm/sfm.js';
import {panorama,photoBatch,checkSelection} from '../walk-photos.mjs';
import {mapScan} from '../walk-core.mjs';

assert.throws(()=>photoBatch(null,[0,1],1));
assert.throws(()=>photoBatch(null,Array(31).fill(0),1));
const base=photoBatch(null,[0,1,2],1);
assert.throws(()=>photoBatch(base,[3],.6));
assert.deepEqual(photoBatch(base,[3,4],1).files,[0,1,2,3,4]);
assert.deepEqual(base.files,[0,1,2]);
const cams=[0,2,3].map(imgIdx=>({imgIdx}));
assert.throws(()=>checkSelection(cams,[0,1,2]));
assert.throws(()=>checkSelection(cams,[0,2,3]));
assert.throws(()=>checkSelection(cams.slice(0,2)));
checkSelection(cams,[0,2]);

// Independent color views facing +z, +x and -z. Behind a missing view must remain a grid.
const width=256;
const stars=[0,Math.PI/2,Math.PI].map((a,imgIdx)=>{
  const s=Math.sin(a),c=Math.cos(a);
  return {imgIdx,R:[c,0,-s,0,1,0,s,0,c],t:[0,0,0],cx:1,cy:1,f:1};
});
const colors=stars.map((_,i)=>({tw:2,th:2,fw:2,fh:2,rgb:Array.from({length:12},(_,j)=>Number(j%3===i))}));
const sky=panorama({cams:stars,points:[{X:[0,0,1]}]},colors,width);
const at=x=>Array.from(sky.pixels.slice((width*64+x)*4,(width*64+x)*4+3));
assert.deepEqual(at(128),[255,0,0]);assert.deepEqual(at(192),[0,255,0]);
assert.deepEqual(at(0),[0,0,255]);assert.deepEqual(at(255),at(0));
assert.ok(Math.max(...at(64))<80);

const {frames}=houseFrames();
const shots=[6,0,8,2,4].map(i=>frames[i]);
const solved=await runSfM(shots,()=>{},()=>[.2,.4,.5],{graph:'dense',keepObservations:true,pairRelaxGap:false,workers:false,siftFeats:1250});
const model=mapScan({...solved,photos:true});
assert.equal(model.poses.length,5);assert.ok(model.cloud.length>100);
assert.ok(model.poses.every(p=>!p.link));assert.equal(model.zones.length,0);
assert.equal(model.rooms.length,0);
console.log('PASS: five unordered perspective photos, no fictitious route, coverage, seam, append failure and limits');
