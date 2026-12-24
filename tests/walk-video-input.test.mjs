import assert from 'node:assert/strict';
import {openVideoFile,seekVideoFrame} from '../video-input.mjs';
class Video extends EventTarget{
 constructor(mode='normal'){super();this.mode=mode;this.readyState=0;this.videoWidth=0;this.videoHeight=0;this.duration=NaN;this.current=0;this.seeking=false;this.src='';this.listeners=new Map();this.loads=0;}
 addEventListener(k,f,...rest){const set=this.listeners.get(k)||new Set();set.add(f);this.listeners.set(k,set);super.addEventListener(k,f,...rest)}
 removeEventListener(k,f,...rest){this.listeners.get(k)?.delete(f);super.removeEventListener(k,f,...rest)}
 setAttribute(){}removeAttribute(k){if(k==='src')this.src=''}pause(){}
 get currentTime(){return this.current}set currentTime(t){
  this.current=t;this.readyState=1;this.seeking=true;
  queueMicrotask(()=>{this.seeking=false;this.dispatchEvent(new Event('seeked'));setTimeout(()=>{this.readyState=2;this.dispatchEvent(new Event('loadeddata'))},1)});
 }
 load(){this.loads++;this.error=null;if(!this.src||this.mode==='timeout')return;
  queueMicrotask(()=>{
   if(this.mode==='unsupported'){this.error={code:4};this.dispatchEvent(new Event('error'));return}
   this.videoWidth=640;this.videoHeight=480;this.duration=this.mode==='infinite'?Infinity:4;this.readyState=1;this.dispatchEvent(new Event('loadedmetadata'));
   setTimeout(()=>{this.readyState=2;this.dispatchEvent(new Event('loadeddata'));if(this.mode==='infinite'){this.duration=4;this.dispatchEvent(new Event('durationchange'))}},2);
  });
 }
 play(){return this.mode==='blocked'?Promise.reject(new DOMException('gesture needed','NotAllowedError')):Promise.resolve()}
 count(){return [...this.listeners.values()].reduce((s,v)=>s+v.size,0)}
}
const oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL,revoked=[];let serial=0,lastSource;
URL.createObjectURL=source=>{lastSource=source;return 'blob:video-'+(++serial)};URL.revokeObjectURL=url=>revoked.push(url);
const file=new Blob(['synthetic file transport'],{type:'video/mp4'});
try{
 const v=new Video(),promise=openVideoFile(v,file,new AbortController().signal);
 await Promise.resolve();assert.equal(v.readyState,1,'metadata alone is not drawable');
 const loaded=await promise;assert.equal(v.readyState,2);assert.equal(loaded.duration,4);assert.equal(v.count(),0);
 await seekVideoFrame(v,0,new AbortController().signal,{timeout:100});assert.equal(v.count(),0,'same-time seek needs no seeked event');
 await seekVideoFrame(v,1,new AbortController().signal,{timeout:100});assert.equal(v.readyState,2,'seeked before frame data is not enough');assert.equal(v.count(),0);
 loaded.close();loaded.close();assert.equal(revoked.length,1);
 const inf=new Video('infinite');const r=await openVideoFile(inf,file,new AbortController().signal);assert.equal(r.duration,4);r.close();
 let blocked=false;const b=new Video('blocked');const rb=await openVideoFile(b,file,new AbortController().signal,{onPlaybackBlocked:()=>blocked=true});assert.equal(blocked,true);rb.close();
 const bad=new Video('unsupported');await assert.rejects(openVideoFile(bad,file,new AbortController().signal),/形式/);assert.equal(bad.count(),0);
 const hang=new Video('timeout');await assert.rejects(openVideoFile(hang,file,new AbortController().signal,{timeout:15}),/読み込みが進みません/);assert.equal(hang.count(),0);
 const c=new AbortController(),cancelled=new Video('timeout'),p=openVideoFile(cancelled,file,c.signal);c.abort();await assert.rejects(p,/中止/);assert.equal(cancelled.count(),0);
 const already=new AbortController();already.abort();const before=serial;await assert.rejects(openVideoFile(new Video(),file,already.signal));assert.equal(serial,before);
 const empty=new Video();await assert.rejects(openVideoFile(empty,new Blob(),new AbortController().signal),/受け取れません/);assert.equal(empty.loads,0);
 const mov=new Blob(['movie']);Object.defineProperty(mov,'name',{value:'IMG_1234.MOV'});
 const rm=await openVideoFile(new Video(),mov,new AbortController().signal);assert.equal(lastSource.type,'video/quicktime');rm.close();
 const reused=new Video();const first=await openVideoFile(reused,file,new AbortController().signal);reused.src='blob:new-owner';first.close();assert.equal(reused.src,'blob:new-owner');
 console.log('PASS: drawable frame readiness, no-op and late seek, blocked autoplay, MOV type, cancellation, timeout, cleanup and source ownership');
}finally{URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke;}
