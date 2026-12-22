import assert from 'node:assert/strict';
import {turnFrames} from './walk-turn.mjs';
import {mapScan,prunePoseSpikes} from '../walk-core.mjs';
import {runSfM} from '../vendor/splat/src/sfm/sfm.js';

for(const ramp of [true,false]){
 const {frames,truth}=turnFrames({ramp});
 const result=await runSfM(frames,()=>{},()=>[.45,.45,.45],{graph:'walk',keepObservations:true,pairRelaxGap:true,workers:false,siftFeats:1250});
 prunePoseSpikes(result);
 const m=mapScan(result);
 assert.ok(m.poses.length>=frames.length*.93);
 assert.equal(m.zones.length,0);
 if(ramp){
   assert.equal(m.reason,'slope');
   assert.ok(m.uncertain&&!m.levels&&!m.stairs);
 }else{
   assert.equal(m.levels.length,2);
   assert.equal(m.stairs.length,1);
   const flight=m.stairs[0];
   assert.equal(flight.turn,'折り返し');
   const [x,z,y]=truth[flight.landing.i];
   assert.ok(Math.abs(x)<.5&&z>5.66&&Math.abs(y-2.84)<.1);
   assert.deepEqual(flight.rooms,[0,0]);
   assert.equal(flight.ascending,true);
 }
 console.log(ramp?'smooth surface held for review':'U-turn and landing identified',m.poses.length);
}

const {replaySpan}=await import('../walk-core.mjs');
const views=[false,true,true,false,true,true].map(link=>({link}));
assert.deepEqual(replaySpan(views,.5),{start:.5,end:2});
assert.equal(replaySpan(views,2),null);
assert.equal(replaySpan(views,2.5),null);
assert.deepEqual(replaySpan(views,3),{start:3,end:5});
assert.deepEqual(replaySpan(views,5),{start:0,end:2});
