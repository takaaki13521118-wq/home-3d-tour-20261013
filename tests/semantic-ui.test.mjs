import assert from 'node:assert/strict';
import {setupSemanticReview} from '../plan-semantic-ui.mjs?v=20261213-layout';
class Element{constructor(){this.value='';this.children=[];this.style={};}append(e){this.children.push(e);}replaceChildren(){this.children=[];}setAttribute(){}}
const elements=new Map(),$=s=>{if(!elements.has(s))elements.set(s,new Element());return elements.get(s);};
globalThis.document={querySelector:$,createElement:()=>new Element()};globalThis.window={confirm:()=>true};
let tool='pan';const ui=setupSemanticReview({getSource:()=>({width:400,height:300,canRead:true}),getLines:()=>[],changed(){},setTool:t=>tool=t,previewExclusion(){},readOCR:async()=>[]});
const rect=(l,r)=>[{x:l,y:20},{x:r,y:20},{x:r,y:200},{x:l,y:200}];
const candidates=[{id:'a',name:'居間',kind:'room',x:80,y:80,rect:{left:20,right:180,top:20,bottom:200},polygon:rect(20,180),state:'accepted'}, {id:'b',name:'収納',kind:'storage',x:280,y:80,rect:{left:220,right:380,top:20,bottom:200},polygon:rect(220,380),state:'accepted'}];
const reset=()=>ui.restore({candidates:structuredClone(candidates),selected:'a',pdfTokens:[]});
reset();$('#semanticPolygon').onclick();
assert.equal(ui.isDrawing,true,'Starting a polygon must guard 3D even before the first point');
assert.equal($('#semanticCancelShape').disabled,false,'An empty polygon session can be cancelled');
$('#semanticCancelShape').onclick();assert.equal(ui.isDrawing,false);assert.deepEqual(ui.candidates(),candidates);
$('#semanticPolygon').onclick();const draft=[{x:30,y:30},{x:170,y:30},{x:170,y:170},{x:30,y:170}];draft.forEach(p=>ui.addPoint(p));
$('#semanticList').children[1].onclick(); // Attempt to switch to storage while drawing the living room.
$('#semanticFinishCanvas').onclick();$('#semanticAccept').onclick();
assert.deepEqual(ui.candidates()[0].polygon,draft);assert.deepEqual(ui.candidates()[1],candidates[1],'A living-room draft must not overwrite storage');
assert.equal(ui.annotations()[0].name,'居間');assert.equal(ui.annotations()[1].name,'収納');
$('#semanticPolygon').onclick();ui.addPoint({x:60,y:60});ui.cancel();assert.equal(ui.isDrawing,false,'Closing the editor cancels an incomplete stroke');assert.equal(tool,'pan');
assert.deepEqual(ui.candidates()[0].polygon,draft,'Cancelling a stroke keeps the last confirmed outline');
reset();$('#semanticPolygon').onclick();ui.addPoint({x:60,y:60});$('#semanticReject').onclick();assert.equal(ui.candidates()[0].state,'accepted','Cannot reject the owner mid-stroke');
$('#semanticCancelShape').onclick();$('#semanticReject').onclick();assert.equal(ui.candidates()[0].state,'rejected');
reset();$('#semanticPolygon').onclick();ui.addPoint({x:70,y:70});ui.restore({candidates:structuredClone(candidates),selected:'b'});assert.equal(ui.isDrawing,false);assert.deepEqual(ui.candidates(),candidates);
console.log('PASS: empty polygon session, draft ownership, cancel/close, reject guard and restored state');

// Spotlight changes overlay styling only, never room geometry or approval.
reset();const savedCandidates=ui.candidates(),fills=[];
const ctx={beginPath(){},moveTo(){},lineTo(){},fill(){fills.push(this.fillStyle);},stroke(){},fillText(){},fillRect(){}};
$('#semanticSpotlight').checked=false;ui.draw(ctx);assert(fills.every(c=>c.endsWith('28')));
fills.length=0;$('#semanticSpotlight').checked=true;$('#semanticSpotlight').onchange();ui.draw(ctx);assert(fills[0].endsWith('28'));assert(fills[1].endsWith('0a'));assert.deepEqual(ui.candidates(),savedCandidates);
fills.length=0;$('#semanticList').children[1].onclick();ui.draw(ctx);assert(fills[0].endsWith('0a'));assert(fills[1].endsWith('28'));assert.deepEqual(ui.candidates(),savedCandidates);
console.log('PASS: selected-room spotlight follows selection without changing geometry or approval');

// A rejected (invisible) selection must not dim every remaining visible room.
reset();$('#semanticSpotlight').checked=true;$('#semanticReject').onclick();fills.length=0;ui.draw(ctx);assert.equal(fills.length,1);assert(fills[0].endsWith('28'),'No invisible spotlight target');
console.log('PASS: spotlight retains visible room colors after rejecting its selected candidate');
