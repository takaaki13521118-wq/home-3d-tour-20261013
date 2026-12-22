import assert from 'node:assert/strict';
import {stairsFrames} from './walk-scene.mjs';
import {mapScan,prunePoseSpikes} from '../walk-core.mjs';
import {detectLevels} from '../walk-levels.mjs';
import {runSfM} from '../vendor/splat/src/sfm/sfm.js';

// Unit tests in arbitrary scale, including an upper floor above the same footprint.
const route=Array.from({length:41},(_,i)=>({i,link:i>0,x:0,y:Math.max(0,Math.min(3,(i-10)*.15)),z:i*.24}));
const samples=route.flatMap(p=>Array.from({length:18},(_,k)=>({
  x:(k%6-2)*.1,y:p.y-1.45+(k>=12?2.3:0),z:p.z+Math.floor(k/6)*.09
})));
// Smooth ramp with the very same camera path and discrete travel samples.
const smooth=samples.map((p,i)=>({...p,y:Math.min(3,Math.max(0,(p.z-2.4)*.625))+(i%18>=12?.85:-1.45)}));
assert.equal(detectLevels(route,smooth)?.reason,'slope');
const split=detectLevels(route,samples);
assert.equal(split.stairs.length,1);
assert.equal(split.stairs[0].path[0].i,10);
assert.ok(split.indices[0].every(i=>i<=10)&&split.indices[1].every(i=>i>=30));
assert.ok(!detectLevels(route.map(p=>({...p,link:p.link&&p.i!==21})),samples)?.stairs);
assert.ok(!detectLevels(route.map(p=>({...p,z:p.z/12})),samples)?.stairs);
assert.ok(!detectLevels(route.map(p=>({...p,y:p.i<20?0:3})),samples)?.stairs);
assert.ok(!detectLevels(route,samples.map(p=>({...p,x:p.x+3})))?.stairs);
const back=route.concat(route.slice(0,-1).reverse().map((p,i)=>({...p,i:i+41,link:true})));
assert.deepEqual(detectLevels(back,samples).stairs.map(s=>s.ascending),[true,false]);

// Reconstruct independent rendered video frames, not known camera extrinsics.
for(const options of [{rooms:true,count:85,pitch:.04},{down:true,pitch:.55},{lift:true,count:43,pitch:.03}]){
  const {frames,truth}=stairsFrames(options);
  const result=await runSfM(frames,()=>{},()=>[.4,.5,.6],{graph:'walk',keepObservations:true,pairRelaxGap:true,workers:false,siftFeats:1250});
  prunePoseSpikes(result);
  const m=mapScan(result);
  assert.ok(m.poses.length>=frames.length*.92);
  if(options.lift){assert.equal(m.stairs,undefined);assert.equal(m.zones.length,0);continue}
  assert.equal(m.levels.length,2);
  assert.equal(m.stairs.length,1);
  const stair=m.stairs[0];
  assert.equal(stair.ascending,!options.down);
  const first=m.poses[0],last=m.poses.at(-1);
  const run=Math.abs(truth[first.i][1]-truth[last.i][1]);
  const scaled=m.rise*run/Math.hypot(last.x-first.x,last.z-first.z);
  assert.ok(Math.abs(scaled-2.7)<.25);
  assert.ok(Math.abs(truth[stair.path[0].i][1]-(options.rooms?6.5:3.5))<.45);
  assert.ok(Math.abs(truth[stair.path.at(-1).i][1]-(options.rooms?10.55:7.55))<.45);
  assert.ok(m.levels.every(l=>!l.poses[0].link&&l.poses.every(p=>p.i<=stair.start||p.i>=stair.end)));
  assert.equal(m.zones.length,options.rooms?2:0);
  if(options.rooms){
    assert.deepEqual(m.levels.map(l=>l.rooms.length),[2,2]);
    assert.deepEqual(stair.rooms,[1,0]);
    const disconnected=mapScan({...result,breaks:[42]});
    assert.ok(!disconnected.stairs);
  }
  console.log(options.down?'down':'up',scaled,stair.start,stair.end);
}

// Two landings at identical x,z cannot share a room, even with a return
// recorded in the same file. An interruption never creates a synthetic flight.
const stacked=route.map(p=>({...p,z:p.i<=30?p.z:7.2-(p.i-30)*.72}));
const upstairs=detectLevels(stacked,samples);
assert.deepEqual(upstairs.indices.map(ids=>ids.includes(0)),[true,false]);
assert.deepEqual(upstairs.indices.map(ids=>ids.includes(40)),[false,true]);
const {readFileSync}=await import('node:fs');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
for(const id of ['wkLevels','wkConnection','wkLegend','wkStairDemo']){
  assert.equal(html.split('id="'+id+'"').length,2);
}
