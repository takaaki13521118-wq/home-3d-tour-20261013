// Anonymous, user-initiated calls to the official demo. No keys, app cookies or tracking URL.
export const irisOrigin='https://speridlabs-iris-360.hf.space';
const api=irisOrigin+'/gradio_api';
const requestOptions={credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'};
function problem(detail){
  if(/quota|limit exceeded|too many requests|429|zero.?gpu/i.test(detail))
    return Error('公式デモの無料枠を利用できません。時間をおいて試すか、作成済みの全景を読み込んでください。');
  if(/queue|503|busy/i.test(detail))return Error('公式デモが混雑しています。時間をおいてお試しください。');
  return Error('Iris-360から結果を取得できませんでした。通信状態や公式デモの稼働状況をご確認ください。');
}
async function request(url,signal,options={}){
  const r=await fetch(url,{...requestOptions,...options,signal});
  if(!r.ok)throw problem(r.status+' '+(await r.text()).slice(0,512));
  return r;
}
async function readEvents(response){
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let pending='';
  try{
    for(;;){
      const {value,done}=await reader.read();
      pending+=decoder.decode(value,{stream:!done});
      if(pending.length>16*1024*1024)throw problem('');
      const parts=pending.split(/\r?\n\r?\n/);
      pending=done?'':parts.pop();
      for(const part of parts){
        const kind=part.match(/^event:\s*(\w+)/m)?.[1];
        const data=part.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5)).join('\n');
        if(kind==='error')throw problem(data);
        if(kind==='complete')return JSON.parse(data);
      }
      if(done)throw problem('');
    }
  }finally{await reader.cancel().catch(()=>{})}
}
export async function generateIris(blobs,signal,progress=()=>{}){
  if(!blobs.length||blobs.length>4||blobs.some(b=>b.type!=='image/jpeg'||!b.size||b.size>4e6))
    throw Error('送信できる写真はJPEGで1〜4枚です。');
  const session_hash=crypto.randomUUID().replaceAll('-','');
  async function call(action,data){
    const url=api+'/call/'+action;
    const r=await request(url,signal,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,session_hash})});
    const {event_id}=await r.json();
    if(!/^[\da-f-]{8,64}$/i.test(event_id))throw problem('');
    return readEvents(await request(url+'/'+event_id,signal));
  }
  progress('公式デモに写真を送信中…');
  const body=new FormData();
  blobs.forEach((b,i)=>body.append('files',b,'view-'+(i+1)+'.jpg'));
  const paths=await (await request(api+'/upload',signal,{method:'POST',body})).json();
  if(!Array.isArray(paths)||paths.length!==blobs.length||paths.some(p=>typeof p!=='string'||!p.startsWith('/')))throw problem('');
  progress('Iris-360で写真を確認中…');
  const attached=await call('attach',[paths.map((path,i)=>({path,orig_name:'view-'+(i+1)+'.jpg',mime_type:'image/jpeg',meta:{_type:'gradio.FileData'}}))]);
  const gallery=attached?.find(item=>Array.isArray(item?.value)||Array.isArray(item));
  if((gallery?.value??gallery)?.length!==paths.length)throw Error('公式デモで写真を確認できませんでした。');
  progress('Iris-360で全景を生成中… 画面を開いたままお待ちください。');
  const output=await call('generate',['fast','',7,false,false,8,true,false]);
  const file=output?.[2];
  if(!file?.url)throw problem('');
  const url=new URL(file.url,irisOrigin);
  if(url.origin!==irisOrigin||!url.pathname.startsWith('/gradio_api/file=')||url.username||url.password)throw problem('');
  progress('生成された全景を読み込み中…');
  const result=await request(url.href,signal);
  if(Number(result.headers.get('content-length'))>40e6)throw problem('');
  const blob=await result.blob();
  if(!blob.size||blob.size>40e6||!/^image\/(png|webp|jpeg)$/.test(blob.type))throw problem('');
  return blob;
}
