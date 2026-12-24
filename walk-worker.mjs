import {panorama,checkSelection} from './walk-photos.mjs?v=iris1';
import {decodeFrames} from './vendor/splat/src/io/frames.js';
import {runSfM} from './vendor/splat/src/sfm/sfm.js?v=turn1';
import {clipLinks,prunePoseSpikes} from './walk-core.mjs?v=tracking1';
import {solveProfile} from './walk-quality.mjs?v=tracking1';
self.onmessage=async ({data:{files,dim,breaks=[],photos=false,previous=[],detailed=false}})=>{
  try{
    const frames=await decodeFrames(files,{featMaxDim:dim,trainMaxDim:dim,exif:false});
    if(frames.length!==files.length){postMessage({error:photos?'写真を展開できませんでした。JPEGで試してください。':'動画の画像を展開できませんでした。別のブラウザか、短い動画をお試しください。'});return}
    let trial=0,passes=0;
    const recon=await runSfM(frames,()=>{},(i,x,y)=>frames[i].sampleColor(x,y),{
      ...solveProfile(files.length,detailed,photos),graph:photos||breaks.length?'dense':'walk',keepObservations:true,pairRelaxGap:!photos,workers:false,
      onEvent:({stage,done,total,detail})=>{
        if(stage==='focal'){trial=done%total+1;passes=total}
        if(stage==='pass'&&detail?.final)trial=0;
        if(stage==='ba'){done=0;total=0}
        postMessage({stage,done,total,trial,passes});
      }
    });
    if(photos){
      try{checkSelection(recon.cams,previous)}catch(e){postMessage({error:e.message});return}
      recon.photos=true;
      postMessage({stage:'写真の向きを合わせてパノラマを作成中…'});
    }else prunePoseSpikes(recon,breaks);
    if(breaks.length){
      const {edges,missing}=clipLinks(recon,breaks);
      if(missing.length){
        postMessage({error:'動画を安全につなげませんでした。出入口の前後で同じ家具やドア枠が数秒ずつ映るように撮影し直してください。別々に1本ずつ解析することもできます。'});
        return;
      }
      recon.edges=edges;
    }
    for(const p of recon.points)delete p.views;
    recon.breaks=breaks;
    if(photos){
      const pano=panorama(recon,frames);
      postMessage({recon,pano},[pano.pixels.buffer,pano.observed.buffer]);
    }else postMessage({recon});
  }catch(e){
    console.warn('Walk reconstruction',e.message);
    postMessage({error:photos?'写真をつなげませんでした。同じ部屋を少しずつ違う位置から、前の写真と半分以上重ねて撮影してください。':'カメラの移動を十分に追えませんでした。明るい場所で手前と奥を一緒に映し、同じ景色が重なるよう横にも移動してください。'});
  }
};
