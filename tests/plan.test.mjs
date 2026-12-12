import assert from 'node:assert/strict';
import {detectLayoutWalls,detectWalls,makePlanDesign,validatePlanDesign,planSpawn,planAllowed,rasterReviewNeeded,closestLine,addOpening,openParallelWalls} from '../plan-core.mjs?v=20261213-rooms';
import {validateDesign,createDesignHistory,interiorStartRoom,designShareURL} from '../house-core.mjs?v=20261213-rooms';
const width=240,height=180,data=new Uint8ClampedArray(width*height*4).fill(255);
function rect(x,y,w,h){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){const p=(j*width+i)*4;data[p]=data[p+1]=data[p+2]=0;}}
rect(20,20,200,4);rect(20,156,200,4);rect(20,20,4,140);rect(216,20,4,140);rect(118,20,4,80);rect(118,125,4,35);rect(50,60,8,8); // short text-like noise
const lines=detectWalls({width,height,data},{minLength:24,merge:5});assert(lines.length>=6&&lines.length<15);
assert(lines.some(l=>Math.abs(l.y1-21.5)<3&&Math.abs(l.y2-l.y1)<1&&l.x2-l.x1>190));
assert(!lines.some(l=>l.x1>=50&&l.x2<=58&&l.y1>=60&&l.y2<=68));
const thickImage=new Uint8ClampedArray(width*height*4).fill(255);
const paint=(pixels,x,y,w,h)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){const p=(j*width+i)*4;pixels[p]=pixels[p+1]=pixels[p+2]=0;}};
for(const [x,y,w,h] of [[20,20,200,8],[20,140,200,8],[20,20,8,128],[212,20,8,128],[20,169,200,2]])paint(thickImage,x,y,w,h);
const withoutDimensions=detectWalls({width,height,data:thickImage},{minLength:24,merge:5});
assert(!withoutDimensions.some(l=>Math.abs(l.y1-169.5)<2&&Math.abs(l.y2-l.y1)<1));
assert(detectWalls({width,height,data:thickImage},{minLength:24,merge:5,minStroke:1}).some(l=>Math.abs(l.y1-169.5)<2));
const thinImage=new Uint8ClampedArray(width*height*4).fill(255);
for(const [x,y,w,h] of [[20,20,200,2],[20,140,200,2],[20,20,2,122],[218,20,2,122]])paint(thinImage,x,y,w,h);
assert(detectWalls({width,height,data:thinImage},{minLength:24,merge:5}).length>=4);
// Short, progressively shifted strokes must not drag a long wall away from its source.
const drifting=new Uint8ClampedArray(width*height*4).fill(255);
paint(drifting,20,20,200,4);
for(let k=0;k<10;k++)paint(drifting,30+k*5,24+k*4,100,4);
const stable=detectWalls({width,height,data:drifting},{minLength:24,merge:10});
assert(stable.some(l=>l.x2-l.x1>190&&Math.abs(l.y1-21.5)<2));
assert(!stable.some(l=>l.x2-l.x1>190&&l.y1>25));
const d=makePlanDesign(lines,width,height,{width:12,height:2.6});assert.equal(d.depth,9);assert.deepEqual(validateDesign(JSON.parse(JSON.stringify(d))),d);assert.equal(interiorStartRoom(d),'planWalk');
const spawn=planSpawn(d);assert(spawn);assert(planAllowed(d,spawn.x,spawn.z));assert(!planAllowed(d,99,0));
assert.equal(rasterReviewNeeded(lines),false);
assert.equal(rasterReviewNeeded(Array.from({length:51},()=>lines[0])),true);
const annotated=makePlanDesign([{x1:50,y1:40,x2:180,y2:40},{x1:50,y1:140,x2:180,y2:140},{x1:50,y1:40,x2:50,y2:140},{x1:180,y1:40,x2:180,y2:140},{x1:20,y1:0,x2:20,y2:180},{x1:220,y1:0,x2:220,y2:180}],240,180,{width:12});
const centered=planSpawn(annotated);assert(centered&&Math.abs(centered.x)<2&&Math.abs(centered.z)<2);
const hit=closestLine([{x1:10,y1:20,x2:210,y2:20,kind:'wall'}],100,23,5);assert.equal(hit.index,0);assert.equal(closestLine(lines,-100,-100,3),null);
const split=addOpening({x1:10,y1:20,x2:210,y2:20,kind:'wall'},.95,30,'door');assert.equal(split.length,3);assert.equal(split[1].kind,'door');assert(Math.abs(split[1].x2-split[1].x1-30)<1e-8);
assert.throws(()=>addOpening({x1:0,y1:0,x2:10,y2:0,kind:'wall'},.5,30,'door'));
for(const change of [{thickness:NaN},{width:Infinity},{walls:[]},{height:99},{wall:'red'},{walls:[{x1:0,x2:0,z1:0,z2:0,kind:'wall'}]}])assert.throws(()=>validatePlanDesign({...d,...change}));
const h=createDesignHistory();h.push(d);h.push({...d,name:'second'});const restored=h.undo();restored.walls[0].x1=999;assert.equal(h.redo().name,'second');assert.notEqual(h.undo().walls[0].x1,999);
const shared=designShareURL('https://example.test/',d);assert.deepEqual(validateDesign(JSON.parse(decodeURIComponent(shared.split('#design=')[1]))),d);
const empty=new Uint8ClampedArray(width*height*4).fill(255);assert.equal(detectWalls({width,height,data:empty}).length,0);assert.throws(()=>detectWalls({width,height,data},{minLength:0}));
console.log('PASS: raster wall detection, noise rejection, dimensions, plan validation, safe spawn, openings, save/share and deep history');

const paired=[{x1:0,y1:20,x2:200,y2:20,kind:'wall'},{x1:0,y1:25,x2:200,y2:25,kind:'wall'},{x1:0,y1:50,x2:200,y2:50,kind:'wall'}];const opened=openParallelWalls(paired,{index:0,t:.5},30,'door',8);assert.equal(opened.filter(l=>l.kind==='door').length,2);assert.equal(opened.at(-1).y1,50);console.log('PASS: paired wall outlines receive matching openings');

const {insertPlanDoor}=await import('../plan-core.mjs?v=20261213-rooms');
const closed=[{x1:0,y1:50,x2:200,y2:50,kind:'wall'},{x1:200,y1:55,x2:0,y2:55,kind:'wall'}];
const doorSpanOpened=insertPlanDoor(closed,{x:80,y:50},{x:120,y:50},6);
assert.equal(doorSpanOpened.filter(l=>l.kind==='door').length,1);
assert.equal(doorSpanOpened.length,5);
assert(doorSpanOpened.filter(l=>l.kind==='wall').every(l=>Math.max(l.x1,l.x2)<=80||Math.min(l.x1,l.x2)>=120));
assert.equal(insertPlanDoor([], {x:80,y:50},{x:120,y:50}).length,1);
assert.throws(()=>insertPlanDoor([{...closed[0],kind:'window'}],{x:80,y:50},{x:120,y:50},6));
assert.equal(closed[0].x2,200);
console.log('PASS: door span opens parallel wall outlines and existing gaps without mutating originals');

// An off-centre enclosed room surrounded by a large blank sheet must win
// over the exterior margin; separate closed rooms remain separately enterable.
const {planSpaces}=await import('../plan-space.mjs?v=20261213-rooms');
const perimeter=(x,z,w,h)=>[[x,z,x+w,z],[x+w,z,x+w,z+h],[x+w,z+h,x,z+h],[x,z+h,x,z]].map(([x1,z1,x2,z2])=>({x1,z1,x2,z2,kind:'wall'}));
const marginPlan={version:2,width:20,depth:20,height:2.6,thickness:.12,wall:'#eeeeee',roof:'none',walls:[...perimeter(-8,-7,4,3),...perimeter(2,2,3,3)]};
const marginSpaces=planSpaces(marginPlan);assert.equal(marginSpaces.rooms.length,2);const roomStart=planSpawn(marginPlan);assert(roomStart.x>-8&&roomStart.x<-4&&roomStart.z>-7&&roomStart.z<-4);
for(const room of marginSpaces.rooms)assert(planAllowed(marginPlan,room.point.x,room.point.z));
const unmarkedDoor={...marginPlan,walls:[
 ...perimeter(-2,-2,4,4).slice(1),
 {kind:'wall',x1:-2,z1:-2,x2:-.45,z2:-2},
 {kind:'wall',x1:.45,z1:-2,x2:2,z2:-2}
]};
const provisional=planSpaces(unmarkedDoor);
assert.equal(provisional.rooms.length,1);
assert.equal(provisional.provisional,true);
assert(planAllowed(unmarkedDoor,0,-2));
assert.equal(unmarkedDoor.walls.length,5);
const openPlan={...marginPlan,walls:marginPlan.walls.slice(0,3)};assert.equal(planSpaces(openPlan).rooms.length,0);assert(planSpawn(openPlan));
console.log('PASS: interior-first spawn with oversized image margins, room choices, open-plan fallback and clear entry points');

const partitionImage = new Uint8ClampedArray(width*height*4).fill(255);
paint(partitionImage, 40, 20, 3, 100);
paint(partitionImage, 40, 60, 19, 3);
paint(partitionImage, 90, 75, 19, 3);
const partition = detectLayoutWalls({width,height,data:partitionImage});
assert(partition.some(l=>l.x1===40 && l.x2===58 && l.y1===61), 'Keep short return at a junction');
assert(!partition.some(l=>l.y1===76), 'Do not turn a detached furniture stroke into a wall');
