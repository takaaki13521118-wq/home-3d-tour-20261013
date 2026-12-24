import {probeImageSize} from './vendor/splat/src/io/pano.js';
const rawLimit=48*1024*1024,fileLimit=80*1024*1024;
function metadata(d){
 const {aspect,seconds,breaks=[],photos=false}=d;
 if(!Number.isFinite(aspect)||aspect<.5||aspect>2||!Number.isFinite(seconds)||seconds<0||seconds>180.05||!Array.isArray(breaks)||breaks.length>3)
  throw Error('撮影データの形式が違います。');
 return {aspect,seconds,breaks,photos:!!photos,demo:!!d.demo,height:typeof d.height==='string'?d.height.slice(0,12):''};
}
function checkBreaks(b,n){if(b.some((x,i)=>!Number.isInteger(x)||x<=0||x>=n||i&&x<=b[i-1]))throw Error('撮影区間の情報が不正です。');}
export async function encodeCapture(data){
 const info=metadata(data),images=[];
 if(!data.files?.length||data.files.length>(info.photos?30:180)||data.files.reduce((s,f)=>s+f.size,0)>rawLimit)throw Error('撮影画像が多すぎます。');
 checkBreaks(info.breaks,data.files.length);
 for(const file of data.files){
  if(file.type!=='image/jpeg'||file.size>2*1024*1024)throw Error('保存用に縮小したJPEGの撮影データを選んでください。');
  const bytes=new Uint8Array(await file.arrayBuffer());let binary='';
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  images.push(btoa(binary));
 }
 return new Blob([JSON.stringify({format:'house-walk-capture',version:1,...info,images})],{type:'application/json'});
}
export async function decodeCapture(file){
 if(file.size>fileLimit)throw Error('撮影データは80MB以内を選んでください。');
 let source;try{source=JSON.parse(await file.text());}catch{throw Error('撮影データを開けません。ファイルを確認してください。');}
 if(source?.format!=='house-walk-capture'||source.version!==1||!Array.isArray(source.images)||source.images.length<3||source.images.length>180)
  throw Error('このアプリから保存した撮影データを選んでください。');
 const info=metadata(source),files=[];let size=0;
 if(info.photos&&source.images.length>30)throw Error('写真は30枚以内を選んでください。');
 checkBreaks(info.breaks,source.images.length);
 for(const text of source.images){
  if(typeof text!=='string'||text.length>2800000||text.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(text))throw Error('撮影画像が壊れています。');
  let binary;try{binary=atob(text);}catch{throw Error('撮影画像が壊れています。');}
  const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));size+=bytes.length;
  if(size>rawLimit)throw Error('撮影画像が多すぎます。');
  const image=new Blob([bytes],{type:'image/jpeg'}),shape=await probeImageSize(image);
  if(!shape||Math.min(shape.w,shape.h)<120||Math.max(shape.w,shape.h)>1024)throw Error('撮影画像の大きさが不正です。');
  if(Math.abs(shape.w/shape.h/info.aspect-1)>.02)throw Error('撮影画像の縦横比が一致しません。');
  files.push(image);
 }
 return {...info,files};
}
