import {decodeFrames} from './vendor/splat/src/io/frames.js';
import {runSfM} from './vendor/splat/src/sfm/sfm.js';
self.onmessage=async ({data:{files,dim}})=>{
  try{
    const frames=await decodeFrames(files,{featMaxDim:dim,trainMaxDim:dim,exif:false});
    if(frames.length!==files.length){postMessage({error:'動画の画像を展開できませんでした。別のブラウザか、短い動画をお試しください。'});return}
    let trial=0,passes=0;
    const recon=await runSfM(frames,()=>{},(i,x,y)=>frames[i].sampleColor(x,y),{
      graph:'walk',workers:false,siftFeats:files.length>90?850:1250,
      onEvent:({stage,done,total,detail})=>{
        if(stage==='focal'){trial=done%total+1;passes=total}
        if(stage==='pass'&&detail?.final)trial=0;
        if(stage==='ba'){done=0;total=0}
        postMessage({stage,done,total,trial,passes});
      }
    });
    postMessage({recon});
  }catch(e){
    console.warn('Walk reconstruction',e.message);
    postMessage({error:'カメラの移動を十分に追えませんでした。明るい場所で手前と奥を一緒に映し、同じ景色が重なるよう横にも移動してください。'});
  }
};
