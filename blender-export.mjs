import * as T from 'three';
import {GLTFExporter} from './vendor/GLTFExporter.js';
import {finishScript,guide} from './blender-assets.mjs?v=daylight1';

// Use core glTF meshes so Blender does not need an instancing extension.
function bake(mesh){
 const base=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
 const n=base.attributes.position.count,count=n*mesh.count;
 if(count>3_000_000)throw Error('植栽が大きすぎます。現在の立体表示で書き出してください。');
 const attributes={},matrix=new T.Matrix4(),normalMatrix=new T.Matrix3(),v=new T.Vector3();
 for(const key of ['position','normal','uv','color']){
  const a=base.attributes[key];if(a)attributes[key]={a,array:new Float32Array(count*a.itemSize)};
 }
 if(mesh.instanceColor&&!attributes.color)attributes.color={a:null,array:new Float32Array(count*3)};
 const c=new T.Color();
 for(let i=0;i<mesh.count;i++){
  mesh.getMatrixAt(i,matrix);normalMatrix.getNormalMatrix(matrix);
  if(mesh.instanceColor)mesh.getColorAt(i,c);else c.setRGB(1,1,1);
  for(const [key,{a,array}]of Object.entries(attributes)){
   const size=a?.itemSize??3;
   for(let j=0;j<n;j++){
    const at=(i*n+j)*size;
    if(key==='position'||key==='normal'){
     v.fromBufferAttribute(a,j);
     if(key==='position')v.applyMatrix4(matrix);else v.applyMatrix3(normalMatrix).normalize();
     v.toArray(array,at);
    }else for(let k=0;k<size;k++)array[at+k]=key==='color'?(a?a.array[j*size+k]:1)*(k===0?c.r:k===1?c.g:k===2?c.b:1):a.array[j*size+k];
   }
  }
 }
 const geometry=new T.BufferGeometry();
 for(const [key,{a,array}]of Object.entries(attributes))geometry.setAttribute(key,new T.BufferAttribute(array,a?.itemSize??3));
 if(base!==mesh.geometry)base.dispose();
 const result=new T.Mesh(geometry,mesh.material);
 result.position.copy(mesh.position);result.quaternion.copy(mesh.quaternion);result.scale.copy(mesh.scale);result.name=mesh.name;
 result.userData={...mesh.userData};return result;
}
export function makeBlenderScene({model,camera,sun,full=true,dusk=false,exposure=1,width=1920,height=1080,floorElevation}){
 if(!model?.root)throw Error('家を読み込んでから書き出してください。');
 const scene=new T.Scene(),root=model.root.clone(true);
 scene.name='住宅3D・完成イメージ';
 const counterpart=object=>root.children[model.root.children.indexOf(object)];
 if(full){
  for(const g of [model.high,model.top,model.lid,...Object.values(model.faces??{})])if(g)counterpart(g).visible=true;
  root.traverse(o=>{if(o.userData.planDoor)o.visible=false;if(o.userData.outerTree||o.userData.exteriorOnly)o.visible=true;});
 }
 if(model.names)counterpart(model.names).visible=false;
 // Never mutate source geometry or materials while preparing an export.
 const materials=new Map(),owned=[];
 const walk=o=>{
  if(!o.visible||o.isSprite||o.userData.housePreviewOnly){o.removeFromParent();return;}
  if(o.isLight)o.userData.houseLightPower=o.intensity;
  if(o.isInstancedMesh){const baked=bake(o);o.parent.add(baked);o.removeFromParent();owned.push(baked.geometry);o=baked;}
  if(o.material){
   const copy=m=>{
    if(!materials.has(m)){
     const c=m.isMeshLambertMaterial?new T.MeshStandardMaterial({color:m.color,emissive:m.emissive,map:m.map,side:m.side,transparent:m.transparent,opacity:m.opacity,roughness:1}):m.clone();c.userData={};
     if(m.userData.houseGlass||(m.transparent&&m.metalness>.5&&m.opacity<.5))c.userData.houseGlass=true;
     materials.set(m,c);
    }
    return materials.get(m);
   };
   o.material=Array.isArray(o.material)?o.material.map(copy):copy(o.material);
   if(o.geometry?.type==='BoxGeometry'||o.isMesh&&o.geometry?.attributes.position.count===36)o.userData.houseBevel=true;
  }
  o.children.slice().forEach(walk);
 };
 root.children.slice().forEach(walk);
 scene.add(root);
 if(sun){const s=sun.clone();s.name='太陽・仮設定';s.userData={...s.userData,houseLightPower:sun.intensity};s.lookAt(sun.target.position);s.target=new T.Object3D();s.target.position.set(0,0,-1);s.add(s.target);scene.add(s);}
 const view=camera.clone();view.name='アプリの視点';view.userData={
  houseWidth:Math.round(width*1920/Math.max(width,height)),houseHeight:Math.round(height*1920/Math.max(width,height)),
  houseDusk:dusk,houseExposure:Math.log2(Math.max(.01,exposure)),
  houseShiftY:camera.view?.enabled?-camera.view.offsetY/camera.view.fullHeight:0
 };
 // Preserve semantic exterior windows rather than guessing from furniture meshes.
 // Values use the viewer's axes; finish.py converts glTF Y-up to Blender Z-up.
 if(model.d.version===2&&model.space?.bounds&&Number.isFinite(floorElevation)){
  const {minX,maxX,minZ,maxZ}=model.space.bounds,t=model.d.thickness;
  const windows=[];
  for(const w of model.d.walls.filter(w=>w.kind==='window')){
   const x=(w.x1+w.x2)/2,z=(w.z1+w.z2)/2,vertical=Math.abs(w.x1-w.x2)<.01;
   const nx=vertical?(x<minX+t?1:x>maxX-t?-1:0):0;
   const nz=!vertical?(z<minZ+t?1:z>maxZ-t?-1:0):0;
   const bottom=.85,top=Math.min(model.d.height-.1,2.32),width=Math.hypot(w.x2-w.x1,w.z2-w.z1);
   if((nx||nz)&&top>bottom&&width>.1)windows.push({x,z,y:floorElevation+(bottom+top)/2,nx,nz,width,height:top-bottom});
  }
  view.userData.houseWindows=JSON.stringify(windows);
 }
 // Model camera, textures, lights and meshes are all embedded into the GLB.
 view.clearViewOffset();scene.add(view);scene.updateMatrixWorld(true);
 return {scene,dispose(){owned.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}};
}
const utf8=new TextEncoder();
function crc32(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^(crc&1?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
// Store ZIP entries without compression. GLB already contains compressed images.
export function blenderZip(files){
 const parts=[],entries=[];let offset=0;
 for(const [name,value] of Object.entries(files)){
  const data=typeof value==='string'?utf8.encode(value):new Uint8Array(value),file=utf8.encode(name),crc=crc32(data);
  const header=new Uint8Array(30+file.length),v=new DataView(header.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);
  v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,file.length,true);header.set(file,30);
  parts.push(header,data);entries.push({file,data,crc,offset});offset+=header.length+data.length;
 }
 const start=offset;
 for(const {file,data,crc,offset:local}of entries){
  const h=new Uint8Array(46+file.length),v=new DataView(h.buffer);
  v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);
  v.setUint32(16,crc,true);v.setUint32(20,data.length,true);v.setUint32(24,data.length,true);v.setUint16(28,file.length,true);v.setUint32(42,local,true);
  h.set(file,46);parts.push(h);offset+=h.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);
 e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,offset-start,true);e.setUint32(16,start,true);parts.push(end);
 return new Blob(parts,{type:'application/zip'});
}
export function setupBlenderExport(getState,onOpen){
 const $=s=>document.querySelector(s),dialog=$('#blenderDialog');
 $('#openBlender').onclick=()=>{onOpen();dialog.showModal();};
 $('#closeBlender').onclick=()=>dialog.close();
 $('#saveBlender').onclick=async()=>{
  const button=$('#saveBlender'),status=$('#blenderStatus');button.disabled=true;
  let prepared;
  try{
   status.textContent='家・家具・素材をまとめています。しばらくお待ちください。';
   await new Promise(resolve=>setTimeout(resolve,30));
   prepared=makeBlenderScene({...getState(),full:$('#blenderWhole').checked});
   const binary=await new GLTFExporter().parseAsync(prepared.scene,{binary:true,onlyVisible:true,maxTextureSize:2048});
   const zip=blenderZip({'house.glb':binary,'finish.py':finishScript,'README.md':guide});
   const url=URL.createObjectURL(zip),link=document.createElement('a');
   link.href=url;link.download='住宅3D_Blender仕上げ.zip';document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),120000);
   status.textContent='ZIPの保存を開始しました。展開し、README.mdの手順でパソコンのBlenderに読み込んでください。';
  }catch(e){console.warn(e);status.textContent='書き出せませんでした。通信・端末の空きメモリを確認し、「現在の表示」で再度お試しください。';}
  finally{prepared?.dispose();button.disabled=false;}
 };
}
