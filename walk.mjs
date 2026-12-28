import {photoBatch,photoLimit} from './walk-photos.mjs?v=iris2';
import {combine,drafts,saveDraft,readDraft,eraseDraft} from './walk-archive.mjs?v=qa20261228a';
import {analyzeFloor,estimate} from './walk-surfaces.mjs?v=plus1';
import {inspectObjects,createFilmExport} from './walk-media.mjs?v=qa20261228h';
import {replaySpan,clipBudget,heading,sector,inspect,mapScan,trainingOptions} from './walk-core.mjs?v=tracking1';
import {assessScan,preferScan,frameCandidate} from './walk-quality.mjs?v=tracking1';
import {encodeCapture,decodeCapture} from './walk-package.mjs?v=tracking1';
import {openVideoFile,seekVideoFrame} from './video-input.mjs?v=video1';
import {photoViewer,drawCloud,drawPlan,download,moveView} from './walk-view.mjs?v=iris2';

const stages={features:'目印を抽出',matching:'共通する目印を照合',focal:'レンズを推定',pass:'立体形状を検証',register:'カメラ位置を推定',ba:'位置と奥行きを調整'};
const delay=t=>new Promise(r=>setTimeout(r,t));
const jpeg=canvas=>new Promise((ok,fail)=>canvas.toBlob(blob=>blob?ok(blob):fail(Error('画像を保存できません。')),'image/jpeg',.91));

function grabber(video){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const w=video.videoWidth,h=video.videoHeight,k=Math.min(1,960/Math.max(w,h));
  if(!w||!h||k*Math.min(w,h)<120)throw Error('通常の縦・横の動画を選んでください。');
  canvas.width=Math.round(w*k);canvas.height=Math.round(h*k);
  return ()=>{
    if(w!==video.videoWidth||h!==video.videoHeight)throw Error('撮影中はスマホの縦横を変えないでください。');
    ctx.drawImage(video,0,0,canvas.width,canvas.height);return jpeg(canvas);
  };
}

const surface=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d')};

// A layered calibration scene. Only JPEG pixels go to the same solver as camera footage.
export async function exampleFrames(signal){
  let seed=49;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const g=surface(560,360),layers=[];
  for(const [x,y,w,h,shift,bg] of [[0,0,760,360,60,'#e2d6bd'],[55,54,183,272,95,'#507469'],[412,65,201,276,111,'#865435'],[231,207,213,153,149,'#a39c7c']]){
    const t=surface(w,h);t.fillStyle=bg;t.fillRect(0,0,w,h);
    for(let i=0;i<w*h/380;i++){
      t.fillStyle=['#382d20','#dbab69','#316458','#f5eee1','#a65731'][Math.floor(rand()*5)];
      t.fillRect(rand()*w,rand()*h,3+rand()*15,3+rand()*14);
    }
    layers.push({c:t.canvas,x,y,shift});
  }
  const files=[];
  for(let i=0;i<12;i++){
    signal.throwIfAborted();
    for(const {c,x,y,shift} of layers)g.drawImage(c,x-i*shift/11,y-Math.sin(i*.42)*shift*.048);
    files.push(await jpeg(g.canvas));
  }
  return files;
}

async function preparePhotos(list,signal,progress,base){
  photoBatch(base,list,base?.aspect||1);
  const result=[];
  let aspect=base?.aspect;
  for(const file of list){
    signal.throwIfAborted();
    progress({stage:'写真を準備',done:result.length+1,total:list.length});
    if(file.size>40000000)
      throw Error('40MB以内の写真を選んでください。読み込めないときはJPEGに変換してください。');
    if(!/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type))
      throw Error('対応形式はJPEG・PNG・WebP・HEIC・HEIF・AVIFです。読み込めない写真はJPEGに変換してください。');
    const bmp=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>null);
    if(!bmp)throw Error('写真を開けません。JPEGまたはPNGでお試しください。');
    try{
      signal.throwIfAborted();
      const w=bmp.width,h=bmp.height;
      if(Math.min(w,h)<120||Math.max(w/h,h/w)>1.95)throw Error('パノラマ撮影や細長い画像を除き、通常のカメラの写真を選んでください。');
      aspect??=w/h;
      if(Math.abs((w/h)/aspect-1)>.01)throw Error('写真の縦横比が異なります。同じ向き・倍率の写真をそろえてください。');
      const scale=Math.min(1,960/Math.max(w,h)),g=surface(Math.round(w*scale),Math.round(h*scale));
      g.drawImage(bmp,0,0,g.canvas.width,g.canvas.height);
      result.push(await jpeg(g.canvas));g.canvas.width=g.canvas.height=1;
    }finally{bmp.close()}
  }
  return photoBatch(base,result,aspect);
}

function solve(files,dim,signal,progress,breaks,photos,previous,detailed=false){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./walk-worker.mjs?v=tracking1',import.meta.url),{type:'module'});
    function finish(error,result){
      worker.terminate();signal.removeEventListener('abort',stop);
      if(error)reject(Error(error));else resolve(result);
    }
    const stop=()=>finish('中止しました。');
    signal.addEventListener('abort',stop);
    worker.onerror=()=>finish('解析機能を読み込めません。通信を確認してページを開き直してください。');
    worker.onmessage=({data})=>{
      if(data.recon||data.error)finish(data.error,data);
      else progress(data);
    };
    worker.postMessage({files,dim,breaks,photos,previous,detailed});
  });
}

export function openWalk($,OrbitControls){
  const el=id=>$('#wk'+id),dialog=$('#walkDialog'),video=el('Video'),importVideo=el('ImportVideo');
  let task,stream,finishLive,liveSnapshot,liveSave=null,cloud,gs=null,currentQuality=null,selectedVideo=null,detach=()=>{},importRelease=()=>{};
  let elapsedTimer=null,elapsedStart=0;
  const status=s=>el('Status').textContent=s;
  const page=key=>{
    for(const k of ['Intro','Capture','Busy','Result','Selected'])el(k).hidden=k!==key;
    el('Cancel').hidden=!['Capture','Busy'].includes(key);
    if(key==='Busy'&&elapsedTimer===null){
      elapsedStart=Date.now();
      const tick=()=>{const seconds=Math.floor((Date.now()-elapsedStart)/1000);el('Elapsed').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' 経過。処理中でも「中止する」で戻れます。';};
      tick();elapsedTimer=setInterval(tick,1000);
    }else if(key!=='Busy'&&elapsedTimer!==null){clearInterval(elapsedTimer);elapsedTimer=null;el('Elapsed').textContent='';}
    dialog.scrollTop=0;
  };
  function release(){
    detach();detach=()=>{};finishLive=null;liveSnapshot=null;liveSave=null;
    stream?.getTracks().forEach(t=>t.stop());stream=null;
    video.pause();video.srcObject=null;video.removeAttribute('src');video.load();
    importRelease();importRelease=()=>{};el('ImportStage').hidden=true;el('ImportPlay').hidden=true;
  }
  let pending=null,version=0,captureRead=0;
  async function refresh(){
    const list=el('Drafts'),ticket=++version;
    list.replaceChildren();
    try{
      const rows=await drafts();
      if(ticket!==version||!dialog.open)return;
      if(rows.length){
        const head=document.createElement('strong');head.textContent='この端末の下書き';
        list.className='wkPanel';list.append(head);
      }
      for(const row of rows.sort((a,b)=>b.time-a.time)){
        const div=document.createElement('div'),label=document.createElement('span');
        label.textContent=(row.demo?'見本 ・ ':'')+new Date(row.time).toLocaleString('ja-JP')+' ・ '+(row.photos?'写真 ':row.clips+'本 ')+row.count+'枚';
        div.append(label);
        for(const name of row.photos?['再開','撮影データ保存','削除']:['再開','続きから撮影','撮影データ保存','削除']){
          const b=document.createElement('button');b.textContent=name;
          b.onclick=async()=>{
            try{
              if(name==='削除'){
                if(!confirm(label.textContent+' の下書きを削除しますか？'))return;
                await eraseDraft(row.id);if(ticket===version)refresh();
              }else{
                const data=await readDraft(row.id);
                if(!data)throw Error();
                if(ticket!==version||!dialog.open)return;
                if(name==='撮影データ保存'){
                  b.disabled=true;
                  try{const file=await encodeCapture(data);if(ticket===version&&dialog.open){download(file,'room-capture.house-scan');status('撮影データの保存を開始しました。画像を含むファイルです。自動送信はしません。')}}
                  finally{if(ticket===version&&dialog.open)b.disabled=false}
                }else if(name==='再開')run('resume',data);
                else if(data.breaks.length>=3||data.seconds>178)status('追加撮影の上限です。「再開」で解析できます。');
                else run('live',null,data,true);
              }
            }catch{status('下書きを開けません。もう一度お試しください。')}
          };
          div.append(b);
        }
        list.append(div);
      }
    }catch{if(ticket===version)list.textContent='このブラウザでは下書きが使えません。'}
  }
  function cancel(msg=''){
    if(!pending){reset(msg);return}
    pending.abort();pending=null;release();page('Result');status(msg+' 追加前の結果を残しました。');
  }
  function offerCapture(data,message){
    const ticket=version,button=el('RecoverySave');button.hidden=false;button.disabled=false;
    button.onclick=async()=>{
      button.disabled=true;
      try{const file=await encodeCapture(data);if(dialog.open&&ticket===version){download(file,'room-capture.house-scan');status(message)}}
      catch(e){if(dialog.open&&ticket===version)status(e.message)}
      finally{if(dialog.open&&ticket===version)button.disabled=false}
    };
  }
  async function interruptCapture(message){
    let data;
    try{data=liveSnapshot?.()}catch{}
    const checkpoint=liveSave;
    cancel(message);
    if(!data||data.files.length<6)return;
    const ticket=version,read=captureRead;
    offerCapture(data,'中断した撮影データの保存を開始しました。');
    status(message+' 撮影画像を下書きに保存しています。');
    try{
      await (checkpoint||saveDraft(data));
      if(dialog.open&&ticket===version&&read===captureRead){el('RecoverySave').hidden=true;el('RecoverySave').onclick=null;status(message+' 撮影画像は下書きに保存しました。「再開」で解析できます。');refresh();}
    }catch{
      if(dialog.open&&ticket===version&&read===captureRead)status(message+' 下書きに保存できません。「撮影データをファイルに保存」で残してください。');
    }
  }
  function reset(msg=''){
    pending?.abort();pending=null;version++;captureRead++;
    task?.abort();release();cloud?.dispose();cloud=null;gs?.dispose();gs=null;currentQuality=null;
    selectedVideo=null;
    el('Retry').onclick=el('CaptureSave').onclick=null;el('Quality').hidden=true;
    el('RecoverySave').hidden=true;el('RecoverySave').onclick=null;
    for(const id of ['Pause','Red','Add','Append','Save','Height','Detect','Film','Play','Rewind','Png','Ply','Shell','Train','More','Export','Seek','2D','3D','GS'])el(id).onclick=el(id).oninput=null;
    el('NewPhotos').onchange=el('PhotoPlus').onclick=null;
    el('Images').value=el('NewPhotos').value='';
    el('Extra').onchange=null;
    el('Objects').replaceChildren();el('Pause').onclick=null;
    el('Screen').replaceChildren();el('Links').replaceChildren();el('Spaces').replaceChildren();el('Levels').replaceChildren();page('Intro');status(msg);
    if(dialog.open)refresh();else el('Drafts').replaceChildren();
    if(msg)el('Status').scrollIntoView({block:'nearest'});
  }
  const visibility=()=>{
    if(!document.hidden)return;
    if(!el('Capture').hidden)interruptCapture('画面が閉じたためカメラを停止しました。');
    if(gs?.training)el('Train').click();
  };
  const pagehide=()=>{if(!el('Capture').hidden)interruptCapture('ページを離れたためカメラを停止しました。')};
  dialog.onclose=()=>{if(!el('Capture').hidden)interruptCapture('撮影画面を閉じました。');reset();el('File').value=el('Extra').value='';document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pagehide)};
  el('Close').onclick=()=>dialog.close();
  el('Cancel').onclick=()=>cancel();el('Again').onclick=()=>reset();
  el('Finish').onclick=()=>{if(finishLive){el('Finish').disabled=true;finishLive()}};
  el('Start').onclick=()=>run('live');
  el('Photos').onclick=()=>{captureRead++;el('Images').click()};
  el('Images').onchange=e=>{const files=Array.from(e.target.files);if(files.length)run('photos',files)};
  function chooseVideo(input,base=null){
    captureRead++;
    if(gs?.training)el('Train').click();
    selectedVideo={input,files:[],base};input.value='';page('Selected');
    el('SelectedInfo').textContent='動画を選んで戻ったら「選んだ動画を読み込む」を押してください。';status('動画の選択画面を開きます。');input.click();
  }
  function acceptVideo(input,base=null){
    const files=Array.from(input.files);selectedVideo={input,files,base};page('Selected');
    status(files.length?'動画を受け取りました。':'動画を受け取れませんでした。');
    el('SelectedInfo').textContent=files.length?files.length+'本・合計 '+(files.reduce((n,f)=>n+f.size,0)/1048576).toFixed(1)+' MB。次のボタンで映像を読み込みます。':'写真アプリに動画を保存してから、もう一度選んでください。';
  }
  el('Movie').onclick=()=>chooseVideo(el('File'));
  el('File').onchange=()=>acceptVideo(el('File'));
  el('UseVideo').onclick=()=>{
    if(!el('Busy').hidden)return;
    const files=Array.from(selectedVideo?.input.files||[]);if(!files.length&&selectedVideo)files.push(...selectedVideo.files);
    if(!files.length){status('動画を受け取れていません。「動画を選び直す」から保存済みの動画を選んでください。');return;}
    const {base}=selectedVideo;run('movie',files,base);
  };
  el('ChooseAgain').onclick=()=>{if(selectedVideo)chooseVideo(selectedVideo.input,selectedVideo.base)};
  el('SelectedBack').onclick=()=>{const base=selectedVideo?.base;if(selectedVideo)selectedVideo.input.value='';selectedVideo=null;page(base?'Result':'Intro');status('動画の選択を取り消しました。');};
  el('Try').onclick=()=>run('demo');
  el('StairDemo').onclick=()=>run('stairs');
  el('FoldDemo').onclick=()=>run('fold');
  el('CaptureOpen').onclick=()=>{captureRead++;el('CaptureFile').click()};
  el('CaptureFile').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    const ticket=version,read=++captureRead;
    status('保存した撮影データを読み込み中…');
    try{const data=await decodeCapture(file);if(dialog.open&&ticket===version&&read===captureRead)run('resume',data)}catch(e){if(dialog.open&&ticket===version&&read===captureRead)status(e.message)}
  };
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pagehide',pagehide);
  dialog.showModal();page('Intro');refresh();

  async function record(signal,base){
    const maxSeconds=180-(base?.seconds||0);
    const pause=el('Pause');
    pause.disabled=true;el('PauseInfo').textContent='6枚から、このブラウザに静止画を保存できます。';
    if(!navigator.mediaDevices?.getUserMedia)throw Error('カメラに対応していません。「動画を選ぶ」をお使いください。');
    let angle=null,first=null,done=false;
    finishLive=()=>done=true;
    el('Finish').disabled=true;el('Stage').hidden=true;el('Guide').textContent='カメラの許可を確認しています。';
    el('Hint').textContent='';el('Sectors').replaceChildren();page('Capture');
    const orientation=e=>{angle=heading(e);if(angle!==null&&first===null)first=angle};
    const D=window.DeviceOrientationEvent;
    if(D?.requestPermission){
      try{if(await D.requestPermission()!=='granted')angle=null}catch{}
    }
    signal.throwIfAborted();
    window.addEventListener('deviceorientation',orientation);
    detach=()=>window.removeEventListener('deviceorientation',orientation);
    const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
    if(signal.aborted){media.getTracks().forEach(t=>t.stop());signal.throwIfAborted()}
    stream=media;video.srcObject=media;await video.play();signal.throwIfAborted();
    const grab=grabber(video);
    el('Stage').hidden=false;el('Stage').style.width=Math.round(innerHeight*.36*video.videoWidth/video.videoHeight)+'px';
    const small=document.createElement('canvas');small.width=96;small.height=72;
    const g=small.getContext('2d',{willReadFrequently:true});
    for(const k of ['Tiles','Sectors'])el(k).replaceChildren(...Array.from({length:12},()=>document.createElement('i')));
    const seen=Array(12).fill(0);
    let prev=null,last=null,candidate=null,files=[],stride=400,next=0,still=0;
    const start=performance.now();
    const aspect=video.videoWidth/video.videoHeight;
    const snapshot=()=>({files:files.slice(0,180),breaks:[],aspect,seconds:Math.min(maxSeconds,(performance.now()-start)/1000)});
    let saving=false,savingData=null;
    liveSnapshot=()=>files.length>=6?(savingData||combine(base,snapshot())):null;
    pause.onclick=async()=>{
      if(saving||files.length<6)return;
      saving=true;pause.disabled=true;el('Finish').disabled=true;
      el('PauseInfo').textContent='保存中…';
      let checkpoint;
      try{
        savingData=combine(base,snapshot());
        checkpoint=liveSave=saveDraft(savingData);
        await checkpoint;
        if(!signal.aborted)reset('下書きに保存しました。「再開」で解析できます。');
      }catch(e){
        if(!signal.aborted)el('PauseInfo').textContent=/[ぁ-ん]/.test(e.message)?e.message:'保存できません。空き容量をご確認ください。';
      }finally{if(liveSave===checkpoint)liveSave=null;saving=false;savingData=null}
    };
    while(!done&&(saving||performance.now()-start<maxSeconds*1000)){
      if(saving){signal.throwIfAborted();await delay(100);continue}
      signal.throwIfAborted();
      if(!media.getVideoTracks()[0]?.enabled||media.getVideoTracks()[0].readyState==='ended')break;
      const ms=performance.now()-start;
      g.drawImage(video,0,0,96,72);
      const snap=inspect(g.getImageData(0,0,96,72).data,prev);
      prev=snap.gray;
      const here=angle===null?null:sector(angle-first);
      if(here!==null&&snap.usable&&snap.delta>1.4)seen[here]++;
      for(let i=0;i<12;i++){
        el('Tiles').children[i].className=snap.detail[i]?'ok':'';
        el('Sectors').children[i].className=(seen[i]>=2?'ok ':'')+(here===i?'here':'');
      }
      const count=seen.filter(x=>x>=2).length;
      const missing=seen.findIndex(v=>v<2);
      el('Sectors').hidden=here===null;
      el('Guide').textContent='緑は目印あり、赤は不足。'+(here===null?'方位センサーなし。映像の細部だけを案内します。':
        '撮影方向の目安 '+count+'/12　'+(missing<0?'全方向を確認（3Dの復元は未確認）':'未撮影は開始時から時計回り約'+missing*30+'°'));
      el('Hint').textContent=snap.hint;
      const score=frameCandidate(snap,last);
      if(score>(candidate?.score||0))candidate={score,gray:snap.gray,file:await grab()};
      if(ms>=next){
        if(candidate){
          files.push(candidate.file);signal.throwIfAborted();last=candidate.gray;candidate=null;still=0;
        }else still++;
        if(files.length>=180&&ms<179000){files=files.filter((_,i)=>i%2===0);stride*=2}
        next=ms+stride;
      }
      if(still>=3)el('Hint').textContent='同じ景色が続いています。ゆっくり横にも移動しましょう。';
      status(Math.floor(ms/1000)+'秒 / '+Math.floor(maxSeconds)+'秒 ・ '+files.length+'枚を採用（ぼけ・暗さ・重複を選別）');
      pause.disabled=el('Finish').disabled=saving||files.length<6;await delay(155);
    }
    signal.throwIfAborted();return snapshot();
  }

  async function extract(clips,signal,breaks){
    if(clips.length>4)throw Error('動画を4本以内に絞ってください。');
    async function open(file){
      signal.throwIfAborted();
      el('ImportStage').hidden=false;el('ImportPlay').hidden=true;
      el('ImportPlay').onclick=()=>{importVideo.play().then(()=>{if(!signal.aborted)el('ImportPlay').hidden=true}).catch(()=>{if(!signal.aborted)status('動画を再生できません。保存済みのMP4動画でお試しください。')})};
      const loaded=await openVideoFile(importVideo,file,signal,{onPlaybackBlocked:()=>{if(!signal.aborted){el('ImportPlay').hidden=false;status('「タップして動画を読み込む」を押してください。')}}});
      importVideo.controls=false;
      importRelease=loaded.close;signal.throwIfAborted();
    }
    const durations=[],files=[];
    let aspect;
    for(const clip of clips){
      await open(clip);
      const ratio=importVideo.videoWidth/importVideo.videoHeight;
      if(aspect&&Math.abs(ratio/aspect-1)>.01)throw Error('動画の縦横比が違います。同じ向きと画面比率の動画を選んでください。');
      aspect=ratio;durations.push(importVideo.duration);
      if(clips.length>1)release();
    }
    const counts=clipBudget(durations),total=counts.reduce((s,n)=>s+n,0);
    for(let k=0;k<clips.length;k++){
      if(clips.length>1)await open(clips[k]);
      if(k)breaks.push(files.length);
      const grab=grabber(importVideo),n=counts[k];
      for(let i=0;i<n;i++){
        signal.throwIfAborted();
        await seekVideoFrame(importVideo,(i+.5)*durations[k]/n,signal);signal.throwIfAborted();files.push(await grab());signal.throwIfAborted();
        progress({stage:'動画 '+(k+1)+' / '+clips.length+' を展開',done:files.length,total});
      }
      release();
    }
    return {files,breaks,aspect,seconds:durations.reduce((a,b)=>a+b,0)};
  }
  function progress({stage,done,total,trial,passes}){
    const bar=$('#wkBusy progress');
    if(total){bar.max=total;bar.value=done}else bar.removeAttribute('value');
    status((trial?'レンズ候補 '+trial+'/'+passes+' ・ ':'')+(stages[stage]||stage)+(total?'　'+done+' / '+total:''));
  }
  async function stairDemo(signal,fold){
    const {renderStairs}=await import('./walk-example.mjs?v=turn1');
    const files=[],g=surface(384,248),pixels=g.createImageData(384,248);
    const count=fold?89:85;
    const frames=fold?(await import('./walk-turn.mjs?v=turn1')).renderTurn({count}):renderStairs({rooms:true,count,pitch:.04});
    signal.throwIfAborted();
    for(const {frame} of frames){
      signal.throwIfAborted();
      for(let i=0;i<frame.gray.length;i++){
        const k=i*4;
        pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=Math.round(frame.gray[i]*255);pixels.data[k+3]=255;
      }
      g.putImageData(pixels,0,0);
      files.push(await jpeg(g.canvas));signal.throwIfAborted();
      progress({stage:'2階建ての見本を準備',done:files.length,total:count});
    }
    return files;
  }
  async function run(mode,file,base=null,fromDraft=false,previous=[],detailed=false){
    if(pending)return;
    if(base&&!fromDraft){
      pending=new AbortController();
      if(gs?.training)el('Train').click();
    }else{reset();task=new AbortController()}
    const {signal}=pending||task;let recovery=false,recoverable=null;
    try{
      page('Busy');progress({stage:'画像を準備しています…'});
      let part;
      if(mode==='photos')part=await preparePhotos(file,signal,progress,base);
      else if(mode==='live')part=await record(signal,base);
      else if(mode==='movie'){progress({stage:'動画を受け取りました。映像を読み込んでいます…'});part=await extract(file,signal,[]);}
      else if(mode==='resume')part=file;
      else{
        const files=await (mode==='demo'?exampleFrames(signal):stairDemo(signal,mode==='fold'));
        part={files,breaks:[],seconds:files.length/2.5,demo:true,aspect:mode==='demo'?560/360:384/248};
      }
      signal.throwIfAborted();release();
      if(!part.photos&&part.files.length<6)throw Error('撮影位置が足りません。もう少し長く撮影してください。');
      const data=mode==='resume'?part:part.photos?part:combine(base,part),{files,breaks,photos}=data;
      recoverable=data;
      if(!data.demo&&mode!=='resume'){
        progress({stage:'解析前に撮影画像をこの端末へ保存…'});
        try{data.recoveryDraft=await saveDraft(data);recovery=true}catch{data.recoveryDraft=null;}
        signal.throwIfAborted();
      }
      const dim=Math.min(photos?960:800,Math.floor(Math.sqrt(17500000/files.length)));
      page('Busy');progress({stage:files.length+'枚を端末内で解析中…'});
      const {recon,pano}=await solve(files,dim,signal,progress,breaks,photos,previous,detailed);signal.throwIfAborted();
      const quality=assessScan(recon,files.length);
      if(detailed&&!preferScan(quality,currentQuality)){
        pending=null;page('Result');status('詳しい再解析でも改善を確認できなかったため、前の結果と撮影画像を残しました。');return;
      }
      const map=mapScan(recon);
      if(pending){
        pending=null;reset();task=new AbortController();
      }
      page('Result');show(map,recon,data,dim,task.signal,pano);
    }catch(e){
      if(signal.aborted)return;
      if(mode==='live'&&!recoverable){
        try{recoverable=liveSnapshot?.()}catch{}
        release();
        if(recoverable&&!recoverable.demo){
          try{await saveDraft(recoverable);recovery=true}catch{}
          if(signal.aborted)return;
        }
      }
      console.warn('Walk scan',e.message);
      cancel((e instanceof DOMException?'カメラや動画を開けません。ブラウザのカメラ許可を確認するか、撮影済みの動画を選んでください。':
        /[ぁ-ん]/.test(e.message)?e.message:'解析できませんでした。短い動画でお試しください。')+(recovery?' 撮影画像は下書きに保存済みです。':''));
      if(mode==='movie'&&!base&&!recoverable){
        selectedVideo={input:el('File'),files:file,base:null};page('Selected');
        el('SelectedInfo').textContent='選んだ動画は残しています。再試行するか「動画を選び直す」を使ってください。';
      }
      if(recoverable){
        offerCapture(recoverable,'解析前の撮影データの保存を開始しました。');
      }
    }
  }
  function show(map,recon,data,dim,signal,pano){
    const {files,demo,photos=false}=data;
    const {poses,zones,cloud:points}=map;
    const quality=currentQuality=assessScan(recon,files.length);
    el('Quality').hidden=false;
    el('Quality').dataset.state=quality.ready?'tracked':'poor';
    el('QualityTitle').textContent=quality.ready?'カメラ位置を推定しました（部屋全体の復元は未確認）':'復元が不十分です。部屋の3Dとしては使えません。';
    el('QualityInfo').textContent=quality.registered+' / '+quality.total+'枚の位置を推定（'+Math.round(quality.ratio*100)+'%）・ '+points.length.toLocaleString()+'点。'+
      (quality.ready?'点群は形状の手掛かりです。壁や家具の面が再現できたことを示すものではありません。':quality.reasons.join(' ')+(photos?' 撮影のみのパノラマは確認できます。3Dの高画質化は保留しました。':' 平面図・壁の立体化・高画質化を保留しました。'));
    el('Retry').textContent='同じ撮影を詳しく再解析';
    el('Retry').disabled=false;
    el('Retry').onclick=()=>{stop();run('resume',data,data,false,[],true)};
    el('CaptureSave').disabled=false;el('CaptureInfo').textContent=data.recoveryDraft?'解析前の撮影画像を、この端末の下書きに自動保存しました。':data.recoveryDraft===null?'下書きの自動保存ができませんでした。「撮影データをファイルに保存」で残してください。':'';
    el('CaptureSave').onclick=async()=>{
      const button=el('CaptureSave');button.disabled=true;
      try{const file=await encodeCapture(data);if(!signal.aborted){download(file,'room-capture.house-scan');el('CaptureInfo').textContent='撮影データの保存を開始しました。JPEG画像を含むファイルです。自動送信はしません。';}}
      catch(e){if(!signal.aborted)el('CaptureInfo').textContent=e.message}
      finally{if(!signal.aborted)button.disabled=false}
    };
    const boundaries=recon.breaks||[];
    const gaps=poses.slice(1).filter((p,i)=>!p.link&&!boundaries.some(k=>k>poses[i].i&&k<=p.i)).length;
    const portals=zones.filter(z=>!z.repeat);
    const rooms=map.rooms.filter(r=>r.neighbours.length);
    const joined=boundaries.length?(boundaries.length+1)+'本を結合 ・ ':'';
    const roomText=rooms.length?'部屋候補 '+rooms.length+'室 ・ 出入口候補 '+portals.length+'か所。':'部屋間の接続は判別できませんでした。';
    status(joined+(demo?'見本（合成画像）・ ':'')+poses.length+' / '+files.length+'地点の位置を推定 ・ '+points.length.toLocaleString()+'点');
    const dirs=new Set(poses.map(p=>sector(p.a*180/Math.PI)));
    el('Summary').textContent=roomText+(recon.rejected?' 位置が不安定な'+recon.rejected+'地点を除外。':'')+' 推定した撮影方向 '+dirs.size+'/12。'+(gaps?'経路の途切れ '+gaps+'か所。':'')+
      (poses.length/files.length<.75||gaps?'未復元の区間があります。出入口の前後を重ねて撮り直してください。':'撮影方向は部屋全体の復元率ではありません。');
    el('Original').open=false;
    el('Measure').hidden=photos||!quality.ready;
    el('2D').textContent=photos?'パノラマ':'平面図';
    el('Play').hidden=photos;
    el('PhotoPlus').hidden=!photos;
    el('Add').parentElement.hidden=photos;
    el('Cloud').querySelector('canvas').setAttribute('aria-label',photos?'立体点群と写真の撮影位置':'立体点群とオレンジ色の撮影経路');
    if(photos){
      const ids=poses.map(p=>p.i);
      const missing=files.map((_,i)=>i).filter(i=>!ids.includes(i));
      status('写真 '+poses.length+' / '+files.length+'枚を配置 ・ '+points.length.toLocaleString()+'点');
      el('Summary').textContent=(missing.length?'位置が不明のため除外した写真　'+missing.map(i=>i+1).join('、')+'枚目。':'全写真の位置を推定しました。')+' 写真の並びから歩行経路・階段・部屋の境界は推定しません。';
      const input=el('NewPhotos');
      el('PhotoPlus').disabled=files.length>=photoLimit;
      el('PhotoPlus').onclick=()=>input.click();
      input.onchange=()=>{const list=Array.from(input.files);input.value='';if(list.length)run('photos',list,data,false,ids)};
    }
    if(!quality.ready&&!photos)el('Summary').textContent='部屋と出入口の推定は保留です。撮影画像を残したまま、詳しい再解析や追加撮影を試せます。';
    const multi=!!map.levels,levels=map.levels||[map];
    for(const l of levels)l.surface=quality.ready?analyzeFloor(l):null;
    let active='all',floor=levels[0],chosen=null,viewIndex=0,showGaps=false;
    const red=el('Red'),height=el('Height'),detect=el('Detect'),extra=el('Extra');
    red.setAttribute('aria-pressed','false');el('GapNote').hidden=true;
    red.onclick=()=>{
      showGaps=!showGaps;red.setAttribute('aria-pressed',String(showGaps));
      el('GapNote').hidden=!showGaps;
      cloud?.gaps(showGaps);redraw();
    };
    height.value=data.height||'';
    el('Measure').open=el('Identify').open=false;
    function sizes(){
      const value=height.valueAsNumber;
      data.height=height.value;
      const lines=[];
      if(!(value>=.5&&value<=2.4))lines.push('撮影時の高さを0.50〜2.40 mで入力してください。');
      else for(const l of levels){
        const m=estimate(l.surface,value);
        const name=multi?l.level+'階 ・ ':'';
        if(!m?.area){lines.push(name+'床の情報不足。床を広く撮ってください。');continue}
        lines.push(name+'見通せた床 約'+m.area.toFixed(1)+' m²'+(m.ceiling?' ／ 天井高 約'+m.ceiling.toFixed(2)+' m':' ／ 天井は判定保留'));
        visibleRooms(l).forEach((room,i)=>{
          const area=estimate(l.surface,value,room.id)?.area;
          if(area)lines.push('部屋 '+(i+1)+'　見通せた床 約'+area.toFixed(1)+' m²');
        });
      }
      el('Sizes').textContent=lines.join('\n');
    }
    height.oninput=sizes;
    const available=4-data.breaks.length-1,left=Math.floor(180-data.seconds);
    const locked=available<1||left<2;
    el('Budget').textContent=locked?'上限に達しました。下書きには保存できます。':'あと'+available+'本・計'+left+'秒まで。同じ向き・倍率で、前の撮影と同じ目印を数秒映してください。合計180枚を超えると間引いて再解析します。';
    if(photos)el('Budget').textContent=files.length<photoLimit?'あと'+(photoLimit-files.length)+'枚まで。共通する目印と新しい範囲を一緒に写した写真を足せます。':'写真は合計30枚までです。';
    el('Add').disabled=el('Append').disabled=locked;
    el('Add').onclick=()=>{stop();run('live',null,data)};
    el('Append').onclick=()=>{stop();chooseVideo(extra,data)};
    extra.onchange=()=>acceptVideo(extra,data);
    el('Save').disabled=false;el('Saved').textContent=data.recoveryDraft?'解析前の下書き保存済み。手動で追加保存することもできます。':'';
    el('Save').onclick=async()=>{
      el('Save').disabled=true;
      try{await saveDraft(data);if(!signal.aborted)el('Saved').textContent='下書きに保存しました。スキャンの最初の画面から再開できます。'}
      catch{if(!signal.aborted)el('Saved').textContent='下書きを保存できません。空き容量やブラウザ設定をご確認ください。'}
      finally{if(!signal.aborted)el('Save').disabled=false}
    };
    const detection=el('Detection');
    detect.disabled=false;detection.textContent='';
    detect.onclick=async()=>{
      detect.disabled=true;
      try{
        const results=await inspectObjects(files,poses,signal,(i,n)=>detection.textContent='画像を判定中… '+i+' / '+n);
        if(signal.aborted)return;
        el('Objects').replaceChildren();
        for(const {label,score,preview,index} of results){
          const figure=document.createElement('figure'),caption=document.createElement('figcaption');
          caption.textContent=label+' 候補 '+Math.round(score*100)+'% ・ 地点'+(index+1);
          figure.append(preview,caption);el('Objects').append(figure);
        }
        detection.textContent=results.length?results.length+'種類の候補。枠内を確認してください。個数や配置は未確定です。':'対象の家具・家電は見つかりませんでした。';
      }catch(e){
        if(!signal.aborted)detection.textContent=/[ぁ-ん]/.test(e.message)?e.message:'判定できませんでした。通信を確認してもう一度お試しください。';
      }finally{if(!signal.aborted)detect.disabled=false}
    };
    const plan=$('#wkPlan canvas'),tabs=el('Levels'),connection=el('Connection');
    const indexOf=p=>poses.findIndex(v=>v.i===p.i);
    const visibleRooms=l=>quality.ready?l.rooms.filter(r=>r.neighbours.length):[];
    const caption=(n,i)=>{
      const r=visibleRooms(levels[i]).findIndex(room=>room.id===n);
      return (i+1)+'階'+(r>=0?' 部屋'+(r+1):'');
    };
    sizes();tabs.hidden=!multi||!quality.ready;
    connection.hidden=!quality.ready||!multi&&!map.uncertain;
    const messages={
      slope:'斜面の可能性があります。段の繰り返しを確認できず、階の接続と平面図を保留しました。',
      gap:'高低差の途中で撮影経路が途切れています。上下の床と階段を1本の動画に収めてください。',
      tracking:'高さの変化が不安定です。上下の平らな床を長めに映し、カメラの高さを保ってください。',
      support:'足元の点が足りず、階段の判定を保留しました。上下の床と段の端が続けて見える動画を使ってください。'
    };
    connection.textContent=multi?map.stairs.map(s=>{
      const label=(s.turn||'')+'階段候補'+(s.landing?'・踊り場あり':'');
      const names=s.rooms.map(caption);
      return label+'　'+(s.ascending?names:names.reverse()).join(' → ')+(s.ascending?'（上り）':'（下り）');
    }).join('、'):messages[map.reason]||messages.support;
    if(map.uncertain)el('Summary').textContent='階の区別が難しいため、平面図と部屋の推定を保留しています。3D点群の確認・保存はできます。';
    const landing=map.stairs?.find(s=>s.landing)?.landing;
    const play=el('Play'),rewind=el('Rewind'),playback=el('Playback'),position=el('Position');
    playback.hidden=true;position.textContent='';
    let frameId=null,finishFilm=null;
    const film=el('Film'),filmInfo=el('FilmInfo'),preview=el('Preview'),link=el('Download');
    film.hidden=true;film.disabled=false;filmInfo.textContent='';
    const filmExport=createFilmExport({signal,button:film,info:filmInfo,preview,link});
    function stop(){
      if(frameId!==null)cancelAnimationFrame(frameId);
      if(finishFilm){finishFilm();finishFilm=null}
      frameId=null;play.textContent='経路を再生';
    }
    signal.addEventListener('abort',stop,{once:true});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()},{signal});
    function describe(i){
      const p=poses[Math.round(i)],on=map.stairs?.find(s=>i>=s.start&&i<=s.end);
      const l=levels.find(l=>l.level&&l.poses.some(v=>v.i===p.i));
      const where=on?(on.landing&&Math.abs(poses.indexOf(on.landing)-i)<1.5?'踊り場':'階段'):l?l.level+'階':'';
      const label=where+'　'+(Math.round(i)+1)+' / '+poses.length;
      if(position.textContent!==label)position.textContent=label;
      return on?'stairs':l?.level;
    }
    el('Legend').textContent=multi?'紫は階段候補、橙は各階の撮影経路です。低い方を1階としています。段数・実寸は未確定です。ドラッグで回転、ピンチで拡大。':'ドラッグで回転、ピンチで拡大。オレンジの線は撮影経路です。';
    if(photos)el('Legend').textContent='オレンジの点は推定した撮影位置です。ドラッグで回転、ピンチで拡大できます。';
    el('Ply').textContent=multi?'全体の点群を保存（PLY）':'点群を保存（PLY）';
    const redraw=()=>!photos&&drawPlan(plan,floor,chosen,map,showGaps);
    el('Png').onclick=()=>{
      const name=multi?'walk-plan-'+floor.level+'F.png':'walk-plan.png';
      drawPlan(plan,floor,null,map,showGaps);plan.toBlob(b=>download(b,name));redraw();
    };
    function follow(p){
      stop();viewIndex=indexOf(p);describe(viewIndex);
      if(gs?.trainer){seek.value=viewIndex;moveView(gs,poses,viewIndex)}
    }
    function pick(key,keepView=false){
      active=key;chosen=null;el('Shell').disabled=key==='stairs'||!quality.ready;red.disabled=key==='stairs'||!quality.ready;
      if(typeof key==='number')floor=levels[key-1];
      for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.level===String(key)));
      const roomList=visibleRooms(floor);
      el('Rooms').textContent=(multi?floor.level+'階 ・ '+(roomList.length?'部屋候補 '+roomList.length+'室。':'部屋の境界は未確認です。')+' 紫の破線は階段候補です。':roomText)+(boundaries.length?' 動画の境目では経路を分けています。':'');
      el('Png').textContent=(multi?floor.level+'階の':'')+'平面図を保存（PNG）';
      el('Spaces').replaceChildren();el('Links').replaceChildren();
      if(key==='stairs'&&landing){
        const b=document.createElement('button');
        b.textContent='踊り場へ';
        b.onclick=()=>{chosen={focus:landing};follow(landing);cloud?.focus(chosen)};
        el('Spaces').append(b);
      }
      if(roomList.length&&(!multi||typeof key==='number'))for(const room of [null,...roomList]){
        const button=document.createElement('button');
        button.textContent=room?'部屋 '+(roomList.indexOf(room)+1):multi?'階全体':'全体';
        button.setAttribute('aria-pressed',String(!room));
        button.onclick=()=>{
          chosen=room;follow(room?.focus||floor.poses[0]);
          if(!room&&!el('Splat').hidden)tab(cloud?'3D':'2D');
          for(const b of el('Spaces').children)b.setAttribute('aria-pressed',String(b===button));
          redraw();cloud?.focus(room);
        };
        el('Spaces').append(button);
      }
      floor.zones.filter(z=>quality.ready&&!z.repeat).forEach(({via},i)=>{
        const button=document.createElement('button');
        button.textContent='接続候補 '+(i+1)+' を高画質3Dで確認';
        button.onclick=()=>{
          follow(via);tab('GS');
          for(const b of el('Spaces').children)b.setAttribute('aria-pressed','false');
        };
        if(navigator.gpu)el('Links').append(button);
      });
      redraw();cloud?.select(key);cloud?.focus(null);
      if(multi&&!keepView){
        const flight=map.stairs[0].path;
        follow(key==='stairs'?flight[Math.floor(flight.length/2)]:key==='all'?poses[0]:floor.poses[Math.floor(floor.poses.length/2)]);
      }
    }
    if(multi)for(const [key,label] of [['all','全体'],[1,'1階'],['stairs','階段'],[2,'2階']]){
      const b=document.createElement('button');
      b.dataset.level=key;b.textContent=label;
      b.onclick=()=>{pick(key);if(key==='all'&&!el('Splat').hidden)tab('3D')};
      tabs.append(b);
    }
    function tab(key){
      stop();
      el('Coverage').hidden=!quality.ready||key==='GS'||!levels.some(l=>l.surface);
      el('Spaces').hidden=key==='GS'&&!gs?.trainer;
      el('Panorama').hidden=!photos||key!=='2D';el('Plan').hidden=photos||key!=='2D';
      for(const [button,section] of [['3D','Cloud'],['2D',photos?'Panorama':'Plan'],['GS','Splat']]){
        el(section).hidden=button!==key;el(button).setAttribute('aria-pressed',String(button===key));
      }
      for(const b of tabs.children)b.hidden=(key==='2D'&&['all','stairs'].includes(b.dataset.level))||(key==='GS'&&b.dataset.level==='all');
      if(multi&&((key==='2D'&&typeof active!=='number')||(key==='GS'&&active==='all')))pick(floor.level);
      if(key!=='GS'&&gs?.training)el('Train').click();
      if(key==='GS'&&gs?.trainer)gs.view.renderNow();
      if(key==='3D'&&cloud)cloud.focus(chosen);
    }
    for(const key of ['3D','2D','GS'])el(key).onclick=()=>tab(key);
    pick('all');tab('3D');
    el('3D').disabled=false;el('2D').disabled=!!map.uncertain||!photos&&!quality.ready;el('GS').disabled=!quality.ready;
    el('Ply').disabled=false;
    try{
      cloud=drawCloud($('#wkCloud canvas'),map,OrbitControls);
      el('Ply').onclick=()=>cloud.save();
      const shell=el('Shell');el('SurfaceNote').hidden=true;
      shell.setAttribute('aria-pressed','false');shell.hidden=!levels.some(l=>l.surface);
      shell.onclick=()=>{
        const on=shell.getAttribute('aria-pressed')!=='true';
        shell.setAttribute('aria-pressed',String(on));cloud.shell(on);
        el('SurfaceNote').hidden=!on;
      };
    }catch{
      if(map.uncertain)throw Error('3D表示が使えず、階の区別もできません。階ごとに動画を選んでください。');
      el('3D').disabled=true;el('Ply').disabled=true;
      if(quality.ready){tab('2D');status('3D表示が使えないため平面図を表示します。');}
      else status('点群を表示できません。撮影データの保存と詳しい再解析は利用できます。');
    }
    if(photos){
      try{
        tab('2D');
        photoViewer(el,pano,files,signal);
      }catch{
        if(!cloud)throw Error('パノラマを表示できません。ブラウザを更新してください。');
        tab('3D');el('2D').disabled=true;status('パノラマを表示できないため3D点群を表示します。');
      }
    }
    const train=el('Train'),more=el('More'),info=el('TrainInfo'),seek=el('Seek'),save=el('Export');
    seek.hidden=save.hidden=more.hidden=true;save.disabled=more.disabled=false;train.disabled=!quality.ready;train.hidden=!navigator.gpu;
      train.textContent='Gaussian Splattingを開始';
    info.textContent=!quality.ready?'カメラ位置の復元が不十分なため、高画質化は保留しています。詳しい再解析または追加撮影を試してください。':navigator.gpu?'複数の視点を使って質感を再現します。端末が熱くなることがあります。学習中は画面を開いてください。':
      'このブラウザではWebGPUが使えません。高画質化にはWebGPU対応環境が必要です。';
    let goal=3600;
    function complete(){
      if(!gs?.trainer)return;
      film.hidden=photos;
      filmInfo.textContent=photos?'写真では撮影位置を切り替えられます。動画の書き出しには連続した撮影が必要です。':'選択地点から経路の切れ目までを録画します。画面を開いてください。';
      train.hidden=true;playback.hidden=false;describe(+seek.value);more.hidden=save.hidden=false;
      info.textContent='学習完了 ・ '+gs.trainer.n.toLocaleString()+(photos?'点。スライダーで写真を切り替えられます。':'点。スライダーで撮影位置の間も見られます。');
      gs.view.renderNow();
    }
    more.onclick=()=>{
      if(!gs?.trainer||gs.training||gs.trainer.iter<goal)return;
      stop();film.hidden=true;playback.hidden=true;goal=gs.continueFor(2000);train.textContent='一時停止';train.hidden=false;more.hidden=save.hidden=true;
      info.textContent='追加学習中…';
    };
    train.onclick=async()=>{
      if(!quality.ready)return;
      if(gs){
        if(gs.trainer.iter>=goal){info.textContent='学習結果を確認しています…';return}
        if(gs.training){gs.pause();train.textContent='再開する';save.hidden=false;info.textContent='一時停止中 ・ '+gs.trainer.iter+' / '+goal}
        else{gs.start();train.textContent='一時停止';save.hidden=true;info.textContent='学習を再開しました。'}
        return;
      }
      let session;
      try{
        train.disabled=true;info.textContent='WebGPUと撮影画像を準備中…';
        const {createSession,undistortFrames}=await import('./vendor/splat/src/session.js');
        const {decodeFrames}=await import('./vendor/splat/src/io/frames.js');
        signal.throwIfAborted();
        const frames=await decodeFrames(files,{featMaxDim:dim,trainMaxDim:dim,exif:false});
        signal.throwIfAborted();
        if(frames.length!==files.length)throw Error('frame mismatch');
        session=createSession({...trainingOptions,maxIters:goal});
        session.useFrames(frames);session.useReconstruction(structuredClone(recon));undistortFrames(frames,session.recon);
        await session.seed();signal.throwIfAborted();
        const canvas=document.createElement('canvas'),cams=session.trainer.camMeta;
        canvas.width=cams[0].w;canvas.height=cams[0].h;el('Screen').replaceChildren(canvas);
        session.view.attach(canvas);moveView(session,poses,viewIndex);
        seek.step=photos?'1':'0.05';el('Spaces').hidden=false;seek.max=cams.length-1;seek.min=0;seek.value=viewIndex;seek.hidden=false;
        const seekTo=i=>{
          viewIndex=i;seek.value=i;moveView(session,poses,i);
          const key=describe(i);
          if(key&&key!==active)pick(key,true);
          if(chosen){chosen=null;redraw()}
          for(const b of el('Spaces').children)if(b.getAttribute('aria-pressed')==='true')b.setAttribute('aria-pressed','false');
        };
        seek.oninput=()=>{stop();seekTo(+seek.value)};
        rewind.onclick=()=>{stop();seekTo(0)};
        play.onclick=()=>{
          if(frameId!==null){stop();return}
          if(gs!==session||session.training)return;
          const span=replaySpan(poses,+seek.value);
          const explain=()=>{position.textContent='経路が途切れました。スライダーで次の地点を選んでください。'};
          if(!span){explain();return}
          let previous=performance.now(),cursor=span.start;
          play.textContent='再生を止める';
          const tick=now=>{
            if(signal.aborted||gs!==session||document.hidden||el('Splat').hidden){stop();return}
            cursor=Math.min(span.end,cursor+Math.min(100,Math.max(0,now-previous))*.0025);
            previous=now;seekTo(cursor);
            if(cursor>=span.end){
              stop();if(span.end<poses.length-1)explain();
            }else frameId=requestAnimationFrame(tick);
          };
          frameId=requestAnimationFrame(tick);
        };
        film.onclick=()=>{
          stop();
          if(!replaySpan(poses,+seek.value)){filmInfo.textContent='連続した経路の開始地点を選んでください。';return}
          finishFilm=filmExport.record(canvas);
          if(finishFilm)play.click();
        };
        session.on('log',message=>{
          if(gs!==session)return;
          if(message.startsWith('frame loop:')){
            console.warn(message);
            if(session.trainer?.iter>=goal){train.hidden=true;save.hidden=false;info.textContent='学習後の確認でエラーが発生しました。現在の状態を保存できます。';return}
            session.pause();train.hidden=false;more.hidden=true;train.textContent='再開する';save.hidden=false;
            info.textContent='GPU処理を一時停止しました。再開するか、現在の状態を保存できます。';
          }
        });
        session.on('metrics',({iter,splats})=>{
          if(gs===session&&session.training)info.textContent='学習 '+iter+' / '+goal+' ・ '+splats.toLocaleString()+'点。スライダーで視点を移動できます。';
        });
        session.on('event',({kind})=>{
          if(gs!==session)return;
          if(kind==='train-complete'&&!session.training)complete();
          if(kind==='device-lost'){
            stop();film.hidden=true;playback.hidden=true;gs=null;session.dispose();seek.hidden=save.hidden=more.hidden=true;train.hidden=false;el('Screen').replaceChildren();
            train.textContent='もう一度試す';info.textContent='GPUの処理が停止しました。点群と平面図は引き続き使えます。';
          }
        });
        gs=session;train.disabled=false;train.textContent='一時停止';info.textContent='学習中… スライダーで視点を移動できます。';session.start();
        if(document.hidden||el('Splat').hidden)train.click();
      }catch(e){
        session?.dispose();
        if(signal.aborted)return;
        gs=null;console.warn('Gaussian',e.message);train.disabled=false;seek.hidden=save.hidden=true;
        info.textContent='この端末で高画質化を開始できません。WebGPU対応のPCで同じ動画をお試しください。';
      }
    };
    save.onclick=async()=>{
      const session=gs;
      try{
        save.disabled=more.disabled=train.disabled=true;
        const blob=await session.exportPlyBlob();
        if(gs===session)download(blob,'walk-gaussian.ply');
      }catch{if(gs===session)info.textContent='保存できませんでした。'}
      finally{if(!signal.aborted)save.disabled=more.disabled=train.disabled=false}
    };
  }
}
