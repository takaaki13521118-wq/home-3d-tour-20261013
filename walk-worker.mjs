import {decodeFrames} from './vendor/splat/src/io/frames.js';
import {runSfM} from './vendor/splat/src/sfm/sfm.js';
self.onmessage=async ({data:{files,dim}})=>{
  try{
    const frames=await decodeFrames(files,{featMaxDim:dim,trainMaxDim:dim,exif:false});
    if(frames.length!==files.length){postMessage({error:'動画の画像を展開できませんでした。別のブラウザか、短い動画をお試しください。'});return}
    const recon=await runSfM(frames,()=>{},(i,x,y)=>frames[i].sampleColor(x,y),{
      graph:'walk',workers:false,siftFeats:files.length>90?850:1250,
      onEvent:({stage,done,total})=>postMessage({stage,done,total})
    });
    postMessage({recon});
  }catch(e){
    console.warn('Walk reconstruction',e.message);
    postMessage({error:'カメラの移動を十分に追えませんでした。明るい場所で手前と奥を一緒に映し、同じ景色が重なるよう横にも移動してください。'});
  }
};
