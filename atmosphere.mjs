import * as T from 'three';

// Material maps are hosted alongside the viewer, including in the offline build.
const loader=new T.TextureLoader();
function tex(url,repeat=1){
 const t=loader.load(url);
 t.wrapS=t.wrapT=T.RepeatWrapping;
 t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
 t.repeat.set(repeat,repeat);return t;
}
const sky=tex('./materials/sky.webp'),woodland=tex('./materials/garden.webp');
woodland.mapping=T.EquirectangularReflectionMapping;
sky.mapping=T.EquirectangularReflectionMapping;
const oak=tex('./materials/oak.webp',.48);
const wood=tex('./materials/walnut.webp');
const lawn=tex('./materials/lawn.webp',32);
function finish(color,extra){return new T.MeshStandardMaterial({color,roughness:.72,...extra})}
export const surfaces={
 floor:finish('#ffe9d7',{map:oak,roughness:.48,bumpMap:oak,bumpScale:.0008}),
 cedar:finish('#ffdab1',{map:wood,roughness:.53}),
 sash:finish('#292929',{metalness:.45,roughness:.38}),
 base:finish('#8d8880'),cap:finish('#3e4142',{metalness:.28}),
 brass:finish('#c0985f',{metalness:.7,roughness:.33}),
 milk:finish('#eee9dd'),glass:finish('#93afb7',{metalness:.12,roughness:.12,transparent:true,opacity:.24,depthWrite:false,envMapIntensity:2.3}),
 grass:finish('#77a77d',{map:lawn}),bark:finish('#504538'),
 lamp:finish('#fff4cf',{emissive:0xffb75d,emissiveIntensity:3}),
 curtain:finish('#dccaba',{side:T.DoubleSide})
};
surfaces.glass.userData.houseGlass=true;
const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
const ctx=canvas.getContext('2d'),grad=ctx.createRadialGradient(64,64,0,64,64,64);
for(const [r,a] of [[0,1],[.35,.69],[.68,.21],[1,0]])grad.addColorStop(r,'rgba(255,255,255,'+a+')');
ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
const halo=new T.CanvasTexture(canvas);
const soft=(color,opacity,add=false)=>new T.MeshBasicMaterial({map:halo,transparent:true,depthWrite:false,opacity,color,blending:add?T.AdditiveBlending:T.NormalBlending});
const shade=soft('#1b110a',.68),pool=soft('#ffba63',.46,true);
export function shadow(parent,x,y,z,w,h,light=false){
 const p=new T.Mesh(new T.PlaneGeometry(w,h),light?pool:shade);
 p.userData.housePreviewOnly=true;p.rotation.x=-Math.PI/2;p.position.set(x,y,z);parent.add(p);return p;
}
// Match the horizon to distant haze so the edge of the finite lawn
// never cuts a line across the sky when orbiting the model.
function skyGradient(dusk){
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
 const context=canvas.getContext('2d'),g=context.createLinearGradient(0,0,0,256);
 for(const [y,color] of (dusk?
  [[0,'#121729'],[.365,'#303d5b'],[.446,'#686785'],[.478,'#b48d86'],[.51,'#464956'],[.528,'#384051']]:
  [[0,'#4a7ca2'],[.394,'#87adc9'],[.475,'#d8dcd4'],[.528,'#c1ccbe']])){
  g.addColorStop(y,color);
 }
 context.fillStyle=g;context.fillRect(0,0,512,256);
 const texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;texture.mapping=T.EquirectangularReflectionMapping;return texture;
}
const daylightSky=skyGradient(false),duskSky=skyGradient(true);
// A shared indoor reflection map. Three prefilters this once, without
// capturing the house or rendering a second pass for every frame.
function roomReflection(){
 const c=document.createElement('canvas');c.width=512;c.height=256;
 const g=c.getContext('2d'),wash=g.createLinearGradient(0,0,0,256);
 for(const [t,color] of [[0,'#f9ecdc'],[.35,'#b9ada1'],[.68,'#887567'],[1,'#624e42']])wash.addColorStop(t,color);
 g.fillStyle=wash;g.fillRect(0,0,512,256);
 for(const x of [40,72,272,304,336]){
  g.fillStyle='#fffaf1';g.fillRect(x,86,28,65);
 }
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
 map.mapping=T.EquirectangularReflectionMapping;return map;
}
const roomMap=roomReflection();
export function daylight(scene,sun,ambient,renderer,m,dusk){
 const cut=m==='cut',dim=dusk&&!cut,inside=m==='inside',evening=inside&&dim;
 const ready=sky.image?.width;
 pool.opacity=dim?.53:.155;
 scene.fog.color.set(dim?'#384051':'#c1ccbe');
 scene.backgroundRotation.y=m==='inside'?1.5:-.88;
 scene.background=cut?new T.Color('#edeae4'):m==='inside'&&woodland.image?.width?woodland:dim?duskSky:daylightSky;
 scene.backgroundIntensity=m==='outside'?1:dim?.235:.79;
 scene.environment=inside?roomMap:ready?sky:null;
 scene.environmentIntensity=inside?(evening?.095:.42):cut?.32:dim?.28:.38;
 ambient.color.set(dim?'#a5bafa':'#fff8ee');
 ambient.groundColor.set(dim?'#e4b1a0':'#dbc6b9');
 ambient.intensity=evening?.20:cut?1.53:inside?.48:dim?.83:1.08;
 sun.color.set(dim?'#ffd0a2':'#ffedcf');sun.intensity=evening?.15:cut?2.05:dim?.56:2.55;
 sun.position.set(-10,cut?18:dim?5:9,8);
 renderer.toneMappingExposure=evening?.88:cut?.94:inside?1.05:dim?1.08:.99;
 renderer.shadowMap.needsUpdate=true;
}
// Use the same boundary test for the wall, glazing, trim and exterior details.
// Uncertain interior or diagonal lines stay low in the overview.
export function wallFace({space,d},w){
 const {minX,maxX,minZ,maxZ}=space.bounds;
 const x=(w.x1+w.x2)/2,z=(w.z1+w.z2)/2,t=d.thickness;
 if(Math.abs(w.x1-w.x2)<.01)return x<minX+t?'west':x>maxX-t?'east':null;
 if(Math.abs(w.z1-w.z2)<.01)return z<minZ+t?'north':z>maxZ-t?'south':null;
 return null;
}

const switchAngle=Math.sin(12*Math.PI/180);
export function updateCutaway(model,mode,eye,target){
 if(!model?.faces)return false;
 const cut=mode==='cut',flat=cut&&model.showFloorPlan;
 const x=eye.x-target.x,z=eye.z-target.z,len=Math.hypot(x,z);
 // Use the orbit direction so panning does not swap sides. Keep the last
 // pair near a quadrant boundary and directly overhead.
 if(cut&&!flat&&len>.001){
  if(!model.nearX||Math.abs(x)>switchAngle*len)model.nearX=x<0?'west':'east';
  if(!model.nearZ||Math.abs(z)>switchAngle*len)model.nearZ=z<0?'north':'south';
 }
 let changed=false;
 for(const key in model.faces){
  const group=model.faces[key];
  const visible=!cut||(!flat&&key!==(model.nearX||'east')&&key!==(model.nearZ||'south'));
  if(group.visible!==visible){group.visible=visible;changed=true;}
 }
 return changed;
}

// Soft contact at baseboards, ceilings and perpendicular returns. All strips
// sit on the wall faces, so they cannot extend past a concave floor boundary.
// One vertex-colour mesh, no full-screen pass or per-wall textures.
const seamMaterial=new T.MeshBasicMaterial({
 color:0x211812,transparent:true,depthWrite:false,vertexColors:true,
 side:T.DoubleSide,toneMapped:false,forceSinglePass:true
});
function seamShade({d,lid},F){
 const vertices=[],colors=[],indices=[],H=d.height,r=d.thickness/2;
 const solid=d.walls.filter(w=>w.kind!=='door');
 for(const w of d.walls){
  const dx=w.x2-w.x1,dz=w.z2-w.z1,L=Math.hypot(dx,dz);
  if(L<.01)continue;
  const u=dx/L,v=dz/L;
  // A corner is a perpendicular join, not a break within a straight wall.
  const corners=[];
  if(w.kind==='wall')for(const other of solid){
   const a=other.x2-other.x1,b=other.z2-other.z1;
   if(Math.abs(a*u+b*v)>.02*Math.hypot(a,b))continue;
   for(const [x,z] of [[other.x1,other.z1],[other.x2,other.z2]]){
    const along=(x-w.x1)*u+(z-w.z1)*v;
    if(Math.abs((x-w.x1)*v-(z-w.z1)*u)>r+.015||along< -r||along>L+r)continue;
    const side=Math.sign((other.z1+other.z2-2*z)*u-(other.x1+other.x2-2*x)*v);
    if(!corners.some(c=>c.side===side&&Math.abs(c.along-along)<.01))corners.push({along,side});
   }
  }
  for(const side of [-1,1]){
   function strip(x,y,across,up,fadeX,fadeY,alpha){
    if(across+up<.01)return;
    for(const t of [0,.15,.45,1]){
     const n=vertices.length/3;
     for(const k of [0,1]){
      const dist=x+k*across+fadeX*t,offset=side*(r+.002);
      vertices.push(w.x1+u*dist-v*offset,F+y+k*up+fadeY*t,w.z1+v*dist+u*offset);
      colors.push(1,1,1,alpha*(1-t)**2);
     }
     if(t>0)indices.push(n-2,n-1,n,n,n-1,n+1);
    }
   }
   strip(0,.074,L,0,0,.26,.23);
   strip(0,H,L,0,0,w.kind==="window"?-Math.min(.32,H-Math.min(2.32,H-.1)):-.32,.19);
   for(const c of corners)if(c.side===side)for(const sign of [-1,1]){
    const x=c.along+sign*r;
    if(x>0&&x<L)strip(x,.075,0,H-.075,sign*Math.min(.29,sign>0?L-x:x),0,.25);
   }
  }
 }
 if(!indices.length)return;
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,4));g.setIndex(indices);
 const mesh=new T.Mesh(g,seamMaterial);mesh.name='Wall seams';mesh.userData.housePreviewOnly=true;lid.add(mesh);
}

export function detailHome(model,F,box,polys){
 const {d,low,high,lid,top,space,root}=model,M=surfaces,H=d.height;
 seamShade(model,F);
 const {minX,maxX,minZ,maxZ}=space.bounds;
 const cx=(minX+maxX)/2,cz=(minZ+maxZ)/2,W=maxX-minX,D=maxZ-minZ;
 const b=(g,w,h,l,x,y,z,m)=>box(w,h,l,x,y,z,m,g);
 const deck=(p,y,h,m,g)=>{
  const shape=new T.Shape(p.map(a=>new T.Vector2((a.x-.5)*d.width,(.5-a.y)*d.depth)));
  const item=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false}),m);
  item.rotation.x=-Math.PI/2;item.position.y=y;item.receiveShadow=item.castShadow=true;g.add(item);
 };
 for(const p of polys)deck(p,-.08,F+.075,M.base,low);
 const area=polys.reduce((sum,p)=>sum+Math.abs(p.reduce((v,a,i)=>{const u=p[(i+1)%p.length];return v+a.x*u.y-u.x*a.y},0))*.5*d.width*d.depth,0);
 if(!polys.length||Math.abs(area-W*D)<.05*W*D){
  b(top,W+.82,.085,D+.82,cx,F+H+.04,cz,M.cedar);
  b(top,W+.92,.19,D+.92,cx,F+H+.17,cz,M.cap);
  b(top,W+.94,.048,D+.94,cx,F+H+.27,cz,M.sash);
  b(top,W+.65,.026,D+.65,cx,F+H+.3,cz,M.base);
 }else for(const p of polys)deck(p,F+H,.2,M.cap,top);
 const garden=new T.Group();garden.userData.exteriorOnly=true;high.add(garden);
 const grass=b(garden,140,.1,140,cx,-.12,cz,M.grass);grass.castShadow=false;
 shadow(garden,cx,-.064,cz,W*1.85,D*1.9);
 const entryFace=wallFaceForDoor();
 function wallFaceForDoor(){
  for(const wall of d.walls)if(wall.kind==='door'){
   const face=wallFace(model,wall);
   if(face)return face;
  }
 }
 const frontage=entryFace??(W>=D?'south':'east');
 const secondary=W>=D?(frontage==='south'?'north':'south'):(frontage==='east'?'west':'east');
 let entry=null;
 for(const w of d.walls){
  const x=(w.x1+w.x2)/2,z=(w.z1+w.z2)/2,L=Math.hypot(w.x1-w.x2,w.z1-w.z2);
  const face=wallFace(model,w);
  if(!face)continue;
  const axis=Number(face==='east'||face==='west'),side=face==='west'||face==='north'?-1:1;
  const line=new T.Group();line.position.set(x,F,z);line.rotation.y=axis?Math.PI/2*side:side>0?0:Math.PI;
  // Entry steps and path belong with the garden, never in the cutaway.
  (w.kind==='door'?high:model.faces[face]).add(line);
  const at=(...args)=>b(line,...args);
  const out=d.thickness/2;
  if(w.kind==='window'){
   if(L>1.23)at(.044,Math.min(H-.1,2.32)-.85,.105,0,(Math.min(H-.1,2.32)+.85)/2,0,M.sash);
   at(L+.05,.042,d.thickness+.13,0,.82,0,M.sash);
   if(L>1.3){
    at(L+.28,.035,.035,0,H-.09,-out-.115,M.sash);
    for(const sign of [-1,1]){
     const g=new T.PlaneGeometry(.28,H-.18,32,3),p=g.attributes.position;
     for(let i=0;i<p.count;i++)p.setZ(i,.046*Math.sin(88*p.getX(i)));
     g.computeVertexNormals();
     const panel=new T.Mesh(g,M.curtain);panel.position.set(sign*(L/2-.04),H/2,-out-.12);panel.receiveShadow=true;line.add(panel);
    }
   }
  }
  if(w.kind==='wall'&&L>.56&&(face===frontage||face===secondary)){
   const accent=L>2.2||L<1.1;
   if(accent){
    at(L,H,.034,0,H/2,out+.021,M.cedar);
    const n=Math.min(125,Math.ceil(L/.117));
    for(let j=0;j<n;j++)at(.028,H,.046,(j+.5)*L/n-L/2,H/2,out+.047,M.cedar);
   }
   if(L>1.18){
    at(.14,.32,.16,0,1.73,out+.145,M.sash);
    for(const sign of [-1,1]){
     at(.12,.032,.126,0,1.73+sign*.155,out+.15,M.lamp);
     const glow=shadow(line,0,1.73+sign*.37,out+.075,.94,1.3,true);glow.rotation.x=0;
    }
   }
  }
  if(w.kind==='door'){
   const entryPanel=new T.Group();entryPanel.position.copy(line.position);entryPanel.rotation.copy(line.rotation);top.add(entryPanel);
   b(entryPanel,L+.13,Math.min(H,2.06),.04,0,Math.min(H,2.06)/2,out+.028,M.cedar);
   b(entryPanel,.035,.76,.06,L*.33,1.08,out+.075,M.brass);
   if(entry)continue;
   entry={axis,side,x,z};
   at(L+1.38,.14,1.17,0,Math.min(H-.1,2.27),.57,M.sash);
   at(L+1.28,.036,1.1,0,Math.min(H-.1,2.27)-.08,.57,M.cedar);
   for(let i=0;i<4;i++){
    const h=(F+.06)*(4-i)/4;
    at(L+1.2+i*.14,h,.86+i*.42,0,h/2-F-.07,.43+i*.21,M.base);
    at(L+1.22+i*.14,.035,.38,0,h-F-.075,.68+i*.42,M.milk);
   }
   for(let i=0;i<13;i++)at(1.65,.065,.67,0,-F-.067,2.52+i*.74,M.base);
   for(const s of [-1,1])for(let i=0;i<4;i++){
    const v=2.73+i*2.55;
    at(.106,.41,.106,s*1.03,-F+.14,v,M.sash);
    at(.094,.108,.094,s*1.03,-F+.39,v,M.lamp);
    at(.126,.03,.126,s*1.03,-F+.46,v,M.sash);
    shadow(line,s*1.03,-F-.023,v,1.9,1.7,true);
   }
   const light=new T.PointLight(0xffbb76,4,4);light.position.set(0,1.91,.8);line.add(light);
  }
 }
 model.entry=entry;
 // Gentle pools at ceiling height and under each light fitting.
 for(const r of space.rooms.slice(0,9)){
  const {x,z}=r.point;
  const bulb=new T.Mesh(new T.CylinderGeometry(.095,.095,.018,16),M.lamp);
  bulb.position.set(x,F+H-.022,z);high.add(bulb);
  const g=shadow(lid,x,F+H-.046,z,2.7,2.7,true);g.rotation.x=Math.PI/2;
 }
 plantGarden(garden,box,minX,maxX,minZ,maxZ,entry);
}
const foliage=new T.MeshLambertMaterial({side:T.DoubleSide});
// A folded blade with a tapered tip. Reuse the same eight triangles per leaf
// as the old octahedron, with smooth normals instead of flat facets.
function leafShape(){
 const shape=new T.BufferGeometry();
 shape.setAttribute('position',new T.Float32BufferAttribute([
  0,-1,0, -.64,-.45,.12, 0,-.45,.48, .64,-.45,.12,
  -.78,.18,.14, 0,.18,.52, .78,.18,.14, 0,1,-.6
 ],3));
 shape.setIndex([0,2,1,0,3,2,1,2,4,4,2,5,2,3,5,5,3,6,4,5,7,5,6,7]);
 shape.computeVertexNormals();return shape;
}
function plantGarden(g,box,x1,x2,z1,z2,entry){
 let seed=164;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 const cards=[],tmp=new T.Object3D(),colors=[],trunks=[],shades=[];
 function instance(geometry,material,matrices){
  if(!matrices.length){geometry.dispose();return}
  const mesh=new T.InstancedMesh(geometry,material,matrices.length);
  if(material===surfaces.bark)mesh.userData.outerTree=true;
  matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
  g.add(mesh);
 }
 function groundShadow(x,z,size){
  const plane=new T.Object3D();plane.position.set(x,-.06,z);
  plane.rotation.x=-Math.PI/2;plane.scale.set(size,size,1);
  plane.updateMatrix();shades.push(plane.matrix);
 }
 function bush(x,y,z,r,h,n){
  for(let j=0;j<n;j++){
   const a=rand()*6.28,u=Math.sqrt(rand()),v=Math.sqrt(1-u*u);
   tmp.position.set(x+Math.sin(a)*u*r,y+v*h*(.48+rand()*.57),z+Math.cos(a)*u*r);
   tmp.rotation.set(rand()*1.9,a,rand()*1.9-1);
   const s=.09+r*.104;
   tmp.scale.set(s*(.67+rand()*.5),s*(1+rand()),s*.48);
   tmp.updateMatrix();cards.push(tmp.matrix.clone());
   colors.push(new T.Color().setHSL(.19+rand()*.08,.23+rand()*.36,.035+v*.08+rand()*.095));
  }
 }
 for(let i=0;i<4;i++){
  const along=i<2,edge=[z1,z2,x1,x2][i],sign=i%2?1:-1;
  const pt=(u,off)=>along?[u,edge+off*sign]:[edge+off*sign,u];
  const start=along?x1:z1,len=(along?x2:z2)-start;
  for(let j=0;j<Math.min(32,len/.58);j++){
   const u=start+j*.58;
   if(entry&&entry.axis===Number(!along)&&sign===entry.side&&Math.abs(u-(along?entry.x:entry.z))<1.9)continue;
   const [x,z]=pt(u,.68+rand()*.28);
   bush(x,-.05,z,.4+rand()*.23,.25+rand()*.55,58);
   groundShadow(x,z,1.8);
  }
  for(let j=0;j<7;j++){
   const u=start-4+rand()*(len+8);
   if(i===1&&u>x1-2&&u<x2+2)continue;
   if(i===2&&u>z2-2)continue;
   if(entry&&entry.axis===Number(!along)&&sign===entry.side&&Math.abs(u-(along?entry.x:entry.z))<2)continue;
   const [x,z]=pt(u,4+rand()*5);
   const height=3.9+rand()*4.4;
   const trunk=new T.Object3D();trunk.scale.set(1,height,1);
   trunk.position.set(x,height/2-.1,z);trunk.updateMatrix();trunks.push(trunk.matrix);
   for(let k=0;k<5;k++){
    const a=k*2.4,xx=Math.sin(a)*1.25,zz=Math.cos(a)*1.25,y=height-.85+rand()*1.56;
    const v=new T.Vector3(xx,y-height*.52,zz);
    const branch=new T.Object3D();branch.scale.set(.45,v.length(),.45);
    branch.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.clone().normalize());
    branch.position.set(x+xx*.5,height*.52+v.y*.5,z+zz*.5);branch.updateMatrix();trunks.push(branch.matrix);
    bush(x+xx,y-.51,z+zz,1.36,1.6,135);
   }
   groundShadow(x,z,6);
  }
 }
 for(let i=0;i<36;i++){
  const u=x1-18+rand()*(x2-x1+36);
  const h=1.82+rand()*4.6;
  bush(u,-.17,z1-6-rand()*4,2.97,h,132);
 }
 instance(new T.CylinderGeometry(.054,.16,1,8),surfaces.bark,trunks);
 instance(new T.PlaneGeometry(),shade,shades);
 const leaves=new T.InstancedMesh(leafShape(),foliage,cards.length);
 cards.forEach((m,i)=>{leaves.setMatrixAt(i,m);leaves.setColorAt(i,colors[i])});
 leaves.userData.outerTree=true;leaves.receiveShadow=true;g.add(leaves);
}


// Batch static cuboids by visibility group. Detailed bevels, lights, glass,
// editable overlays and door leaves retain their individual geometry.
export function batchBoxes(parent){
 const bins=new Map();
 parent.updateWorldMatrix(true,true);
 const back=parent.matrixWorld.clone().invert();
 parent.traverse(item=>{
  const geo=item.geometry;
  if(!item.isMesh||item.isInstancedMesh||geo.type!=='BoxGeometry'||
     geo.parameters.widthSegments>1||item.material.transparent||item.userData.planDoor)return;
  if(!bins.has(item.material))bins.set(item.material,[]);
  bins.get(item.material).push(item);
 });
 for(const [m,list] of bins){
  if(list.length<4)continue;
  const inst=new T.InstancedMesh(new T.BoxGeometry(),m,list.length);
  list.forEach((obj,i)=>{
   const {width,height,depth}=obj.geometry.parameters;
   inst.setMatrixAt(i,back.clone().multiply(obj.matrixWorld).scale(new T.Vector3(width,height,depth)));
   obj.removeFromParent();obj.geometry.dispose();
  });
  inst.receiveShadow=inst.castShadow=true;parent.add(inst);
 }
}
