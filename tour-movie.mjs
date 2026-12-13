import {jpegMovie} from './tour-jpeg-movie.mjs';
import {privatePlan} from './tour-private-plan.mjs';
export async function installMovieStudio(api){
 const {T,renderer,scene,camera,F,M,buildDesign,setMode,mood,getModel}=api;
 const plan=structuredClone(privatePlan);
 plan.wall='#f6f3ed';buildDesign(plan,false);setMode('inside');mood();
 document.body.classList.add('movieStudio');
 const style=document.createElement('style');style.textContent=`
 body.movieStudio{background:#18221f;overflow:auto}body.movieStudio> :not(canvas):not(#movieUI){display:none!important}
 body.movieStudio>canvas{width:100%!important;height:auto!important;aspect-ratio:16/9;position:relative!important}
 #movieUI{position:relative;padding:14px 20px;background:#f7f6f1;color:#203c30;font-size:14px}#movieUI h1{font-size:18px;letter-spacing:0}#movieUI p{margin:8px 0}#movieUI nav{display:flex;gap:10px;flex-wrap:wrap}#movieUI input{width:100%}
 `;document.head.append(style);
 const ui=document.createElement('section');ui.id='movieUI';ui.innerHTML=`<h1>完成イメージ — 公開アプリと同じ描画</h1><p>元図面の壁・開口を使用。家具・仕上げ・窓高さ・採光は想定。1920×1080 / 24fps / 20秒。</p><p><a href="./tour-ld.jpg">室内の画像を見る</a>　<a href="./tour-kitchen.jpg">キッチンの画像を見る</a></p><nav><button id="moviePlay">20秒プレビュー</button><button id="movieExport">高画質20秒動画を作成</button><button id="movieStill">この場面を画像保存</button></nav><label>場面位置 <input id="movieTime" type="range" min="0" max="479" step="1" value="0"></label><output id="movieProgress">素材を準備中</output>`;document.body.append(ui);
 const progress=ui.querySelector('output'),slider=ui.querySelector('input'),buttons=[...ui.querySelectorAll('button')];
 const W=1920,H=1080,N=480,FPS=24;
 renderer.setPixelRatio(1);renderer.setSize(960,540,false);
 renderer.shadowMap.needsUpdate=true;
 camera.aspect=W/H;camera.fov=56;camera.updateProjectionMatrix();
 const encode=document.createElement('canvas');encode.width=W;encode.height=H;const ctx=encode.getContext('2d');
 // Smooth positions and targets, from the LD entrance through the bedroom opening.
 const keys=[
  [0,2.80,1.03,-2.6,1.05,.25],
  [4,1.35,1.03,-2.6,1.05,.25],
  [7,-1.05,1.03,-2.6,1.05,.1],
  [10,-1.15,1.0,.28,1.12,.35],
  [13,-1.25,.56,.28,1.12,.35],
  [16,-1.6,-.25,-2.8,1.0,-1.72],
  [18,-1.55,-.96,-2.8,.95,-1.72],
  [20,-1.30,-1.15,-2.8,.95,-1.72]
 ];
 const paths=[];
 for(let n=0;n<N;n++){
  const t=n/FPS;let j=0;while(j<keys.length-2&&t>keys[j+1][0])j++;
  const a=keys[j],b=keys[j+1],f=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0]))),u=f*f*(3-2*f);
  const v=a.slice(1).map((x,i)=>x+(b[i+1]-x)*u);paths.push({frame:n,x:v[0],z:v[1],eye:1.53,aim:[v[2],v[3],v[4]]});
 }
 const show=n=>{
  const p=paths[n];camera.position.set(p.x,F+p.eye,p.z);camera.lookAt(p.aim[0],F+p.aim[1],p.aim[2]);
  renderer.render(scene,camera);slider.value=n;
  progress.textContent=`${(n/FPS).toFixed(1)} / 20秒 · 1920×1080`;
 };
 window.addEventListener('resize',()=>{if(!busy){renderer.setPixelRatio(1);renderer.setSize(960,540,false);camera.aspect=16/9;camera.updateProjectionMatrix();show(Number(slider.value));}});
 const composite=n=>{
  renderer.setSize(W,H,false);show(n);ctx.drawImage(renderer.domElement,0,0,W,H);
  ctx.fillStyle='#1b3029c9';ctx.fillRect(26,24,402,47);ctx.fillRect(0,H-52,W,52);
  ctx.fillStyle='#fff';ctx.font='22px sans-serif';ctx.fillText('完成イメージ / 室内ウォークスルー',42,55);
  ctx.font='20px sans-serif';ctx.fillText(n<168?'LDへ':n<360?'LD・キッチン':'寝室へ',30,H-20);
  ctx.fillText('家具・仕上げ・窓高さ・採光は想定',W-410,H-20);
 };
 const output=(blob,name)=>{const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;link.textContent=name;link.style.cssText='display:block;margin:12px';ui.append(link);return link;};
 const jpg=()=>new Promise(resolve=>encode.toBlob(resolve,'image/jpeg',.97));
 let busy=false,playing=false;
 slider.oninput=()=>{if(!busy){playing=false;show(Number(slider.value));}};
 ui.querySelector('#moviePlay').onclick=()=>{if(busy)return;playing=!playing;if(!playing)return;const begin=performance.now();const step=now=>{if(!playing)return;const frame=Math.min(N-1,Math.floor((now-begin)*FPS/1000));show(frame);if(frame<N-1)requestAnimationFrame(step);else playing=false;};requestAnimationFrame(step);};
 ui.querySelector('#movieStill').onclick=async()=>{const n=Number(slider.value);composite(n);output(await jpg(),'確認_'+String(n).padStart(4,'0')+'.jpg');progress.textContent='確認画像ができました。リンクから保存できます。';renderer.setSize(960,540,false);show(n);};
 ui.querySelector('#movieExport').onclick=async()=>{
  if(busy)return;busy=true;playing=false;buttons.forEach(b=>b.disabled=true);slider.disabled=true;
  try{
   const frames=[];
   for(let n=0;n<N;n++){
    composite(n);frames.push(await jpg());
    if([0,96,168,240,360,479].includes(n))output(frames.at(-1),'確認_'+String(n).padStart(4,'0')+'.jpg');
    progress.textContent=`高画質保存中 ${n+1} / ${N}`;await new Promise(resolve=>setTimeout(resolve,0));
   }
   output(jpegMovie(frames,W,H,FPS),'完成イメージ_高画質20秒.mov');
   output(new Blob([JSON.stringify(paths)],{type:'application/json'}),'camera-path.json');
   progress.textContent='動画完成 · 480フレーム · 1920×1080 · 20秒。下のリンクから保存できます。';
  }catch(e){progress.textContent='保存エラー: '+e.message;}
  finally{renderer.setSize(960,540,false);show(Number(slider.value));busy=false;buttons.forEach(b=>b.disabled=false);slider.disabled=false;}
 };
 const ready=()=>new Promise(resolve=>{if(T.DefaultLoadingManager.onLoad){const prior=T.DefaultLoadingManager.onLoad;T.DefaultLoadingManager.onLoad=()=>{prior();resolve();};}setTimeout(resolve,2000);});
 await ready();await document.fonts.ready;
 mood();M.floor.color.set('#fff1df');M.curtain.color.set('#eee5d5');renderer.shadowMap.needsUpdate=true;
 show(0);
}
