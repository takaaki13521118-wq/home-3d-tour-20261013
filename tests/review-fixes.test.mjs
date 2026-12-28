import assert from 'node:assert/strict';
import {wallsFromRooms,traceRooms,inPolygon} from '../plan-topology.mjs?v=20261213-rooms';
import {clipCADLines} from '../cad-core.mjs?v=20261207-fixes';
const rect=(l,t,r,b)=>[{x:l,y:t},{x:r,y:t},{x:r,y:b},{x:l,y:b}];
const candidate=(id,p)=>({id,name:id,state:'accepted',kind:'room',polygon:p,x:(p[0].x+p[2].x)/2,y:(p[0].y+p[2].y)/2});
const rooms=[candidate('a',rect(0,0,210,210)),candidate('b',rect(210.5,0,420,210))];
const opening={x1:210.2,y1:70,x2:210.2,y2:126,kind:'door'};
const built=wallsFromRooms(rooms,[opening],{scale:1/70,scaleY:1/70,tolerance:.05});
assert.equal(built.filter(l=>l.kind==='door').length,1);
assert.equal(built.filter(l=>l.x1>209&&l.x1<212&&l.x2>209&&l.x2<212).length,3,'Shared wall must not be doubled');
assert(Math.abs(built.find(l=>l.kind==='door').y2-built.find(l=>l.kind==='door').y1-56)<1e-8,'Snapping must not shrink doorway width');
assert.throws(()=>wallsFromRooms(rooms,[{...opening,x1:220,x2:220}],{scale:1/70,tolerance:.05}),/輪郭から外れ/);
assert.throws(()=>wallsFromRooms(rooms,[{...opening,y1:190,y2:250}],{scale:1/70,tolerance:.05}),/輪郭から外れ/,'Do not trim a partially covered door to force acceptance');
const boundary=[{x1:150.4,y1:150.4,x2:914.5,y2:150.4,kind:'wall'},{x1:914.5,y1:150.4,x2:914.5,y2:659.5,kind:'wall'},{x1:914.5,y1:659.5,x2:150.4,y2:659.5,kind:'wall'},{x1:150.4,y1:659.5,x2:150.4,y2:150.4,kind:'wall'}];
const clipped=clipCADLines(boundary,150,150,764,509,{boundaryTolerance:1.5});
assert.equal(clipped.length,4,'Centerline crop keeps east and south walls');
assert(clipped.every(l=>[l.x1,l.x2].every(x=>x>=0&&x<=764)&&[l.y1,l.y2].every(y=>y>=0&&y<=509)));
assert.equal(clipCADLines([{x1:920,y1:150,x2:920,y2:659,kind:'wall'}],150,150,764,509,{boundaryTolerance:1.5}).length,0,'Do not pull a nearby exterior dimension line into the model');
const perimeter=rect(0,0,200,100).map((p,i,a)=>({x1:p.x,y1:p.y,x2:a[(i+1)%4].x,y2:a[(i+1)%4].y,kind:'wall'}));
const partition=[{x1:100,y1:0,x2:100,y2:30,kind:'wall'},{x1:100.7,y1:30,x2:100.7,y2:70,kind:'door'},{x1:100,y1:70,x2:100,y2:100,kind:'wall'}];
const regions=traceRooms([...perimeter,...partition],200,100);
assert.equal(regions.length,2,'Manual doorway offset must not leak into the next room');
assert(!regions.find(r=>inPolygon(r.polygon,50,50)).polygon.some(p=>p.x>101));
console.log('PASS: measured rebuild tolerance, shared wall deduplication, full opening coverage, symmetric crop and doorway room boundaries');

// Replay Claude's synthetic nine-room geometry rather than only tiny rectangles.
const fs=await import('node:fs');
const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/house-c-review.json',import.meta.url),'utf8'));
const {prepareRoomRebuild}=await import('../plan-topology.mjs?v=20261213-rooms');
const options={scale:fixture.width/fixture.source.w,scaleY:fixture.width*fixture.aspect/fixture.source.h,tolerance:.05};
const prepared=prepareRoomRebuild(fixture.candidates,fixture.lines.filter(l=>l.kind!=='wall'),options);
assert(prepared.lines.some(l=>l.kind==='door'));assert.equal(prepared.candidates.filter(c=>c.state==='accepted').length,9);
assert.equal(clipCADLines(fixture.originalDetectedLines,150,150,764,509,{boundaryTolerance:1.5}).length,24);
const recovered=traceRooms(fixture.lines,fixture.source.w,fixture.source.h);
for(const [name,min,max]of [['LDK',22,24],['階段',3,4]]){const c=fixture.candidates.find(c=>c.name===name),r=recovered.find(r=>inPolygon(r.polygon,c.x,c.y));assert(r,name+' not found');const area=Math.abs((await import('../plan-topology.mjs?v=20261213-rooms')).polygonArea(r.polygon))*options.scale*options.scaleY;assert(area>min&&area<max,name+' leaked across its opening');}
console.log('PASS: Claude house C manual nine-room rebuild, all 24 cropped lines, separate LDK and stair boundaries');

// Independent finger-picked corners can create tiny opposite tilts on a shared
// wall. Keep one complete doorway and its walkability, not two thin walls.
const {makePlanDesign,planSolids,planAllowed}=await import('../plan-core.mjs');
const {approvedAnnotations}=await import('../plan-semantic.mjs');
for(const tilt of [.1,.5,1,2,3]){
 const pair=[candidate('左室',[{x:10,y:10},{x:210,y:10},{x:210+tilt,y:410},{x:10,y:410}]),candidate('右室',[{x:210+tilt,y:10},{x:410,y:10},{x:410,y:410},{x:210,y:410}])];
 const before=structuredClone(pair),review=prepareRoomRebuild(pair,[{x1:210,y1:155,x2:210,y2:245,kind:'door'}],{scale:.01,tolerance:.05});
 assert.deepEqual(pair,before,'preview must not mutate the saved room outlines');
 const d=makePlanDesign(review.lines,500,500,{width:5,annotations:approvedAnnotations(review.candidates,500,500),roomsReviewed:true});
 const doors=d.walls.filter(w=>w.kind==='door');assert.equal(doors.length,1,'reviewed opening is not duplicated');
 assert.ok(Math.abs(Math.hypot(doors[0].x2-doors[0].x1,doors[0].z2-doors[0].z1)-.9)<.0001,'opening keeps its width');
 const x=(doors[0].x1+doors[0].x2)/2,z=(doors[0].z1+doors[0].z2)/2,solids=planSolids(d);
 for(const dx of [-.2,-.1,0,.1,.2])assert.ok(planAllowed(d,x+dx,z,solids),'door can be crossed after rebuild');
 for(const [i,c]of review.candidates.entries())for(const [j,p]of c.polygon.entries())assert.ok(Math.hypot(p.x-before[i].polygon[j].x,p.y-before[i].polygon[j].y)*.01<=.05+1e-9,'physical correction stays within the preview tolerance');
}
const diagonalPair=[candidate('斜め左',[{x:10,y:10},{x:210,y:10},{x:310,y:410},{x:10,y:410}]),candidate('斜め右',[{x:210,y:10},{x:410,y:10},{x:410,y:410},{x:310,y:410}])];
const diagonal=prepareRoomRebuild(diagonalPair,[],{scale:.01,tolerance:.05});
assert.deepEqual(diagonal.candidates.map(c=>c.polygon),diagonalPair.map(c=>c.polygon),'genuine diagonal walls stay diagonal');
const lone=[candidate('単独の小さな傾き',[{x:10,y:10},{x:210,y:10},{x:211,y:410},{x:10,y:410}])];
assert.deepEqual(prepareRoomRebuild(lone,[],{scale:.01,tolerance:.05}).candidates[0].polygon,lone[0].polygon,'a lone edge is not automatically straightened');
console.log('PASS: tiny shared-edge tilts, valid model generation, doorway clearance, bounded preview corrections and preserved diagonal/lone walls');

// A resize must use the last stable image center, not a scroll-clamped position.
const {setupPlanComparison}=await import('../plan-compare.mjs?v=20261207-fixes');
const elements=new Map();const $=s=>{if(!elements.has(s))elements.set(s,{checked:false,style:{},handlers:{},classList:{toggle(){}},addEventListener(t,fn){this.handlers[t]=fn;},getContext(){return {drawImage(){}};}});return elements.get(s);};
globalThis.document={querySelector:$};let resize;
globalThis.ResizeObserver=class{constructor(fn){resize=fn;}observe(){}};
const compare=setupPlanComparison({onChange(){}}),editor=$('#planViewport'),reference=$('#planOriginalViewport');
Object.assign(editor,{clientWidth:400,clientHeight:300,scrollWidth:1200,scrollHeight:900,scrollLeft:580,scrollTop:480});Object.assign(reference,editor,{handlers:reference.handlers});$('#planCompare').checked=true;
compare.render({width:1000,height:750},{available:true,locked:false,zoom:3});
Object.assign(editor,{clientWidth:300,clientHeight:150,scrollWidth:900,scrollHeight:675,scrollLeft:0,scrollTop:0});Object.assign(reference,{clientWidth:300,clientHeight:150,scrollWidth:900,scrollHeight:675});editor.handlers.scroll();resize();
assert(Math.abs((editor.scrollLeft+150)/900-.65)<1e-9);assert(Math.abs((editor.scrollTop+75)/675-.7)<1e-9);
assert.equal(reference.scrollLeft,editor.scrollLeft);assert.equal(reference.scrollTop,editor.scrollTop);
Object.assign(editor,{clientWidth:400,clientHeight:300,scrollWidth:1200,scrollHeight:900});Object.assign(reference,{clientWidth:400,clientHeight:300,scrollWidth:1200,scrollHeight:900});resize();assert.equal(editor.scrollLeft,580);assert.equal(editor.scrollTop,480);
delete globalThis.ResizeObserver;
console.log('PASS: comparison center retained through portrait/landscape round trip and pre-resize scroll clamping');
