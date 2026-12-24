// Shared local video decoder. Ready metadata is not yet a drawable video frame.
function failure(video){
 const code=video.error?.code;
 return Error(code===3?'動画の映像を読み取れません。このブラウザーで再生できるMP4動画を選んでください。':
  code===4?'この動画形式をブラウザーで開けません。写真アプリに保存した動画を選ぶか、H.264のMP4でお試しください。':
  '動画を読み込めませんでした。「動画を選ぶ」から保存済みの動画でお試しください。');
}
function waitState(video,signal,test,action,timeout=30000){
 return new Promise((resolve,reject)=>{
  const events=['loadedmetadata','durationchange','loadeddata','canplay','seeked','timeupdate'];let timer,poll,done=false;
  const finish=reason=>{if(done)return;done=true;clearTimeout(timer);clearInterval(poll);for(const e of events)video.removeEventListener(e,check);video.removeEventListener('error',error);signal?.removeEventListener('abort',abort);reason?reject(reason):resolve();};
  const error=()=>finish(failure(video)),abort=()=>finish(Error('動画の読み込みを中止しました。'));
  function check(){if(video.error){error();return}if(test())finish();}
  for(const e of events)video.addEventListener(e,check);video.addEventListener('error',error);signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted){abort();return;}
  timer=setTimeout(()=>finish(Error('動画の読み込みが進みません。アプリ内の動画の再生ボタンを押すか、写真アプリに保存して「動画を選ぶ」から選び直してください。')),timeout);
  poll=setInterval(check,80);
  try{action?.();check();}catch(e){finish(e);}
 });
}
export async function openVideoFile(video,file,signal,{onPlaybackBlocked=()=>{},timeout=30000}={}){
 if(signal?.aborted)throw Error('動画の読み込みを中止しました。');
 if(!file?.size)throw Error('動画を受け取れませんでした。写真アプリに動画を保存してから「動画を選ぶ」で選び直してください。');
 let source=file;
 if(!file.type&&file.slice){const type=/\.mov$/i.test(file.name||'')?'video/quicktime':/\.mp4$/i.test(file.name||'')?'video/mp4':'';if(type)source=file.slice(0,file.size,type);}
 const url=URL.createObjectURL(source);let closed=false;
 const close=()=>{if(closed)return;closed=true;if(video.src===url){video.pause();video.removeAttribute('src');video.load();}URL.revokeObjectURL(url);};
 video.muted=video.defaultMuted=true;video.playsInline=true;video.preload='auto';video.controls=true;
 video.setAttribute('muted','');video.setAttribute('playsinline','');
 try{
  await waitState(video,signal,()=>video.readyState>=1&&video.videoWidth>0&&video.videoHeight>0&&Number.isFinite(video.duration)&&video.duration>0,()=>{
   video.srcObject=null;video.src=url;video.load();
   try{video.play()?.catch(e=>{if(!closed&&e.name==='NotAllowedError')onPlaybackBlocked();});}catch(e){if(e.name==='NotAllowedError')onPlaybackBlocked();}
  },timeout);
  await waitState(video,signal,()=>video.readyState>=2,null,timeout);
  video.pause();
  return {duration:video.duration,width:video.videoWidth,height:video.videoHeight,close};
 }catch(e){close();throw e;}
}
export async function seekVideoFrame(video,time,signal,{timeout=30000}={}){
 if(!Number.isFinite(time)||!Number.isFinite(video.duration))throw Error('動画の時間を読み取れません。');
 const target=Math.max(0,Math.min(time,Math.max(0,video.duration-.02)));
 let sought=Math.abs(video.currentTime-target)<.001&&!video.seeking;
 const onSeeked=()=>{sought=true;};video.addEventListener('seeked',onSeeked);
 try{
  await waitState(video,signal,()=>sought&&!video.seeking&&video.readyState>=2&&Math.abs(video.currentTime-target)<.05,()=>{
   if(!sought)video.currentTime=target;
  },timeout);
 }finally{video.removeEventListener('seeked',onSeeked);}
}
