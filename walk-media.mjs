const names=new Map(Object.entries({
  'chair':'椅子','couch':'ソファ','bed':'ベッド','dining table':'食卓','tv':'テレビ',
  'refrigerator':'冷蔵庫','microwave':'電子レンジ','oven':'オーブン','toaster':'トースター',
  'sink':'流し台','laptop':'ノートPC','toilet':'トイレ','clock':'時計','potted plant':'鉢植え'
}));
export function candidates(items){
  return items.filter(o=>names.has(o.class)&&o.score>=.5&&o.score<=1&&o.bbox?.length===4&&o.bbox.every(Number.isFinite))
    .map(o=>({...o,label:names.get(o.class)}));
}
export async function inspectObjects(files,poses,signal,progress){
  const worker=new Worker(new URL('./walk-detect.js?v=plus1',import.meta.url));
  const best=new Map(),count=Math.min(12,poses.length);
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d',{willReadFrequently:true});
  const infer=(pixels,w,h)=>new Promise((resolve,reject)=>{
    const end=(result,error)=>{
      clearTimeout(timer);signal.removeEventListener('abort',abort);
      if(error)reject(Error(error));else resolve(result);
    };
    const abort=()=>end(null,'中止しました。');
    const timer=setTimeout(()=>end(null,'時間がかかっています。通信を確認し、もう一度お試しください。'),90000);
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>end(null,'端末内の判定を開始できません。');
    worker.onmessage=({data})=>end(data.items,data.error==='load'?'判定モデルを読み込めません。通信を確認して再試行してください。':data.error?'この端末で画像を判定できません。':null);
    worker.postMessage({pixels,w,h},[pixels.buffer]);
  });
  try{
    for(let i=0;i<count;i++){
      const index=Math.round(i*(poses.length-1)/Math.max(1,count-1));
      const bitmap=await createImageBitmap(files[poses[index].i]);
      try{
        signal.throwIfAborted();progress(i+1,count);
        const scale=Math.min(1,480/Math.max(bitmap.width,bitmap.height));
        const w=canvas.width=Math.round(bitmap.width*scale),h=canvas.height=Math.round(bitmap.height*scale);
        g.drawImage(bitmap,0,0,w,h);
        const rgba=g.getImageData(0,0,w,h).data,rgb=new Uint8Array(w*h*3);
        for(let j=0,k=0;j<rgba.length;j+=4){rgb[k++]=rgba[j];rgb[k++]=rgba[j+1];rgb[k++]=rgba[j+2]}
        const items=await infer(rgb,w,h);
        for(const {label,score,bbox} of candidates(items)){
          if(best.get(label)?.score>=score)continue;
          const preview=document.createElement('canvas');preview.width=w;preview.height=h;
          const ctx=preview.getContext('2d');ctx.drawImage(canvas,0,0);
          ctx.lineWidth=5;ctx.strokeStyle='#122e28';ctx.strokeRect(...bbox);
          ctx.lineWidth=3;ctx.strokeStyle='#82ffca';ctx.strokeRect(...bbox);
          best.set(label,{label,score,preview,index:poses[index].i});
        }
      }finally{bitmap.close()}
    }
    return [...best.values()].sort((a,b)=>b.score-a.score);
  }finally{worker.terminate()}
}

export function recordView(canvas,signal,finish){
  if(signal.aborted)throw Error('録画を中止しました。');
  const Recorder=window.MediaRecorder;
  if(!canvas.captureStream||!Recorder)throw Error('このブラウザでは録画できません。');
  const mimeType=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp8','video/webm'].find(t=>Recorder.isTypeSupported(t));
  if(!mimeType)throw Error('対応する動画形式がありません。');
  const stream=canvas.captureStream(24),parts=[];
  let rec,done=false,stopping=false,timer;
  const complete=(blob,notify=true)=>{
    if(done)return;done=true;clearTimeout(timer);
    signal.removeEventListener('abort',abort);
    if(rec)rec.ondataavailable=rec.onerror=rec.onstop=null;
    try{if(rec&&rec.state!=='inactive')rec.stop();}catch{}
    stream.getTracks().forEach(t=>t.stop());
    if(notify&&!signal.aborted)finish(blob);
  };
  const abort=()=>complete(null,false);
  try{
    rec=new Recorder(stream,{mimeType,videoBitsPerSecond:4500000});
    rec.ondataavailable=e=>{if(e.data?.size)parts.push(e.data)};
    rec.onerror=()=>complete(null);
    rec.onstop=()=>complete(parts.length?new Blob(parts,{type:rec.mimeType||mimeType}):null);
    signal.addEventListener('abort',abort,{once:true});
    rec.start();
    return ()=>{
      if(done||stopping)return;stopping=true;
      // Some encoders fail without delivering their final stop event.
      timer=setTimeout(()=>complete(null),5000);
      try{if(rec.state!=='inactive')rec.stop();}catch{complete(null)}
    };
  }catch(e){complete(null,false);throw e}
}

// Keep the last usable export until a new recording has completed successfully.
export function createFilmExport({signal,button,info,preview,link}){
  let filmURL=null,recording=false;
  function clear(){
    preview.pause();preview.removeAttribute('src');preview.load();link.removeAttribute('href');
    link.hidden=preview.hidden=true;
    if(filmURL)URL.revokeObjectURL(filmURL);filmURL=null;
    button.disabled=false;recording=false;
  }
  signal.addEventListener('abort',clear,{once:true});
  function failure(message){
    recording=false;button.disabled=false;
    info.textContent=message+(filmURL?' 前の動画はそのまま保存できます。':'');
  }
  return {record(canvas){
    if(recording||signal.aborted)return null;
    recording=true;button.disabled=true;
    try{
      const stop=recordView(canvas,signal,blob=>{
        recording=false;button.disabled=false;
        if(!blob){failure('動画を書き出せませんでした。もう一度お試しください。');return}
        let nextURL;
        try{nextURL=URL.createObjectURL(blob);}catch{failure('動画を表示できませんでした。もう一度お試しください。');return}
        const previous=filmURL,ext=blob.type.startsWith('video/mp4')?'mp4':'webm';
        preview.pause();preview.src=link.href=filmURL=nextURL;
        preview.hidden=link.hidden=false;link.download='house-tour.'+ext;
        link.textContent='動画を保存（'+ext.toUpperCase()+'）';
        if(previous)URL.revokeObjectURL(previous);
        info.textContent='録画した区間を再生して確認できます。';
      });
      info.textContent='内覧動画を録画中。再生を止めると、そこまでの映像を保存できます。';
      return stop;
    }catch{failure('録画を開始できませんでした。対応ブラウザで再試行してください。');return null}
  }};
}
