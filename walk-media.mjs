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
          best.set(label,{label,score,preview,index});
        }
      }finally{bitmap.close()}
    }
    return [...best.values()].sort((a,b)=>b.score-a.score);
  }finally{worker.terminate()}
}

export function recordView(canvas,signal,finish){
  if(!canvas.captureStream||!window.MediaRecorder)throw Error('このブラウザでは録画できません。');
  const mimeType=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  if(!mimeType)throw Error('対応する動画形式がありません。');
  const stream=canvas.captureStream(24),parts=[];
  const release=()=>stream.getTracks().forEach(t=>t.stop());
  try{
    const rec=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4500000});
    let failed=false;
    rec.ondataavailable=e=>{if(e.data?.size)parts.push(e.data)};
    rec.onerror=()=>{failed=true};
    rec.onstop=()=>{
      release();
      if(!signal.aborted)finish(!failed&&parts.length?new Blob(parts,{type:rec.mimeType||mimeType}):null);
    };
    rec.start();
    return ()=>{if(rec.state!=='inactive')rec.stop()};
  }catch(e){release();throw e}
}
