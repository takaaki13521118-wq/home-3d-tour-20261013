// Real live-capture controller with synthetic camera/clock/storage. No real camera access.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),temp=await fs.mkdtemp(path.join(os.tmpdir(),'house-walk-interrupt-'));
let clock=0,shot=0,stops=0,saved=[],quota=false,saveGate=null,saveCalls=0;
const realTimer=setTimeout;
globalThis.setTimeout=(fn,ms,...args)=>realTimer(()=>{clock+=ms;fn(...args)},0);
globalThis.performance={now:()=>clock};
class Element extends EventTarget{
 constructor(){super();this.hidden=false;this.disabled=false;this.children=[];this.dataset={};this.style={};this.value='';this.open=false;this.textContent='';this.videoWidth=1280;this.videoHeight=720;}
 replaceChildren(...c){this.children=c;}append(...c){this.children.push(...c)}setAttribute(){}removeAttribute(){}pause(){}load(){}scrollIntoView(){}
 querySelector(){return new Element()}showModal(){this.open=true}click(){return this.onclick?.()}get parentElement(){return this.parent??=new Element()}
 getContext(){return {drawImage(){},getImageData(){shot++;const p=new Uint8Array(96*72*4);for(let i=0;i<p.length;i+=4){const v=((Math.imul(i>>2,1103515245)>>>16)%190)+shot%10*5;p[i]=p[i+1]=p[i+2]=v;p[i+3]=255;}return {data:p}}}}
 toBlob(ok){ok(new Blob([Uint8Array.from([255,216,255,192,0,17,8,2,28,3,192,3,1,17,0,2,17,0,3,17,0,255,217])],{type:'image/jpeg'}))}
 play(){return Promise.resolve()}
}
const nodes=new Map(),$=s=>{if(!nodes.has(s))nodes.set(s,new Element());return nodes.get(s)};
const doc=new EventTarget();doc.hidden=false;doc.createElement=()=>new Element();globalThis.document=doc;
globalThis.window=new EventTarget();globalThis.innerHeight=744;globalThis.cancelAnimationFrame=()=>{};
Object.defineProperty(globalThis,'navigator',{value:{mediaDevices:{getUserMedia:async()=>{const t={enabled:true,readyState:'live',stop(){stops++}};return {getTracks:()=>[t],getVideoTracks:()=>[t]}}}},configurable:true});
globalThis.captureTestSave=async d=>{saveCalls++;const copy=structuredClone(d);if(saveGate)await saveGate;if(quota)throw new DOMException('quota','QuotaExceededError');saved.push(copy);return 'checkpoint'};
const settle=async check=>{for(let i=0;i<200&&!check();i++)await new Promise(r=>realTimer(r,1));assert.ok(check(),'capture event should settle: '+$('#wkStatus').textContent+' / '+$('#wkHint').textContent)};
try{
 let code=await fs.readFile(path.join(root,'walk.mjs'),'utf8');
 for(const [name,stub] of Object.entries({
  'walk-photos':'export const photoLimit=30;export const photoBatch=()=>{};',
  'walk-archive':'export const drafts=async()=>[];export const saveDraft=globalThis.captureTestSave;export const readDraft=async()=>{};export const eraseDraft=async()=>{};export const combine=(a,b)=>b;',
  'walk-media':'export const inspectObjects=async()=>[];export const createFilmExport=()=>({record(){}});',
  'walk-view':'export const photoViewer=()=>{};export const drawCloud=()=>{};export const drawPlan=()=>{};export const moveView=()=>{};export const download=()=>{};'
 })){
  await fs.writeFile(path.join(temp,name+'.mjs'),stub);
  code=code.replace(new RegExp("from '\\./"+name+"\\.mjs[^']*'"),"from './"+name+".mjs'");
 }
 for(const name of ['walk-core','walk-quality','walk-package','video-input','walk-surfaces'])code=code.replace(new RegExp("from '\\./"+name+"\\.mjs[^']*'"),'from '+JSON.stringify(pathToFileURL(path.join(root,name+'.mjs')).href));
 await fs.writeFile(path.join(temp,'walk.mjs'),code);
 const {openWalk}=await import(pathToFileURL(path.join(temp,'walk.mjs')).href);
 openWalk($,class{});$('#wkStart').click();
 await settle(()=>/・ (?:[6-9]|\d{2})枚/.test($('#wkStatus').textContent));
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
 await new Promise(r=>realTimer(r,20));
 assert.equal(saved.length,1,'hiding a capture must checkpoint the accepted frames');
 assert.ok(saved[0].files.length>=6);assert.ok(stops>0,'camera tracks stop immediately');
 assert.match($('#wkStatus').textContent,/下書き/);
 $('#walkDialog').open=false;$('#walkDialog').onclose();
 quota=true;doc.hidden=false;openWalk($,class{});$('#wkStart').click();
 await settle(()=>/・ (?:[6-9]|\d{2})枚/.test($('#wkStatus').textContent));
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
 await new Promise(r=>realTimer(r,20));
 assert.equal($('#wkRecoverySave').hidden,false,'quota failure leaves a file export action');
 assert.match($('#wkStatus').textContent,/保存できません/);
 $('#walkDialog').open=false;$('#walkDialog').onclose();
 quota=false;doc.hidden=false;openWalk($,class{});$('#wkStart').click();
 await settle(()=>/・ (?:[6-9]|\d{2})枚/.test($('#wkStatus').textContent));
 const beforeClose=saved.length;$('#walkDialog').open=false;$('#walkDialog').onclose();
 await new Promise(r=>realTimer(r,20));
 assert.equal(saved.length,beforeClose+1,'closing the capture dialog also checkpoints');
 doc.hidden=false;openWalk($,class{});$('#wkStart').click();
 await settle(()=>/・ (?:[6-9]|\d{2})枚/.test($('#wkStatus').textContent));
 const beforeRotate=saved.length;$('#wkVideo').videoWidth=720;$('#wkVideo').videoHeight=1280;
 await settle(()=>saved.length>beforeRotate);
 assert.equal(saved.at(-1).aspect,1280/720,'orientation failure retains the original frame aspect');
 assert.match($('#wkStatus').textContent,/下書き/);assert.equal($('#wkRecoverySave').hidden,false);
 $('#walkDialog').open=false;$('#walkDialog').onclose();
 $('#wkVideo').videoWidth=1280;$('#wkVideo').videoHeight=720;
 let saveReady;saveGate=new Promise(r=>saveReady=r);doc.hidden=false;openWalk($,class{});$('#wkStart').click();
 await settle(()=>/・ (?:[6-9]|\d{2})枚/.test($('#wkStatus').textContent));
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
 $('#wkMovie').click();const selectedStatus=$('#wkStatus').textContent;
 saveReady();await new Promise(r=>realTimer(r,20));
 assert.equal($('#wkStatus').textContent,selectedStatus,'a late checkpoint cannot replace the new video-selection status');
 $('#walkDialog').open=false;$('#walkDialog').onclose();saveGate=null;
 // Backgrounding while a manual checkpoint is pending must retain the same frames.
 let pendingReady;saveGate=new Promise(r=>pendingReady=r);quota=true;doc.hidden=false;
 openWalk($,class{});$('#wkStart').click();
 await settle(()=>/・ (?:[6-9]|\d{2})枚/.test($('#wkStatus').textContent));
 const manualSave=$('#wkPause').click();await new Promise(r=>realTimer(r,1));
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
 pendingReady();await manualSave;await new Promise(r=>realTimer(r,20));
 assert.equal($('#wkRecoverySave').hidden,false,'background during a failed manual save must still offer captured frames');
 assert.match($('#wkStatus').textContent,/保存できません/);
 $('#walkDialog').open=false;$('#walkDialog').onclose();saveGate=null;quota=false;
 let successfulReady;saveGate=new Promise(r=>successfulReady=r);doc.hidden=false;
 openWalk($,class{});$('#wkStart').click();
 await settle(()=>/・ (?:[6-9]|\d{2})枚/.test($('#wkStatus').textContent));
 const callCount=saveCalls,savedCount=saved.length,successfulSave=$('#wkPause').click();
 await new Promise(r=>realTimer(r,1));doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
 successfulReady();await successfulSave;await new Promise(r=>realTimer(r,20));
 assert.equal(saveCalls,callCount+1,'manual and background checkpoints share the same save');
 assert.equal(saved.length,savedCount+1,'a successful pending checkpoint is not duplicated');
 assert.equal($('#wkRecoverySave').hidden,true);assert.match($('#wkStatus').textContent,/下書きに保存しました/);
 $('#walkDialog').open=false;$('#walkDialog').onclose();saveGate=null;
 console.log('PASS: background capture checkpoint, stopped camera, Japanese status and recovery export after quota failure');
}finally{globalThis.setTimeout=realTimer;await fs.rm(temp,{recursive:true,force:true})}
