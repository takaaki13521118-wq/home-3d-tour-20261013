import * as T from 'three';

// Small shared surface maps, generated locally without remote services.
function surface(kind){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
 const ctx=canvas.getContext('2d');
 if(!ctx.createImageData)return null;
 const image=ctx.createImageData(256,256);
 let seed=91;
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  seed=(seed*16807)%2147483647;
  const grain=seed/2147483647;
  const a=kind==='cloth'?165+48*Math.sin(x*Math.PI/2)*Math.cos(y*Math.PI/2)+grain*20:
   kind==='plaster'?180+grain*40:
   224+Math.sin(x*.037+2*Math.sin(y*.023))*8+grain*5;
  const i=(y*256+x)*4;image.data[i]=image.data[i+1]=image.data[i+2]=a;image.data[i+3]=255;
 }
 ctx.putImageData(image,0,0);
 const texture=new T.CanvasTexture(canvas);texture.wrapS=texture.wrapT=T.RepeatWrapping;
 texture.anisotropy=4;return texture;
}
export const cloth=surface('cloth'),plaster=surface('plaster'),stoneMap=surface('stone');
if(plaster)plaster.repeat.set(5,5);

// One nearby indoor lamp casts real shadows. Static rooms reuse the map.
export function updateInterior(model,mode,eye,scene,renderer){
 if(!model)return false;
 let changed=false;
 const lamps=[];
 model.furniture?.updateWorldMatrix(true,true);
 model.furniture?.traverse(o=>{if(o.userData.roomShadow)lamps.push(o);});
 const sorted=lamps.map(o=>({o,d:o.getWorldPosition(new T.Vector3()).distanceToSquared(eye)})).sort((a,b)=>a.d-b.d);
 const next=mode==='inside'&&model.furniture?.visible?sorted[0]?.o:null;
 if(model.shadowLamp!==next){
  if(model.shadowLamp)model.shadowLamp.castShadow=false;
  if(next){next.castShadow=true;next.shadow.mapSize.set(512,512);next.shadow.camera.near=.08;next.shadow.camera.far=6;next.shadow.normalBias=.008;next.shadow.bias=-.0002;next.shadow.needsUpdate=true;}
  model.shadowLamp=next;model.needsProbe=true;renderer.shadowMap.needsUpdate=true;changed=true;
 }
 if(mode!=='inside'||!model.needsProbe||!renderer.getRenderTarget)return changed;
 model.needsProbe=false;
 // Sample the actual room so glass, taps and tables reflect their surroundings.
 // One small shared local probe is refreshed on entry or lighting changes.
 try{
  if(!model.probe){
   const target=new T.WebGLCubeRenderTarget(128,{type:T.HalfFloatType});
   const camera=new T.CubeCamera(.06,80,target);
   model.probe={target,camera,pmrem:new T.PMREMGenerator(renderer)};
  }
  const p=model.probe;
  p.camera.position.copy(eye);
  p.camera.update(renderer,scene);
  const reflection=p.pmrem.fromCubemap(p.target.texture);
  model.probe.reflection?.dispose();model.probe.reflection=reflection;
  scene.environment=reflection.texture;scene.environmentIntensity=.7;
  changed=true;
 }catch(e){
  // Retain the normal environment on devices that cannot allocate this probe.
  console.warn('室内の反射は標準表示を使用します。',e);
 }
 return changed;
}
export function disposeInterior(model){
 const p=model?.probe;
 if(p){p.target.dispose();p.pmrem.dispose();p.reflection?.dispose();}
}
