import assert from 'node:assert/strict';
import {frameCount,sector,heading,inspect,detectPassages,mapScan} from '../walk-core.mjs';
import {createSession} from '../vendor/splat/src/session.js';
import {runSfM} from '../vendor/splat/src/sfm/sfm.js';
assert.equal(typeof createSession,'function');
assert.equal(typeof runSfM,'function');
assert.equal(frameCount(30),75);
assert.equal(frameCount(180),180);
assert.throws(()=>frameCount(181));
assert.throws(()=>frameCount(Infinity));
assert.equal(heading({alpha:null,gamma:0,beta:90}),null);
assert.equal(sector(heading({alpha:90,gamma:0,beta:90})),9);
assert.equal(sector(-359),0);
const blank=new Uint8Array(96*72*4);
assert.equal(inspect(blank).usable,false);
assert.equal(inspect(blank.fill(255)).usable,false);
for(let i=0;i<blank.length;i++)blank[i]=((i>>2)%7)*36;
assert.equal(inspect(blank).usable,true);
const path=Array.from({length:21},(_,i)=>({x:i-10,z:0,link:i>0}));
const walls=[{x:0,z:2},{x:0,z:-2}];
assert.equal(detectPassages(path,walls,1).length,1);
assert.equal(detectPassages(path,walls.slice(0,1),1).length,0);
path[10].link=false;
assert.equal(detectPassages(path,walls,1).length,0);
const cams=[0,1,5,6].map((imgIdx,i)=>({imgIdx,R:[1,0,0,0,1,0,0,0,1],t:[-.2*i,0,0],cx:200,f:350}));
const points=Array.from({length:260},(_,i)=>({X:[(i%26-13)/10,(Math.floor(i/26)-5)/5,3],rgb:[.5,0,1]}));
const map=mapScan({cams,points});
assert.ok(map.walls.length&&map.free.length);
assert.equal(map.poses[1].x,.2);
assert.equal(map.poses[1].link,true);
assert.equal(map.poses[2].link,false);
assert.equal(map.poses[3].link,true);
assert.throws(()=>mapScan({cams,points:[]}));
console.log('PASS: capture budget, sensor, texture warnings, relative map, door bottleneck and gaps');

// Exercise the last batch without a GPU, including the library's holdout lookup.
import {trainingOptions} from '../walk-core.mjs';
const session=createSession({...trainingOptions,maxIters:5});
session.holdout=session.opts.holdout;
session.trainer={iter:5,n:100,camMeta:[{w:200}],readLoss:async()=>1,
  evalCamPsnr:async()=>assert.fail('validation view must be disabled'),
  device:{queue:{onSubmittedWorkDone:()=>{}}}};
session.training=true;
session._frameCount=0;
let complete=false;
session.on('event',e=>complete=e.kind==='train-complete');
await session._frameLoop();
assert.equal(complete,true);
assert.equal(session.training,false);
