import assert from 'node:assert/strict';
import {clipBudget,clipLinks,prunePoseSpikes,roomGraph,mapScan,detectPassages} from '../walk-core.mjs';
import {houseFrames} from './walk-scene.mjs';
import {runSfM} from '../vendor/splat/src/sfm/sfm.js';

assert.throws(()=>clipBudget([120,61]));
assert.throws(()=>clipBudget([2,2,2,2,2]));
assert.equal(clipBudget([2,2,2,174]).reduce((s,n)=>s+n),180);
const poses=Array.from({length:42},(_,i)=>({x:i<=20?i:40-i,z:0,link:i>0,i,a:0}));
const zones=[{via:poses[10],normal:[1,0]},{via:poses[30],normal:[-1,0]}];
const rooms=roomGraph(poses,zones,1);
assert.equal(rooms.length,2);
assert.equal(poses[38].room,poses[0].room);
assert.equal(zones[1].repeat,true);
const walls=Array.from({length:29},(_,i)=>({x:10,z:i-14})).filter(p=>Math.abs(p.z)>2);
const traverse=poses.slice(0,21);
assert.equal(detectPassages(traverse,walls,1).length,1);
traverse[10].link=false;
assert.equal(detectPassages(traverse,walls,1).length,0);

// Simulate three partially overlapping video clips. No direct A-C overlap required.
const cams=Array.from({length:12},(_,imgIdx)=>({imgIdx,R:[1,0,0,0,1,0,0,0,1],t:[0,0,0],cx:180,cy:120,f:300}));
const bridge=k=>Array.from({length:30},(_,i)=>({views:[k,k+1,k+2,k+4,k+5,k+6],X:[i%5-2,Math.floor(i/5)-2,6]}));
const points=bridge(0).concat(bridge(4));
assert.deepEqual(clipLinks({cams,points},[4,8]).missing,[]);
assert.deepEqual(clipLinks({cams,points:bridge(0)},[4,8]).missing,[3]);
assert.ok(clipLinks({cams,points:points.map(p=>({...p,X:[0,0,1]}))},[4,8]).missing.length);

// Full pixel-to-geometry solve. Two clips taken at different sampling intervals.
const first=houseFrames(),second=houseFrames({count:42});
const frames=first.frames.slice(0,22).concat(second.frames.slice(16));
const truth=first.truth.slice(0,22).concat(second.truth.slice(16));
const recon=await runSfM(frames,()=>{},()=>[.4,.5,.6],{graph:'dense',keepObservations:true,pairRelaxGap:true,workers:false,siftFeats:1250});
recon.breaks=[22];
prunePoseSpikes(recon,recon.breaks);
assert.deepEqual(clipLinks(recon,recon.breaks).missing,[]);
const map=mapScan(recon);
assert.ok(map.poses.length>=44);
assert.equal(map.poses.find(p=>p.i===22).link,false);
assert.equal(map.zones.length,2);
assert.equal(map.rooms.filter(r=>r.neighbours.length).length,3);
map.zones.forEach((z,i)=>assert.ok(Math.abs(truth[z.via.i][1]-first.doors[i])<.35));
console.log('PASS: overlapping clips, doorway position, return path, disconnected and ambiguous matches');

const noisy={cams:cams.map((c,i)=>({...c,t:[i===0?30:i===6?100:i,0,0]})),points:[{views:[0,1]},{views:[1,2,3]}]};
prunePoseSpikes(noisy);
assert.equal(noisy.rejected,2);
assert.equal(noisy.points.length,1);
const clean={cams:cams.map((c,i)=>({...c,t:[i===0?30:i,0,0]})),points:[]};
prunePoseSpikes(clean,[1]);
assert.equal(clean.cams.length,12);
