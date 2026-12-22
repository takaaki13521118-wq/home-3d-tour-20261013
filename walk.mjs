import {replaySpan,clipBudget,heading,sector,inspect,mapScan,trainingOptions} from './walk-core.mjs?v=turn1';
import {drawCloud,drawPlan,download,moveView} from './walk-view.mjs?v=turn1';

const stages={features:'目印を抽出',matching:'共通する目印を照合',focal:'レンズを推定',pass:'立体形状を検証',register:'カメラ位置を推定',ba:'位置と奥行きを調整'};
const delay=t=>new Promise(r=>setTimeout(r,t));
const jpeg=canvas=>new Promise((ok,fail)=>canvas.toBlob(blob=>blob?ok(blob):fail(Error('画像を保存できません。')),'image/jpeg',.91));

function waitVideo(video,type,signal){
  return new Promise((ok,fail)=>{
    const finish=e=>{
      clearTimeout(timer);video.removeEventListener(type,finish);video.removeEventListener('error',finish);signal.removeEventListener('abort',finish);
      if(e?.type===type)ok();else fail(Error('動画を読み込めません。通常のカメラで撮影した、再生できる動画を選んでください。'));
    };
    const timer=setTimeout(finish,16000);
    video.addEventListener(type,finish);video.addEventListener('error',finish);signal.addEventListener('abort',finish);
  });
}
function grabber(video){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const w=video.videoWidth,h=video.videoHeight,k=Math.min(1,640/Math.max(w,h));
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

function solve(files,dim,signal,progress,breaks){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./walk-worker.mjs?v=turn1',import.meta.url),{type:'module'});
    function finish(error,result){
      worker.terminate();signal.removeEventListener('abort',stop);
      if(error)reject(Error(error));else resolve(result);
    }
    const stop=()=>finish('中止しました。');
    signal.addEventListener('abort',stop);
    worker.onerror=()=>finish('解析機能を読み込めません。通信を確認してページを開き直してください。');
    worker.onmessage=({data})=>{
      if(data.recon||data.error)finish(data.error,data.recon);
      else progress(data);
    };
    worker.postMessage({files,dim,breaks});
  });
}

export function openWalk($,OrbitControls){
  const el=id=>$('#wk'+id),dialog=$('#walkDialog'),video=el('Video');
  let task,stream,url,finishLive,cloud,gs=null,detach=()=>{};
  const status=s=>el('Status').textContent=s;
  const page=key=>{
    for(const k of ['Intro','Capture','Busy','Result'])el(k).hidden=k!==key;
    el('Cancel').hidden=!['Capture','Busy'].includes(key);
    dialog.scrollTop=0;
  };
  function release(){
    detach();detach=()=>{};finishLive=null;
    stream?.getTracks().forEach(t=>t.stop());stream=null;
    video.pause();video.srcObject=null;video.removeAttribute('src');video.load();
    if(url)URL.revokeObjectURL(url);url=null;
  }
  function reset(msg=''){
    task?.abort();release();cloud?.dispose();cloud=null;gs?.dispose();gs=null;
    for(const id of ['Play','Rewind','Png','Ply','Shell','Train','More','Export','Seek','2D','3D','GS'])el(id).onclick=el(id).oninput=null;
    el('Screen').replaceChildren();el('Links').replaceChildren();el('Spaces').replaceChildren();el('Levels').replaceChildren();el('File').value='';page('Intro');status(msg);
    if(msg)el('Status').scrollIntoView({block:'nearest'});
  }
  const visibility=()=>{
    if(!document.hidden)return;
    if(!el('Capture').hidden)reset('画面が閉じたためカメラを停止しました。撮影をやり直してください。');
    if(gs?.training)el('Train').click();
  };
  dialog.onclose=()=>{reset();document.removeEventListener('visibilitychange',visibility)};
  el('Close').onclick=()=>dialog.close();
  el('Cancel').onclick=el('Again').onclick=()=>reset();
  el('Finish').onclick=()=>{if(finishLive){el('Finish').disabled=true;finishLive()}};
  el('Start').onclick=()=>run('live');
  el('Movie').onclick=()=>el('File').click();
  el('File').onchange=e=>{const files=Array.from(e.target.files);if(files.length)run('movie',files)};
  el('Try').onclick=()=>run('demo');
  el('StairDemo').onclick=()=>run('stairs');
  el('FoldDemo').onclick=()=>run('fold');
  document.addEventListener('visibilitychange',visibility);
  dialog.showModal();page('Intro');

  async function record(signal){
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
    let prev=null,last=null,files=[],stride=400,next=0,still=0;
    const start=performance.now();
    while(!done&&performance.now()-start<180000){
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
      el('Guide').textContent='緑は目印あり、橙は不足。'+(here===null?'方位センサーなし。映像の細部だけを案内します。':
        '撮影方向の目安 '+count+'/12　'+(missing<0?'全周撮影済み':'未撮影は開始時から時計回り約'+missing*30+'°'));
      el('Hint').textContent=snap.hint;
      if(ms>=next){
        let diff=0;
        if(last)for(let j=0;j<last.length;j++)diff+=Math.abs(last[j]-prev[j]);
        if(!last||diff/prev.length>=2){
          files.push(await grab());signal.throwIfAborted();last=prev;still=0;
        }else still++;
        if(files.length>=180&&ms<179000){files=files.filter((_,i)=>i%2===0);stride*=2}
        next=ms+stride;
      }
      if(still>=3)el('Hint').textContent='同じ景色が続いています。ゆっくり横にも移動しましょう。';
      status(Math.floor(ms/1000)+'秒 / 180秒 ・ '+files.length+'枚を保持');
      el('Finish').disabled=files.length<6;await delay(155);
    }
    return files.slice(0,180);
  }

  async function extract(clips,signal,breaks){
    if(clips.length>4)throw Error('動画を4本以内に絞ってください。');
    async function open(file){
      signal.throwIfAborted();
      url=URL.createObjectURL(file);
      const meta=waitVideo(video,'loadedmetadata',signal);
      video.preload='auto';video.src=url;await meta;signal.throwIfAborted();
    }
    const durations=[],files=[];
    let aspect;
    for(const clip of clips){
      await open(clip);
      const ratio=video.videoWidth/video.videoHeight;
      if(aspect&&Math.abs(ratio/aspect-1)>.01)throw Error('動画の縦横比が違います。同じ向きと画面比率の動画を選んでください。');
      aspect=ratio;durations.push(video.duration);
      if(clips.length>1)release();
    }
    const counts=clipBudget(durations),total=counts.reduce((s,n)=>s+n,0);
    for(let k=0;k<clips.length;k++){
      if(clips.length>1)await open(clips[k]);
      if(k)breaks.push(files.length);
      const grab=grabber(video),n=counts[k];
      for(let i=0;i<n;i++){
        signal.throwIfAborted();
        const seek=waitVideo(video,'seeked',signal);video.currentTime=(i+.5)*durations[k]/n;
        await seek;signal.throwIfAborted();files.push(await grab());signal.throwIfAborted();
        progress({stage:'動画 '+(k+1)+' / '+clips.length+' を展開',done:files.length,total});
      }
      release();
    }
    return files;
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
  async function run(mode,file){
    reset();task=new AbortController();const {signal}=task;
    try{
      page('Busy');progress({stage:'画像を準備しています…'});
      const breaks=[];
      const files=await (mode==='live'?record(signal):mode==='movie'?extract(file,signal,breaks):['stairs','fold'].includes(mode)?stairDemo(signal,mode==='fold'):exampleFrames(signal));
      signal.throwIfAborted();release();
      if(files.length<6)throw Error('撮影位置が足りません。もう少し長く撮影してください。');
      const dim=Math.min(640,Math.floor(Math.sqrt(17500000/files.length)));
      page('Busy');progress({stage:files.length+'枚を端末内で解析中…'});
      const recon=await solve(files,dim,signal,progress,breaks);signal.throwIfAborted();
      const map=mapScan(recon);
      page('Result');show(map,recon,files,dim,signal,['demo','stairs','fold'].includes(mode));
    }catch(e){
      if(signal.aborted)return;
      console.warn('Walk scan',e.message);
      reset(e instanceof DOMException?'カメラや動画を開けません。ブラウザのカメラ許可を確認するか、撮影済みの動画を選んでください。':
        /[ぁ-ん]/.test(e.message)?e.message:'解析できませんでした。短い動画でお試しください。');
    }
  }
  function show(map,recon,files,dim,signal,demo){
    const {poses,zones,cloud:points}=map;
    const boundaries=recon.breaks||[];
    const gaps=poses.slice(1).filter((p,i)=>!p.link&&!boundaries.some(k=>k>poses[i].i&&k<=p.i)).length;
    const portals=zones.filter(z=>!z.repeat);
    const rooms=map.rooms.filter(r=>r.neighbours.length);
    const joined=boundaries.length?(boundaries.length+1)+'本を結合 ・ ':'';
    const roomText=rooms.length?'部屋候補 '+rooms.length+'室 ・ 出入口候補 '+portals.length+'か所。':'部屋間の接続は判別できませんでした。';
    status(joined+(demo?'見本（合成画像）・ ':'')+poses.length+' / '+files.length+'地点を復元 ・ '+points.length.toLocaleString()+'点');
    const dirs=new Set(poses.map(p=>sector(p.a*180/Math.PI)));
    el('Summary').textContent=roomText+(recon.rejected?' 位置が不安定な'+recon.rejected+'地点を除外。':'')+' 推定した撮影方向 '+dirs.size+'/12。'+(gaps?'経路の途切れ '+gaps+'か所。':'')+
      (poses.length/files.length<.75||gaps?'未復元の区間があります。出入口の前後を重ねて撮り直してください。':'撮影方向は部屋全体の復元率ではありません。');
    const multi=!!map.levels,levels=map.levels||[map];
    let active='all',floor=levels[0],chosen=null,viewIndex=0;
    const plan=$('#wkPlan canvas'),tabs=el('Levels'),connection=el('Connection');
    const indexOf=p=>poses.findIndex(v=>v.i===p.i);
    const visibleRooms=l=>l.rooms.filter(r=>r.neighbours.length);
    const caption=(n,i)=>{
      const r=visibleRooms(levels[i]).findIndex(room=>room.id===n);
      return (i+1)+'階'+(r>=0?' 部屋'+(r+1):'');
    };
    tabs.hidden=!multi;
    connection.hidden=!multi&&!map.uncertain;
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
    let frameId=null;
    function stop(){
      if(frameId!==null)cancelAnimationFrame(frameId);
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
    el('Ply').textContent=multi?'全体の点群を保存（PLY）':'点群を保存（PLY）';
    const redraw=()=>drawPlan(plan,floor,chosen,map);
    el('Png').onclick=()=>{
      const name=multi?'walk-plan-'+floor.level+'F.png':'walk-plan.png';
      drawPlan(plan,floor,null,map);plan.toBlob(b=>download(b,name));redraw();
    };
    function follow(p){
      stop();viewIndex=indexOf(p);describe(viewIndex);
      if(gs?.trainer){seek.value=viewIndex;moveView(gs,poses,viewIndex)}
    }
    function pick(key,keepView=false){
      active=key;chosen=null;el('Shell').disabled=key==='stairs';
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
      floor.zones.filter(z=>!z.repeat).forEach(({via},i)=>{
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
      el('Spaces').hidden=key==='GS'&&!gs?.trainer;
      for(const [button,section] of [['3D','Cloud'],['2D','Plan'],['GS','Splat']]){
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
    el('3D').disabled=false;el('2D').disabled=!!map.uncertain;
    try{
      cloud=drawCloud($('#wkCloud canvas'),map,OrbitControls);
      el('Ply').onclick=()=>cloud.save();
      const shell=el('Shell');
      shell.setAttribute('aria-pressed','false');shell.hidden=map.uncertain||!levels.some(l=>l.walls.length);
      shell.onclick=()=>{
        const on=shell.getAttribute('aria-pressed')!=='true';
        shell.setAttribute('aria-pressed',String(on));cloud.shell(on);
      };
    }catch{
      if(map.uncertain)throw Error('3D表示が使えず、階の区別もできません。階ごとに動画を選んでください。');
      tab('2D');el('3D').disabled=true;status('3D表示が使えないため平面図を表示します。');
    }
    const train=el('Train'),more=el('More'),info=el('TrainInfo'),seek=el('Seek'),save=el('Export');
    seek.hidden=save.hidden=more.hidden=true;save.disabled=more.disabled=false;train.disabled=false;train.hidden=!navigator.gpu;
    train.textContent='Gaussian Splattingを開始';
    info.textContent=navigator.gpu?'複数の視点を使って質感を再現します。端末が熱くなることがあります。学習中は画面を開いてください。':
      'このブラウザではWebGPUが使えません。高画質化にはWebGPU対応環境が必要です。';
    let goal=3600;
    function complete(){
      if(!gs?.trainer)return;
      train.hidden=true;playback.hidden=false;describe(+seek.value);more.hidden=save.hidden=false;
      info.textContent='学習完了 ・ '+gs.trainer.n.toLocaleString()+'点。スライダーで撮影位置の間も見られます。';
      gs.view.renderNow();
    }
    more.onclick=()=>{
      if(!gs?.trainer||gs.training||gs.trainer.iter<goal)return;
      stop();playback.hidden=true;goal=gs.continueFor(2000);train.textContent='一時停止';train.hidden=false;more.hidden=save.hidden=true;
      info.textContent='追加学習中…';
    };
    train.onclick=async()=>{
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
        el('Spaces').hidden=false;seek.max=cams.length-1;seek.min=0;seek.value=viewIndex;seek.hidden=false;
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
            stop();playback.hidden=true;gs=null;session.dispose();seek.hidden=save.hidden=more.hidden=true;train.hidden=false;el('Screen').replaceChildren();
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
