// Native picker handoff is simulated. No camera permission or personal video is used.
import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),temp=await fs.mkdtemp(path.join(os.tmpdir(),'house-video-choice-'));
class Element extends EventTarget{
 constructor(){super();this.value='';this.files=[];this.hidden=false;this.style={};this.loads=0;this.readyState=0;this.src='';}
 before(){}after(){}setAttribute(){}removeAttribute(k){if(k==='src')this.src=''}
 click(){return this.onclick?.()}showModal(){}close(){}replaceChildren(){}pause(){}load(){this.loads++}play(){return Promise.resolve()}
}
const nodes=new Map(),$=s=>{if(!nodes.has(s))nodes.set(s,new Element());return nodes.get(s)};
const flush=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
try{
 for(const name of ['scan-core.mjs','scan-demo.mjs','video-input.mjs'])await fs.copyFile(path.join(root,name),path.join(temp,name));
 let code=await fs.readFile(path.join(root,'scan.mjs'),'utf8');
 code=code.replace("from 'three'",'from '+JSON.stringify(pathToFileURL(path.join(root,'vendor/three.module.js')).href));
 await fs.writeFile(path.join(temp,'scan.mjs'),code);
 const {setupScan}=await import(pathToFileURL(path.join(temp,'scan.mjs')).href);setupScan($,class{});
 $('#scanCapture').click();assert.equal($('#scanSelected').hidden,false);
 $('#scanUseVideo').click();assert.match($('#scanStatus').textContent,/受け取れていません/);
 const file=new Blob(['private test transport'],{type:'video/mp4'}),input=$('#scanCameraFile');
 input.files=[file];input.value='native.mov';input.onchange();
 assert.match($('#scanSelectedInfo').textContent,/1本/);assert.equal($('#scanImportVideo').loads,0,'native change alone does not start decoding');
 $('#scanUseVideo').click();assert.equal($('#scanBusy').hidden,false);assert.ok($('#scanImportVideo').loads>0);
 assert.equal(input.value,'native.mov','file input is retained while native decoder is opening');
 $('#scanStop').click();await flush();assert.equal(input.value,'');
 $('#scanCapture').click();input.files=[file];input.value='second.mov';
 // Simulate a browser that populates FileList without delivering change.
 $('#scanUseVideo').click();assert.equal($('#scanBusy').hidden,false,'in-page gesture rechecks FileList');
 $('#scanStop').click();await flush();
 console.log('PASS: native selection confirmation, empty handoff, explicit gesture, retained video input and missing change-event fallback');
}finally{await fs.rm(temp,{recursive:true,force:true});}
