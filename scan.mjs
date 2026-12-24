import * as T from 'three';
import {reconstruct,encodeCloud,decodeCloud} from './scan-core.mjs?v=scan1';
import {demoFrames} from './scan-demo.mjs?v=scan1';
import {openVideoFile,seekVideoFrame} from './video-input.mjs?v=video1';

function size(width,height){
  const scale=Math.min(1,512/Math.max(width,height));
  const w=Math.round(width*scale),h=Math.round(height*scale);
  if(!Number.isFinite(w+h)||Math.min(w,h)<100)throw Error('画面が小さすぎます。通常の縦または横の写真・動画をお使いください。');
  return {w,h};
}
function snapshot(src,w,h){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(src,0,0,w,h);
  return ctx.getImageData(0,0,w,h).data;
}
function waitFor(media,event,signal){
  return new Promise((resolve,reject)=>{
    const finish=()=>{
      clearTimeout(timer);
      media.removeEventListener(event,ok);
      media.removeEventListener('error',fail);
      signal.removeEventListener('abort',fail);
    };
    function ok(){finish();resolve();}
    function fail(){finish();reject(Error('読み込めません。再生可能な短い動画か、同じ向きのJPEG写真2枚をお試しください。'));}
    const timer=setTimeout(fail,15000);
    media.addEventListener(event,ok);
    media.addEventListener('error',fail);
    signal.addEventListener('abort',fail);
    if(signal.aborted)fail();
  });
}
async function photos(files,signal){
  if(files.length!==2)throw Error('左の位置から1枚、右の位置から1枚、合わせて2枚を選んでください。');
  const frames=[];
  let w,h;
  for(const file of files){
    const url=URL.createObjectURL(file),img=new Image();
    try{
      const ready=waitFor(img,'load',signal);
      img.src=url;
      await ready;
      const dims=size(img.naturalWidth,img.naturalHeight);
      if(w&&(dims.w!==w||dims.h!==h))throw Error('写真の縦横比が違います。同じ向きと倍率で撮影してください。');
      ({w,h}=dims);
      frames.push(snapshot(img,w,h));
    }finally{URL.revokeObjectURL(url);img.removeAttribute('src');}
  }
  return {w,h,frames};
}
async function movie(file,signal,report,v,onPlaybackBlocked){
  let opened;
  try{
    opened=await openVideoFile(v,file,signal,{onPlaybackBlocked});
    v.controls=false;
    if(!Number.isFinite(v.duration)||v.duration<.5)throw Error('2〜5秒ほどの動画を選んでください。');
    const {w,h}=size(v.videoWidth,v.videoHeight),frames=[];
    for(let i=0;i<7;i++){
      report('動画を読み込み中 '+(i+1)+' / 7');
      await seekVideoFrame(v,.04+(Math.min(v.duration,6)-.12)*i/6,signal);
      frames.push(snapshot(v,w,h));
    }
    return {w,h,frames};
  }finally{opened?.close();}
}

function estimate(data,signal,report){
  const src='const solve='+reconstruct.toString()+
    ';onmessage=e=>{try{const result=solve(e.data,step=>postMessage({step}));postMessage({result},[result.xyz.buffer,result.rgb.buffer]);}catch(err){postMessage({failure:err.message});}}';
  const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
  let worker;
  try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
  return new Promise((resolve,reject)=>{
    const dispose=()=>{worker.terminate();signal.removeEventListener('abort',abort);};
    function abort(){dispose();reject(Error('解析を中止しました。'));}
    signal.addEventListener('abort',abort);
    worker.onmessage=({data:{step,result,failure}})=>{
      if(step){report(step);return;}
      dispose();
      if(failure)reject(Error(failure));else resolve(result);
    };
    worker.onerror=()=>{dispose();reject(Error('解析を開始できません。ブラウザで開き直してください。'));};
    worker.postMessage(data);
  });
}

function pointViewer($,OrbitControls){
  const canvas=$('#scanCanvas'),stage=$('#scanStage');
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.setClearColor(0x102426);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.01,30);
  const controls=new OrbitControls(camera,canvas);
  controls.minDistance=.1;controls.maxDistance=9;
  const material=new T.PointsMaterial({vertexColors:true,size:2.3,sizeAttenuation:false});
  const cloud=new T.Points(new T.BufferGeometry(),material);
  scene.add(cloud);
  const paint=()=>renderer.render(scene,camera);
  const resize=()=>{
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h)return;
    camera.aspect=w/h;camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);paint();
  };
  const ro=new ResizeObserver(resize);
  ro.observe(stage);
  controls.addEventListener('change',paint);
  let raw,depth;
  function colour(useDepth){
    cloud.geometry.setAttribute('color',useDepth?depth:raw);
    $('#scanDepth').setAttribute('aria-pressed',String(useDepth));paint();
  }
  function view(side){
    controls.target.set(0,0,0);
    camera.position.set(side ? .68 : 0,side ? .27 : 0,1.04).multiplyScalar(Math.max(1,1.04/camera.aspect));
    controls.update();paint();
  }
  $('#scanFront').onclick=()=>view(false);
  $('#scanSide').onclick=()=>view(true);
  $('#scanDepth').onclick=()=>colour(cloud.geometry.getAttribute('color')===raw);
  const update=({xyz,rgb})=>{
    const colourData=new Float32Array(rgb.length),depthData=new Float32Array(rgb.length),c=new T.Color();
    for(let i=0;i<rgb.length;i+=3){
      c.setRGB(rgb[i]/255,rgb[i+1]/255,rgb[i+2]/255,T.SRGBColorSpace).toArray(colourData,i);
      c.setHSL(.59-.53*T.MathUtils.clamp(.5+xyz[i+2]*.78,0,1),.81,.48).toArray(depthData,i);
    }
    raw=new T.BufferAttribute(colourData,3);depth=new T.BufferAttribute(depthData,3);
    cloud.geometry.dispose();
    cloud.geometry=new T.BufferGeometry();
    cloud.geometry.setAttribute('position',new T.BufferAttribute(xyz,3));
    cloud.geometry.setAttribute('color',raw);
    resize();view(false);colour(false);
  };
  update.clear=()=>{
    cloud.geometry.dispose();
    cloud.geometry=new T.BufferGeometry();
    raw=depth=null;renderer.clear();
  };
  return update;
}

export function setupScan($,OrbitControls){
  const dialog=$('#scanDialog'),status=$('#scanStatus');
  let job=null,last=null,draw,selected=null;
  function show(section,message=''){
    for(const id of ['Intro','Busy','Result','Selected'])$('#scan'+id).hidden=section!==id;
    status.textContent=message;
    if(section==='Intro')$('#scanIntro').before(status);else $('#scanBusy').after(status);
    $('#scanResume').hidden=section!=='Intro'||!last;
    dialog.scrollTop=0;
  }
  function stop(){
    if(job){job.abort();job=null;show('Intro');}
    clearSelected();
  }
  function clearSelected(){if(selected)selected.input.value='';selected=null;}
  $('#homeScan').onclick=()=>{dialog.showModal();dialog.scrollTop=0;};
  $('#scanClose').onclick=()=>{stop();dialog.close();};
  dialog.addEventListener('cancel',stop);
  dialog.addEventListener('close',clearSelected);
  $('#scanStop').onclick=stop;
  $('#scanAgain').onclick=()=>{clearSelected();show('Intro');};
  function chooseVideo(input){
    if(job)return;
    $('#scanUseVideo').disabled=false;
    selected={input,files:[]};input.value='';
    $('#scanSelectedInfo').textContent='動画を選んで戻ったら「選んだ動画を読み込む」を押してください。';
    show('Selected','動画の選択画面を開きます。');input.click();
  }
  $('#scanUseVideo').onclick=()=>{
    if(job)return;
    const files=Array.from(selected?.input.files||[]);if(!files.length&&selected)files.push(...selected.files);
    if(!files.length){status.textContent='動画を受け取れていません。「動画を選び直す」から、写真アプリに保存済みの動画を選んでください。';return;}
    const button=$('#scanUseVideo');button.disabled=true;
    start('movie',files).finally(()=>{if(!job)button.disabled=false;});
  };
  $('#scanChooseAgain').onclick=()=>{if(selected)chooseVideo(selected.input)};
  $('#scanSelectedBack').onclick=()=>{if(selected)selected.input.value='';selected=null;show(last?'Result':'Intro');};
  $('#scanResume').onclick=()=>show('Result');
  $('#scanClear').onclick=()=>{
    last=null;
    $('#scanPair').replaceChildren();
    draw?.clear();
    show('Intro');
  };
  $('#scanSave').onclick=()=>{
    if(!last)return;
    const link=document.createElement('a');
    link.download='house-scan-'+Date.now()+'.ply';
    link.href=URL.createObjectURL(new Blob([encodeCloud(last)],{type:'application/octet-stream'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  };
  async function start(kind,files){
    if(job)return;
    job=new AbortController();
    const {signal}=job;
    const report=s=>{if(!signal.aborted)status.textContent=s;};
    show('Busy','撮影データを準備中…');
    const imported=$('#scanImportVideo'),play=$('#scanImportPlay');
    imported.hidden=kind!=='movie';play.hidden=true;
    play.onclick=()=>{imported.play().then(()=>{if(!signal.aborted)play.hidden=true}).catch(()=>report('動画を再生できません。「動画を選ぶ」から保存済みの動画でお試しください。'));};
    try{
      let cloud,info;
      const thumbs=[];
      if(kind==='cloud'){
        if(files[0].size>640*640*15+512)throw Error('この画面で保存したPLYを選んでください。');
        cloud=decodeCloud(await files[0].arrayBuffer());
        info='保存した点群';
      }else{
        if(kind==='movie')report('動画を受け取りました。映像を読み込んでいます…');
        const data=kind==='demo'?demoFrames():kind==='photos'?await photos(files,signal):await movie(files[0],signal,report,imported,()=>{if(!signal.aborted){play.hidden=false;report('「タップして動画を読み込む」を押してください。');}});
        if(signal.aborted)return;
        const {frames,w,h}=data;
        try{cloud=await estimate(data,signal,report);}
        catch(err){
          if(signal.aborted||kind!=='photos')throw err;
          frames.reverse();cloud=await estimate(data,signal,report);
        }
        for(const i of [0,cloud.index]){
          const c=document.createElement('canvas');
          c.width=w;c.height=h;c.setAttribute('aria-label',i?'右の撮影画像':'左の撮影画像');
          c.getContext('2d').putImageData(new ImageData(frames[i],w,h),0,0);
          thumbs.push(c);
        }
        info=(kind==='demo'?'見本（合成画像2枚）':kind==='photos'?'写真2枚':'動画の7コマから2枚を選択')+' ・ 画面の約'+cloud.coverage+'%を点に変換';
      }
      if(signal.aborted)return;
      show('Result');
      draw??=pointViewer($,OrbitControls);
      draw(cloud);
      $('#scanPair').replaceChildren(...thumbs);
      $('#scanInfo').textContent=info+' ・ '+(cloud.xyz.length/3).toLocaleString('ja-JP')+'点。奥行き色は手前が暖色、奥が寒色です。';
      last=cloud;
    }catch(err){
      if(!signal.aborted)show(kind==='movie'?'Selected':'Intro',err.message);
    }finally{if(!signal.aborted){imported.hidden=true;play.hidden=true;play.onclick=null;job=null;}}
  }
  for(const [button,input,kind] of [['Capture','CameraFile','movie'],['Movie','MovieFile','movie'],['Photos','ImageFiles','photos'],['Load','CloudFile','cloud']]){
    const field=$('#scan'+input);
    $('#scan'+button).onclick=()=>{if(kind==='movie')chooseVideo(field);else{field.value='';field.click();}};
    field.onchange=()=>{
      const files=Array.from(field.files);
      if(kind==='movie'){
        if(job)return;
        $('#scanUseVideo').disabled=false;
        selected={input:field,files};show('Selected',files.length?'動画を受け取りました。':'動画を受け取れませんでした。');
        $('#scanSelectedInfo').textContent=files.length?files.length+'本・合計 '+(files.reduce((n,f)=>n+f.size,0)/1048576).toFixed(1)+' MB。次のボタンで映像を読み込みます。':'写真アプリに動画を保存してから、もう一度選んでください。';return;
      }
      if(files.length)return start(kind,files).finally(()=>{field.value=''});
    };
  }
  $('#scanDemo').onclick=()=>start('demo');
}
