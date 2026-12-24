// Tracking diagnostics, never a claim that an entire room has been reconstructed.
export function assessScan(recon,total){
 const ids=new Set((recon.cams||[]).map(c=>c.imgIdx).filter(i=>Number.isInteger(i)&&i>=0&&i<total));
 const missing=Array.from({length:total},(_,i)=>i).filter(i=>!ids.has(i));
 let run=0,longest=0;for(let i=0;i<total;i++){run=ids.has(i)?0:run+1;longest=Math.max(longest,run);}
 const points=(recon.points||[]).length,ratio=total?ids.size/total:0;
 const error=Number.isFinite(recon.medErr)?recon.medErr:null;
 const observed=(recon.points||[]).filter(p=>Number.isFinite(p.nObs));
 const strong=observed.length?observed.filter(p=>p.nObs>=3).length/observed.length:null;
 const reasons=[];
 if(ids.size<(recon.photos?3:6))reasons.push('位置を推定できた撮影画像が少なすぎます。');
 if(ratio<.85)reasons.push('撮影画像の'+Math.round((1-ratio)*100)+'%でカメラ位置を推定できませんでした。');
 if(longest>Math.max(3,total*.08))reasons.push('連続する'+longest+'枚の追跡が途切れています。');
 if(points<600)reasons.push('形状を支える点が少なすぎます。');
 if(strong!==null&&strong<.35)reasons.push('3枚以上の画像で照合できた点が少なく、奥行きが不安定です。');
 if(error===null||error>3)reasons.push('画像と推定位置のずれを十分に抑えられていません。');
 return {ready:!reasons.length,total,registered:ids.size,ratio,points,error,strong,missing,longest,reasons};
}
export function preferScan(next,previous){
 if(!previous)return true;
 if(previous.ready&&!next.ready)return false;
 if(next.registered<previous.registered||next.points<previous.points*.8)return false;
 if(next.error===null||next.error>3||previous.error!==null&&next.error>Math.max(.75,previous.error*1.5))return false;
 return next.ready&&!previous.ready||next.registered>previous.registered||next.points>previous.points*1.1||
  next.error!==null&&previous.error!==null&&next.error<previous.error*.85;
}
export function solveProfile(count,detailed=false,photos=false){
 return {siftFeats:detailed?(count<=60?3200:2200):(count>90?1200:2000),
  siftFirstOctave:detailed&&count<=60?-1:0,graph:photos?'dense':'walk'};
}
// Only usable frames enter the saved set. Choose the sharpest within a time slot.
export function frameCandidate(snap,last){
 if(!snap.usable)return 0;
 let diff=Infinity;
 if(last){diff=0;for(let i=0;i<last.length;i++)diff+=Math.abs(last[i]-snap.gray[i]);diff/=last.length;}
 if(diff<2)return 0;
 return Math.max(.01,snap.sharpness||1)*(.5+snap.detail.filter(Boolean).length/24);
}
