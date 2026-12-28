// Real result controller; camera, rendering, storage and worker transport are doubles.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
import {encodeCapture} from '../walk-package.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),temp=await fs.mkdtemp(path.join(os.tmpdir(),'house-walk-ui-'));
class Element{
 constructor(){this.hidden=false;this.disabled=false;this.children=[];this.dataset={};this.style={};this.value='';this.attributes={};this.open=false;this.textContent='';}
 replaceChildren(...c){this.children=c;}append(...c){this.children.push(...c);}setAttribute(k,v){this.attributes[k]=v;}getAttribute(k){return this.attributes[k]}
 removeAttribute(k){delete this.attributes[k]}pause(){}load(){}scrollIntoView(){}addEventListener(){}removeEventListener(){}
 querySelector(s){if(!this.parts)this.parts={};return this.parts[s]??=new Element();}
 showModal(){this.open=true}click(){return this.onclick?.()}get valueAsNumber(){return Number(this.value)||NaN}
 get parentElement(){return this.parent??=new Element()}
}
const nodes=new Map(),$=s=>{if(!nodes.has(s))nodes.set(s,new Element());return nodes.get(s)};
globalThis.document={hidden:false,createElement:()=>new Element(),addEventListener(){},removeEventListener(){}};
globalThis.window=new EventTarget();
Object.defineProperty(globalThis,'navigator',{value:{gpu:null},configurable:true});globalThis.innerHeight=744;globalThis.cancelAnimationFrame=()=>{};
let count=24,transportError=false,draws=0,downloads=[];
globalThis.resultDoubles={draw:()=>{draws++;return {dispose(){},focus(){},select(){},gaps(){},save(){},shell(){}}},download:(blob,name)=>downloads.push({blob,name})};
const calls=[];
globalThis.Worker=class{
 terminate(){}
 postMessage(data){calls.push(data);queueMicrotask(()=>{
  if(transportError){this.onmessage({data:{error:'追跡を再現できませんでした。'}});return}
  const cams=Array.from({length:count},(_,i)=>({imgIdx:i,R:[1,0,0,0,1,0,0,0,1],t:[-.08*i,0,0],cx:320,f:480}));
  const points=Array.from({length:1834},(_,i)=>({X:[(i%43-21)/10,(Math.floor(i/43)-20)/15,3+(i%5)*.1],rgb:[.5,.5,.5],nObs:4}));
  this.onmessage({data:{recon:{cams,points,medErr:.5,breaks:[]}}});
 })}
};
const flush=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));};
try{
 for(const file of ['walk.mjs','walk-core.mjs','walk-quality.mjs','walk-levels.mjs','walk-surfaces.mjs','video-input.mjs'])await fs.copyFile(path.join(root,file),path.join(temp,file));
 let code=await fs.readFile(path.join(temp,'walk.mjs'),'utf8');
 code=code.replace(/from '\.\/walk-photos.mjs[^']*'/,"from './photos.mjs'").replace(/from '\.\/walk-archive.mjs[^']*'/,"from './archive.mjs'").replace(/from '\.\/walk-media.mjs[^']*'/,"from './media.mjs'").replace(/from '\.\/walk-view.mjs[^']*'/,"from './view.mjs'");
 code=code.replace(/from '\.\/walk-package.mjs[^']*'/,'from '+JSON.stringify(pathToFileURL(path.join(root,'walk-package.mjs')).href));
 await fs.writeFile(path.join(temp,'walk.mjs'),code);
 await fs.writeFile(path.join(temp,'photos.mjs'),'export const photoLimit=30;export const photoBatch=()=>{};');
 await fs.writeFile(path.join(temp,'archive.mjs'),'export const drafts=async()=>globalThis.walkDraft?[{id:"old",time:1,count:39,clips:1}]:[];export const saveDraft=async()=>"saved";export const readDraft=async()=>globalThis.walkDraft;export const eraseDraft=async()=>{};export const combine=(a,b)=>b;');
 await fs.writeFile(path.join(temp,'media.mjs'),'export const inspectObjects=async()=>[];export const createFilmExport=()=>({record(){}});');
 await fs.writeFile(path.join(temp,'view.mjs'),'export const photoViewer=()=>{};export const drawCloud=globalThis.resultDoubles.draw;export const drawPlan=()=>{};export const moveView=()=>{};export const download=globalThis.resultDoubles.download;');
 const {openWalk}=await import(pathToFileURL(path.join(temp,'walk.mjs')).href);
 openWalk($,class{});await flush();
 $('#wkMovie').click();assert.equal($('#wkSelected').hidden,false,'returning from native picker has a visible next action');
 $('#wkUseVideo').click();assert.match($('#wkStatus').textContent,/受け取れていません/);
 $('#wkFile').files=[new Blob(['silent video'],{type:'video/mp4'})];$('#wkFile').onchange();
 assert.match($('#wkStatus').textContent,/受け取りました/);assert.match($('#wkSelectedInfo').textContent,/1本/);
 assert.equal(calls.length,0,'file handoff waits for an explicit in-page reading gesture');
 $('#wkSelectedBack').click();assert.equal($('#wkIntro').hidden,false);
 const jpeg=new Blob([Uint8Array.from([255,216,255,192,0,17,8,1,224,2,128,3,1,17,0,2,17,0,3,17,0,255,217])],{type:'image/jpeg'});
 const data={files:Array(39).fill(jpeg),aspect:4/3,seconds:16,breaks:[]};
 const file=await encodeCapture(data);
 await $('#wkCaptureFile').onchange({target:{files:[file],value:'test'}});await flush();
 assert.equal($('#wkResult').hidden,false);assert.equal($('#wkQuality').dataset.state,'poor');
 assert.match($('#wkQualityInfo').textContent,/24 \/ 39/);
 assert.equal($('#wk2D').disabled,true);assert.equal($('#wkGS').disabled,true);assert.equal($('#wkShell').hidden,true);
 assert.equal(draws,1,'failed result retains an inspectable point cloud');
 await $('#wkCaptureSave').click();assert.equal(downloads.length,1);assert.equal(downloads[0].name,'room-capture.house-scan');
 count=20;$('#wkRetry').click();await flush();
 assert.equal(calls.at(-1).detailed,true);assert.equal(draws,1,'worse retry keeps the prior point cloud');assert.match($('#wkStatus').textContent,/前の結果/);
 count=39;$('#wkRetry').click();await flush();
 assert.equal($('#wkQuality').dataset.state,'tracked');assert.equal($('#wkGS').disabled,false);assert.equal(draws,2);
 transportError=true;await $('#wkCaptureFile').onchange({target:{files:[file],value:'test'}});await flush();
 assert.equal($('#wkRecoverySave').hidden,false,'failed solve leaves a capture export action');
 await $('#wkRecoverySave').click();assert.equal(downloads.length,2);
 $('#walkDialog').onclose();
 globalThis.walkDraft=data;openWalk($,class{});await flush();
 const row=$('#wkDrafts').children[1],exportDraft=row.children.find(c=>c.textContent==='撮影データ保存');
 const before=calls.length;await exportDraft.click();assert.equal(downloads.length,3);
 assert.equal(calls.length,before,'old draft exports without rerunning the solver');
 $('#walkDialog').onclose();
 globalThis.walkDraft=null;transportError=false;count=39;openWalk($,class{});await flush();
 // Two file selections may finish in reverse order, especially with cloud files.
 let firstReady,secondReady;
 const firstText=new Promise(r=>firstReady=r),secondText=new Promise(r=>secondReady=r);
 const firstFile={size:file.size,text:()=>firstText},secondFile={size:file.size,text:()=>secondText};
 const initialCalls=calls.length;
 const firstLoad=$('#wkCaptureFile').onchange({target:{files:[firstFile],value:'first'}});
 const secondLoad=$('#wkCaptureFile').onchange({target:{files:[secondFile],value:'second'}});
 const raw=JSON.parse(await file.text());
 firstReady(JSON.stringify({...raw,height:'1.11'}));await flush();
 assert.equal(calls.length,initialCalls,'an older file must not start after a newer selection');
 secondReady(JSON.stringify({...raw,height:'2.22'}));await Promise.all([firstLoad,secondLoad]);await flush();
 assert.equal($('#wkHeight').value,'2.22','the latest selected file wins');
 $('#walkDialog').onclose();
 openWalk($,class{});await flush();
 const beforePhotoCalls=calls.length;
 $('#wkImages').onchange({target:{files:Array(3).fill({size:37,type:'image/gif'})}});await flush();
 assert.match($('#wkStatus').textContent,/対応形式.*JPEG/,'an unsupported format explains the format, not the size');
 assert.doesNotMatch($('#wkStatus').textContent,/40MB/);
 assert.equal($('#wkIntro').hidden,false);assert.equal(calls.length,beforePhotoCalls);
 $('#wkImages').onchange({target:{files:Array(3).fill({size:40000001,type:'image/jpeg'})}});await flush();
 assert.match($('#wkStatus').textContent,/40MB/,'an oversized supported photo explains its size limit');
 assert.equal(calls.length,beforePhotoCalls);$('#walkDialog').onclose();
 console.log('PASS: real result UI, 24/39 gate, preserved cloud, stronger retry, retained frames after failure and capture export');
}finally{await fs.rm(temp,{recursive:true,force:true});}
