import assert from 'node:assert/strict';
import {setupTopologyReview} from '../plan-topology-ui.mjs?v=20261213-layout';
class Element{constructor(){this.children=[];this.style={};}append(e){this.children.push(e);}replaceChildren(){this.children=[];}}
const elements=new Map(),$=s=>{if(!elements.has(s))elements.set(s,new Element());return elements.get(s);};globalThis.document={querySelector:$,createElement:()=>new Element()};
const polygon=[{x:10,y:10},{x:210,y:10},{x:210,y:210},{x:10,y:210}];
const original=[{x1:10,y1:10,x2:90,y2:10,kind:'wall'},{x1:150,y1:10,x2:210,y2:10,kind:'wall'},{x1:30,y1:30,x2:60,y2:30,kind:'wall'}];
let state={lines:structuredClone(original),candidates:[{id:'living',name:'居間',kind:'room',x:100,y:100,state:'accepted',polygon}],scale:.01,scaleY:.01,busy:false},replacements=[];
const ui=setupTopologyReview({getState:()=>state,changed(){ui.render();},replaceLines:(lines,options)=>{replacements.push({lines,options});if(lines)state.lines=lines;}});ui.render();
$('#topologyRebuild').onclick();assert.equal(ui.pending,true);assert.deepEqual(state.lines,original);$('#topologyCancel').onclick();assert.equal(ui.pending,false);assert.equal(replacements.length,0);assert.deepEqual(state.lines,original);
$('#topologyFindDoors').onclick();assert.equal($('#topologyOpenings').children.length,1);const row=$('#topologyOpenings').children[0];row.children.find(b=>b.textContent==='使わない').onclick();assert.equal($('#topologyOpenings').children.length,0);assert.deepEqual(state.lines,original);assert.equal(replacements.length,0);
$('#topologyRebuild').onclick();$('#topologyApply').onclick();assert.equal(ui.pending,false);assert.equal(replacements.length,1);assert.equal(replacements[0].options.keepCandidates,true);assert.equal(state.lines.length,4);
state={...state,lines:structuredClone(original)};ui.render();$('#topologyRebuild').onclick();state.scale=.02;ui.render();assert.equal(ui.pending,false,'Changing dimensions invalidates an old preview');$('#topologyApply').onclick();assert.equal(replacements.length,1);
console.log('PASS: rebuild preview cancel/apply, rejected opening candidate and stale preview invalidation');
