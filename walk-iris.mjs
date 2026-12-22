import {generateIris} from './walk-iris-service.mjs?v=iris2';

// Equirectangular image rows cover progressively less solid angle towards each pole.
export function missingFraction({observed,width,height}){
  let missing=0,total=0;
  for(let y=0;y<height;y++){
    const weight=Math.sin(Math.PI*(y+.5)/height);
    let count=0;
    for(let i=y*width;i<(y+1)*width;i++)if(!observed[i])count++;
    missing+=count*weight;total+=width*weight;
  }
  return missing/total;
}

// Dilation only outside the measured mask. The longitude wraps, latitude never does.
export function boundary({width,height,observed},radius=7){
  const distance=new Uint8Array(observed.length).fill(255);
  let edge=[];
  for(let i=0;i<observed.length;i++)if(observed[i])distance[i]=0;
  for(let i=0;i<observed.length;i++)if(!observed[i]){
    const x=i%width;
    if(observed[x?i-1:i+width-1]||observed[x+1===width?i-width+1:i+1]||observed[i-width]||observed[i+width]){
      edge.push(i);distance[i]=1;
    }
  }
  for(let n=2;n<=radius&&edge.length;n++){
    const next=[];
    for(const i of edge){
      const x=i%width;
      for(const j of [x?i-1:i+width-1,x+1===width?i-width+1:i+1,i-width,i+width]){
        if(distance[j]===255){distance[j]=n;next.push(j)}
      }
    }
    edge=next;
  }
  return distance;
}
export function composite(pano,generated,{yaw=0,mark=false,edges}={}){
  const {width,height,pixels,observed}=pano;
  if(!Number.isFinite(yaw)||observed.length!==width*height||generated.length!==pixels.length||pixels.length!==4*width*height)
    throw Error('画像サイズを確認してください。');
  const out=pixels.slice(),shift=((Math.round(yaw*width/360)%width)+width)%width;
  for(let i=0;i<observed.length;i++){
    if(observed[i])continue;
    const src=(i+shift-((i%width)+shift>=width?width:0))*4,dst=i*4;
    const rim=mark&&edges?.[i]<=6;
    const mix=mark?(rim?.94:.4):0;
    out[dst]=generated[src]*(1-mix)+246*mix;
    out[dst+1]=generated[src+1]*(1-mix)+154*mix;
    out[dst+2]=generated[src+2]*(1-mix)+45*mix;
    out[dst+3]=255;
  }
  return out;
}

// Estimate a small heading correction using only the central overlapping region.
// Avoid large rotations on repeated furniture and flat, textureless walls.
export function alignYaw({width,height,pixels,observed},generated){
  const step=Math.max(1,Math.floor(width/160)),samples=[];
  const luma=(arr,i)=>arr[4*i]*.3+arr[4*i+1]*.59+arr[4*i+2]*.11;
  for(let y=Math.floor(height*.31);y<height*.69;y+=step)
    for(let x=Math.floor(width*.4);x<width*.6;x+=step){
      const i=y*width+x;
      if(observed[i])samples.push([i,luma(pixels,i)]);
    }
  if(samples.length<80)return 0;
  function similarity(angle){
    const shift=Math.round(angle*width/360);
    let a=0,b=0,x=0,y=0,z=0;
    for(const [i,v] of samples){
      const w=luma(generated,i+shift);
      a+=v;b+=w;x+=v*v;y+=w*w;z+=v*w;
    }
    const n=samples.length,v1=x-a*a/n,v2=y-b*b/n;
    return Math.min(v1,v2)<n*36?0:(z-a*b/n)/Math.sqrt(v1*v2);
  }
  let best=0,score=similarity(0)+.04;
  for(let i=-18;i<=18;i++){
    const test=similarity(i);
    if(test>.42&&test>score){score=test;best=i}
  }
  return best;
}

async function decode(blob,{width,height},signal){
  if(!/^image\/(png|jpeg|webp)$/.test(blob.type)||blob.size>40e6)throw Error('40MB以内のPNG、JPEG、WebPを選んでください。');
  const img=await createImageBitmap(blob);
  try{
    signal.throwIfAborted();
    if(img.width!==img.height*2||img.width<512)throw Error('横と縦が2対1の全景画像を選んでください。');
    const c=document.createElement('canvas');c.width=width;c.height=height;
    const g=c.getContext('2d');g.fillStyle='#14282b';g.fillRect(0,0,width,height);
    g.drawImage(img,0,0,width,height);
    const result=g.getImageData(0,0,width,height).data;c.width=c.height=1;
    return result;
  }finally{img.close()}
}

export function irisPanel(el,pano,files,urls,signal,paint,download){
  const {width,height,pixels,anchor,directions}=pano;
  const panel=el('Iris'),form=el('IrisOptions'),pick=el('IrisChoices'),agree=el('IrisAgree');
  const start=el('IrisStart'),cancel=el('IrisCancel'),info=el('IrisInfo'),upload=el('IrisFile');
  const badge=el('IrisBadge'),compare=el('IrisCompare'),yaw=el('IrisYaw');
  const save=el('IrisSave'),local=el('IrisLocal'),progress=s=>info.textContent=s;
  const modes=['Captured','Completed','Marked'];
  const missing=missingFraction(pano);
  panel.hidden=missing===0;
  const percentage=(missing*100).toFixed(1);
  el('IrisGap').textContent='未撮影の方向 約'+percentage+'%（全方位に占める割合）';
  const refs=[directions[anchor],...directions.filter((_,i)=>i!==anchor)];
  const chosen=new Set([refs[0].index]);
  let job=null,generated=null,edges=null,mode='Captured',scheduled=0;
  const buttons=[];
  function sync(){
    for(const b of buttons){
      const on=chosen.has(+b.dataset.id);
      b.setAttribute('aria-pressed',String(on));
      b.disabled=!!job||(!on&&chosen.size>=4)||b===buttons[0];
    }
    start.textContent='写真'+chosen.size+'枚を送ってAI補完';
    start.disabled=!!job||!agree.checked;
    cancel.hidden=!job;
    agree.disabled=local.disabled=!!job;
    save.disabled=!!job;
  }
  function show(key){
    mode=key;
    badge.hidden=key==='Captured';
    badge.textContent=key==='Marked'?'オレンジはAI補完':'AI補完を含む';
    el('IrisGap').hidden=key!=='Captured';
    el('IrisTurn').hidden=key==='Captured';
    for(const k of modes)el(k).setAttribute('aria-pressed',String(k===key));
    paint(key==='Captured'?pixels:composite(pano,generated,{yaw:+yaw.value,mark:key==='Marked',edges}));
  }
  panel.open=false;form.open=false;agree.checked=false;
  badge.hidden=compare.hidden=true;el('IrisGap').hidden=false;
  progress('');pick.replaceChildren();upload.value='';
  for(const {index} of refs){
    const b=document.createElement('button'),img=document.createElement('img');
    b.type='button';b.dataset.id=index;img.src=urls[index];img.alt='';img.loading='lazy';
    b.append(img,(buttons.length?'写真 ':'正面 ')+(index+1));
    b.onclick=()=>{
      if(chosen.has(index))chosen.delete(index);else if(chosen.size<4)chosen.add(index);
      agree.checked=false;sync();
    };
    pick.append(b);buttons.push(b);
  }
  agree.onchange=sync;
  async function run(file){
    if(job||signal.aborted||(!file&&!agree.checked))return;
    const controller=job=new AbortController();
    const timer=setTimeout(()=>controller.abort('timeout'),240000);
    agree.checked=false;sync();
    try{
      const blob=file||await generateIris(Array.from(chosen,i=>files[i]),controller.signal,progress);
      const next=await decode(blob,pano,controller.signal);
      controller.signal.throwIfAborted();
      generated=next;edges??=boundary(pano);
      yaw.value=alignYaw(pano,generated);
      el('IrisDeg').textContent=yaw.value+'°';
      compare.hidden=false;form.open=false;
      show('Completed');
      progress('補完しました。「範囲」でAIが描いた部分を確認できます。');
      if(!el('Panorama').hidden)el('Look').scrollIntoView({block:'center'});
    }catch(e){
      if(signal.aborted)return;
      if(controller.signal.aborted)progress((controller.signal.reason==='timeout'?'時間切れです。':'受信を中止しました。')+' 送信済みの処理は続く場合があります。');
      else progress(/[ぁ-ん]/.test(e.message)?e.message:file?'全景を開けませんでした。':'公式デモに接続できませんでした。後で再試行するか、作成済みの全景を選んでください。');
    }finally{
      clearTimeout(timer);job=null;
      if(!signal.aborted)sync();
    }
  }
  start.onclick=()=>run(null);cancel.onclick=()=>job?.abort();
  local.onclick=()=>upload.click();
  upload.onchange=()=>{const file=upload.files[0];upload.value='';if(file)run(file)};
  for(const k of modes)el(k).onclick=()=>show(k);
  yaw.oninput=()=>{
    el('IrisDeg').textContent=yaw.value+'°';
    if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;show(mode)});
  };
  save.onclick=()=>{
    const out=document.createElement('canvas');out.width=width;out.height=height;
    const g=out.getContext('2d');
    const data=composite(pano,generated,{yaw:+yaw.value,mark:mode==='Marked',edges});
    g.putImageData(new ImageData(data,width,height),0,0);
    const label='AI補完を含む  •  推定イメージ';
    g.font='bold 24px sans-serif';g.fillStyle='#102d28dd';g.fillRect(20,height-72,g.measureText(label).width+36,50);
    g.fillStyle='#fff';g.fillText(label,38,height-38);
    out.toBlob(blob=>{if(!signal.aborted&&blob)download(blob,'room-AI-composite.jpg')},'image/jpeg',.95);
  };
  sync();
  signal.addEventListener('abort',()=>{
    job?.abort();cancelAnimationFrame(scheduled);generated=edges=null;
    pick.replaceChildren();upload.onchange=agree.onchange=yaw.oninput=null;
    for(const b of [start,cancel,local,save,...modes.map(el)])b.onclick=null;
    progress('');badge.hidden=true;
  },{once:true});
}
