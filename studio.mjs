import {plaster,updateInterior,disposeInterior} from './interior-detail.mjs?v=interior2';
import {setupBlenderExport} from './blender-export.mjs?v=daylight1';
import {setupPhotoStudio} from './photo-studio.mjs?v=photo2';
import {mapMarkup,mapMarker,visitable} from './tour-map.mjs?v=tour1';
import {setupScan} from './scan.mjs?v=video1';
import {batchBoxes,daylight,detailHome,wallFace,updateCutaway,surfaces as M} from './atmosphere.mjs?v=interior2';
import {stage} from './staging.mjs?v=interior2';
import {examplePlan} from './examples.mjs?v=studio1';
import {semanticKinds} from './plan-semantic.mjs?v=20261213-rooms';
import {planSpaces,spaceAt} from './plan-space.mjs?v=20261213-rooms';
import {shareURL,designFromHash} from './share-codec.mjs?v=20261213-rooms';
import {setupDesignLibrary} from './design-library-ui.mjs?v=qa20261228b';
import {setupPlanImport} from './plan-import.mjs?v=qa20261228e';
import {planSolids,planSpawn,planAllowed} from './plan-core.mjs?v=studio1';
import {findWalkRoute} from './route-core.mjs?v=20261207-fixes';
import * as T from 'three';
import {bindJoystick,walkingVector} from './joystick.mjs?v=20261207-fixes';
import {validateDesign,DESIGN_FILE_LIMIT,layoutRooms,slideMove,createDesignHistory,interiorStartRoom} from './house-core.mjs?v=qa20261228b';
import {OrbitControls} from './vendor/OrbitControls.js';
const $=s=>document.querySelector(s);
let renderer;
try{renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:false});}catch(e){$('#loading').style.display='none';$('#error').style.display='block';$('#error').textContent='3D表示にはWebGLが必要です。ChromeやSafariなどで開いてください。';throw e;}
renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<=700?1.65:2));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.95;document.body.prepend(renderer.domElement);
const scene=new T.Scene();scene.background=new T.Color('#e5ebe2');scene.fog=new T.Fog('#e5ebe2',35,100);
const camera=new T.PerspectiveCamera(48,innerWidth/innerHeight,.035,160);const orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;orbit.dampingFactor=.085;orbit.minDistance=5;orbit.maxDistance=38;orbit.maxPolarAngle=Math.PI*.49;
let dirty=true,dusk=false,photoExposure=1,photoLamp=1; const ambient=new T.HemisphereLight(0xffffff,0xb8b19b,1.9);scene.add(ambient);const sun=new T.DirectionalLight(0xfff1d5,2.3);sun.position.set(-9,18,9);sun.castShadow=true;const shadowSize=innerWidth<=700?1024:2048;sun.shadow.mapSize.set(shadowSize,shadowSize);Object.assign(sun.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:1,far:60});sun.shadow.normalBias=.012;scene.add(sun);scene.add(sun.target);
const mat=(c,extra={})=>new T.MeshStandardMaterial({color:c,roughness:.8,...extra});
function texture(type){const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');let seed=35;const rand=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};if(type==='floor'){x.fillStyle='#bd8e63';x.fillRect(0,0,256,256);for(let r=0;r<8;r++){x.fillStyle=r%2?'#c69970':'#b98b63';x.fillRect(0,r*32,256,31);x.strokeStyle='#946d493f';x.beginPath();x.moveTo((r%3)*83,r*32);x.lineTo((r%3)*83,r*32+32);x.stroke();}for(let i=0;i<650;i++){x.strokeStyle=`rgba(90,55,25,${rand()*.1})`;let y=rand()*256;x.beginPath();x.moveTo(rand()*256,y);x.lineTo(rand()*256,y+rand()*2);x.stroke();}}else if(type==='siding'){x.fillStyle='#78815b';x.fillRect(0,0,256,256);for(let i=0;i<8;i++){x.fillStyle='#4d593c';x.fillRect(0,i*32,256,1);x.fillStyle='#a2a97b';x.fillRect(0,i*32+1,256,1);}for(let i=0;i<650;i++){x.fillStyle=`rgba(40,52,27,${rand()*.08})`;x.fillRect(rand()*256,rand()*256,rand()*85,1);}}else{x.fillStyle='#ddcfb4';x.fillRect(0,0,256,256);x.strokeStyle='#b7ac95';x.lineWidth=2;x.strokeRect(1,1,254,254);}const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(type==='floor'?4:1,type==='floor'?4:1);t.anisotropy=8;return t;}
const floorMat=mat('#ffffff',{map:texture('floor')}),green=mat('#ffffff',{map:texture('siding')}),white=mat('#f1eee3'),ivory=mat('#e7dfc8'),wood=mat('#c59b68'),trim=mat('#f4f0e6'),concrete=mat('#aaa99d'),roofmat=mat('#b97d50',{metalness:.35,roughness:.58}),glass=mat('#aac5c7',{transparent:true,opacity:.21,roughness:.16,depthWrite:false}),tile=mat('#ffffff',{map:texture('tile')}),dark=mat('#35483e');
const shell=new T.Group(),upper=new T.Group(),roof=new T.Group(),contents=new T.Group(),labels=new T.Group(),routeGroup=new T.Group();const ceiling=new T.Group();scene.add(shell,upper,roof,contents,labels,ceiling,routeGroup);const solids=[];const F=.565,H=3.12;
function box(w,h,d,x,y,z,m,g=shell,solid=false){const b=new T.Mesh(new T.BoxGeometry(w,h,d),m);b.position.set(x,y,z);b.castShadow=true;b.receiveShadow=true;g.add(b);if(solid)solids.push({x,z,w,d});return b;}
const grid=new T.GridHelper(40,40,0xc2caba,0xcdd4c5);
grid.position.y=-.048;scene.add(grid);
let custom=null;let passWalls=false;let modelRevision=0,modelRead=0;
let navModel=null,miniMapOpen=false;
const designHistory=createDesignHistory();
let preserveSharedHash=false;
let planDialogOpen=false;
let locatedRoom=null;
function updateDesignUI(){
 $('#undoDesign').disabled=!designHistory.canUndo;$('#redoDesign').disabled=!designHistory.canRedo;
 $('#saveDesign').disabled=$('#exportDesign').disabled=!custom;$('#editCurrentPlan').disabled=custom?.d.version!==2;
 $('#designState').textContent=custom?'表示中の案を保存・書き出します。':'現在は最初の家を表示しています。';
 $('#modelNote').textContent=custom?.d.version===2?'家具・外構・屋根・窓の高さ・照明は演出用の仮設定です。歩行中は家具を通り抜けられます。部屋の輪郭で組み直した場合は床・天井もその形になります。出入口の種類・実寸は確認が必要です。階段の段差・屋根形状は自動復元しません。':custom?'入力条件から作成した平屋の概略モデルです。寸法・家具・設備は参考イメージです。':'提供図面をもとにした簡易3Dモデルです。図面で確認できた家具を簡略表示しています。形・寸法・質感は参考です。';
 const summary=$('#areaSummary');summary.replaceChildren();
 if(custom){const total=document.createElement('div');total.textContent=`${custom.d.version===2?'矩形の仮床面積':'概算面積'} ${(custom.d.width*custom.d.depth).toFixed(1)} m²`;summary.append(total);const list=document.createElement('ul');list.id='roomAreas';for(const r of custom.rooms){const item=document.createElement('li');item.textContent=`${r.name}：${((r.x2-r.x1)*(r.z2-r.z1)).toFixed(1)} m²`;list.append(item);}summary.append(list);const note=document.createElement('div');note.textContent='壁厚を差し引く前の参考値です。';summary.append(note);}
}
function clearSharedHash(){if(location.hash.startsWith('#plan=')||location.hash.startsWith('#design='))window.history?.replaceState(null,'',location.pathname+location.search);}
function restoreOriginal(record=true){buildDesign(examplePlan(1),record)}
function restoreHistory(direction){clearSharedHash();const d=designHistory[direction]();if(d){fillDesign(d);buildDesign(d,false);}else restoreOriginal(false);showToast(direction==='undo'?'ひとつ前の案に戻しました':'案をやり直しました');}
function updateCurrentRoom(){let id=roomAt(camera.position.x,camera.position.z);if(custom?.d.version===2&&custom.space.rooms.length&&id&&spaceAt(custom.space,camera.position.x,camera.position.z)<0)id='planBoundary';if(id===locatedRoom)return;locatedRoom=id;const r=(custom?custom.views:roomViews)[id];if(id==='planBoundary')$('#location').textContent='出入口・部屋の境界';else if(r)$('#location').textContent=r.name;else $('#location').textContent='部屋の外・境界';document.querySelectorAll('[data-room]').forEach(b=>b.classList.toggle('active',b.dataset.room===id));}

const originalRoomsHTML=$('.room').innerHTML;
function updateFloorPlanView(m) {
 dirty=true;
 const button = $('#floorPlanToggle');
 const overlay = custom?.floorPlanOverlay;
 button.hidden = !overlay || m !== 'cut';
 if (!overlay) return;
 overlay.visible = m === 'cut' && custom.showFloorPlan;
 button.textContent = custom.showFloorPlan ? '床の原図を隠す' : '床に原図を表示';
 button.setAttribute('aria-pressed', String(custom.showFloorPlan));
}
function attachFloorPlan(canvas) {
 // Freeze the cropped page so subsequent editor changes cannot move the reference.
 const copy = document.createElement('canvas');
 copy.width = canvas.width;
 copy.height = canvas.height;
 copy.getContext('2d').drawImage(canvas, 0, 0);
 const texture = new T.CanvasTexture(copy);
 texture.colorSpace = T.SRGBColorSpace;
 const material = new T.MeshBasicMaterial({map: texture});
 const plane = new T.Mesh(new T.PlaneGeometry(custom.d.width, custom.d.depth), material);
 plane.rotation.x = -Math.PI / 2;
 plane.position.y = F + .004;
 custom.low.add(plane);
 custom.owned.add(material);
 plane.userData.housePreviewOnly=true;
 custom.floorPlanOverlay = plane;
 custom.showFloorPlan = false;
 updateFloorPlanView(mode);
}
$('#floorPlanToggle').onclick = () => {
 if (!custom?.floorPlanOverlay) return;
 custom.showFloorPlan = !custom.showFloorPlan;
 updateFloorPlanView(mode);
};
function mood(){
 if(custom)custom.needsProbe=true;
 daylight(scene,sun,ambient,renderer,mode,dusk);
 if(custom?.fillLight){
  const dim=mode==='inside'&&dusk;
  const furnished=custom.furniture?.visible && custom.furniture.children.length>0;
  custom.fillLight.intensity=dim?(furnished ? .55 : 1.65):1.5;
 }
 renderer.toneMappingExposure*=photoExposure;
 custom?.furniture?.traverse(o=>{if(o.isLight){if(o.userData.photoBase===undefined)o.userData.photoBase=o.intensity;o.intensity=o.userData.photoBase*photoLamp;}});
 if(custom?.fillLight)custom.fillLight.intensity*=photoLamp;
 dirty=true;
 $('#timeOfDay').textContent=dusk?'昼景に戻す':'夕景を見る';
}
T.DefaultLoadingManager.onLoad=()=>mood();
$('#timeOfDay').onclick=()=>{dusk=!dusk;mood()};
function customVisibility(m){
 mood();
 custom?.root.traverse(o=>{if(o.userData.outerTree||o.userData.exteriorOnly)o.visible=m!=='inside';});
 document.body.classList.toggle('facade',m==='outside');
 $('#lighting').hidden=m==='cut'||!custom;
updateFloorPlanView(m);grid.visible=m!=='inside'&&!custom?.furniture;$('#chooseSpace').hidden=true;if(!custom)return;for(const g of [shell,upper,roof,contents,labels,ceiling])g.visible=false;custom.high.visible=m!=='cut';for(const door of custom.outerDoors??[])door.visible=m==='inside';custom.top.visible=m==='outside';custom.lid.visible=m==='inside';custom.names.visible=m==='cut'&&!custom.furniture?.visible;}
function disposeCustom(){disposeInterior(custom);resetRoute();passWalls=false;if(!custom)return;const geometries=new Set(),materials=new Set();custom.root.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])if(custom.owned.has(m))materials.add(m);});geometries.forEach(g=>g.dispose());materials.forEach(m=>{m.map?.dispose();m.dispose();});scene.remove(custom.root);custom=null;}
function buildDesign(input,record=true){const d=validateDesign(input);modelRevision++;if(record&&!preserveSharedHash)clearSharedHash();if(d.version===2)return buildPlanDesign(d,record);disposeCustom();const root=new T.Group(),low=new T.Group(),high=new T.Group(),top=new T.Group(),lid=new T.Group(),names=new T.Group();root.add(low,high,top,lid,names);scene.add(root);const exterior=mat(d.wall),roofColor=mat(d.roofColor);custom={d,root,low,high,top,lid,names,owned:new Set([exterior,roofColor]),solids:[],views:{},...layoutRooms(d)};
 const W=d.width/2,D=d.depth/2,C=d.height;
 const b=(w,h,dep,x,y,z,m=white,g=low)=>box(w,h,dep,x,y,z,m,g);
 b(d.width,.4,d.depth,0,.2,0,concrete);b(d.width,.16,d.depth,0,F-.08,0,floorMat);b(60,.1,60,0,-.12,0,mat('#d9ddd0'));custom.owned.add(low.children.at(-1).material);
 function cw(x1,z1,x2,z2,holes=[],ex=false){const horizontal=Math.abs(x2-x1)>.01,L=Math.hypot(x2-x1,z2-z1);const piece=(a,e,lo,hi)=>{if(e-a<.001||hi-lo<.001)return;const x=x1+(x2-x1)*(a+e)/2/L,z=z1+(z2-z1)*(a+e)/2/L;for(const [l,h,g] of [[lo,Math.min(hi,1.15),low],[Math.max(lo,1.15),hi,high]])if(h>l)b(horizontal?e-a:.12,h-l,horizontal?.12:e-a,x,F+(l+h)/2,z,ex?exterior:white,g);if(lo<1&&hi>.5)custom.solids.push({x,z,w:horizontal?e-a:.12,d:horizontal?.12:e-a});};let start=0;for(const o of holes.sort((a,b)=>a.s-b.s)){piece(start,o.s-o.w/2,0,C);piece(o.s-o.w/2,o.s+o.w/2,0,o.b||0);piece(o.s-o.w/2,o.s+o.w/2,o.t,C);if(o.b){const x=x1+(x2-x1)*o.s/L,z=z1+(z2-z1)*o.s/L; b(horizontal?o.w:.05,o.t-o.b,horizontal?.05:o.w,x,F+(o.t+o.b)/2,z,glass,high);custom.solids.push({x,z,w:horizontal?o.w:.12,d:horizontal?.12:o.w});}start=o.s+o.w/2;}piece(start,L,0,C);}
 const window={s:W,w:1.6,b:.85,t:2.05};const entryOpening={s:W+1.2,w:.95,b:0,t:2.1};cw(-W,-D,W,-D,[custom.sign===1?{...window}:entryOpening],true);cw(-W,D,W,D,[custom.sign===1?entryOpening:{...window}],true);cw(-W,-D,-W,D,[{s:D,w:1.6,b:.85,t:2.05}],true);cw(W,-D,W,D,[{s:D,w:1.6,b:.85,t:2.05}],true);
 const split=custom.split;cw(-W,split,W,split,Array.from({length:d.bedrooms},(_,i)=>({s:(i+.5)*d.width/d.bedrooms,w:1,b:0,t:2.1})));
 for(let i=1;i<d.bedrooms;i++){const x=-W+i*d.width/d.bedrooms;cw(x,Math.min(-D*custom.sign,split),x,Math.max(-D*custom.sign,split));}
 const bath=custom.rooms.find(r=>r.id==='customBath');cw(bath.x2,bath.z1,bath.x2,bath.z2,[{s:1,w:.85,b:0,t:2.1}]);const bz=custom.sign*(D-2);cw(-W,bz,-W+2.3,bz);
 b(d.width,.07,d.depth,0,F+C,0,white,lid);const rb=b(d.width+.6,.12,d.depth+.6,0,F+C+.15+(d.roof==='shed'?.5:0),0,roofColor,top);if(d.roof==='shed'){rb.rotation.x=-Math.atan(1/(d.depth+.6));const infill=b(d.width,d.roof==='shed'?1:0,.12,0,F+C+.5,D,exterior,top);for(const x of [-W,W]){const sh=new T.Shape();sh.moveTo(-D,0);sh.lineTo(D,0);sh.lineTo(D,1);const m=new T.Mesh(new T.ExtrudeGeometry(sh,{depth:.12,bevelEnabled:false}),exterior);m.rotation.y=-Math.PI/2;m.position.set(x,F+C,0);top.add(m);}}
 for(const r of custom.rooms){const x=(r.x1+r.x2)/2,z=(r.z1+r.z2)/2;custom.views[r.id]={p:[x,F+1.58,z],yaw:custom.sign>0?Math.PI:0,name:r.name};if(/^custom\d/.test(r.id)){b(1.1,.4,1.9,x,F+.2,z,wood);b(1.05,.16,1.85,x,F+.48,z,white);}if(r.id==='customLiving'){b(2,.45,.8,x,F+.22,z,ivory);b(1.1,.06,.65,x,F+.65,z-1,wood);}
 const c=document.createElement('canvas');c.width=512;c.height=100;const cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,512,100);cx.fillStyle='#304c3d';cx.font='bold 68px sans-serif';cx.textAlign='center';cx.fillText(r.name,256,65);const tx=new T.CanvasTexture(c);const material=new T.SpriteMaterial({map:tx,depthTest:false});custom.owned.add(material);const sp=new T.Sprite(material);sp.position.set(x,F+1.25,z);sp.scale.set(2.9,.57,1);names.add(sp);}
 $('.room').replaceChildren();for(const [id,r] of Object.entries(custom.views)){const button=document.createElement('button');button.dataset.room=id;button.textContent=r.name;button.onclick=()=>enter(id);$('.room').append(button);}document.querySelector('header h1').textContent=d.name||'新しい家';document.querySelector('header p').textContent=`平屋 ${d.width} × ${d.depth} m · ${d.bedrooms}LDK案`;setMode('cut');const distance=Math.max(d.width,d.depth)*1.4;camera.position.set(-distance,distance,distance);orbit.target.set(0,0,0);fitOverview(true);customVisibility('cut');if(record)designHistory.push(d);updateDesignUI();}
function buildPlanDesign(d,record=true){
 const space=planSpaces(d),spawn=planSpawn(d);if(!spawn)throw Error('室内に立てる床がありません。壁の数・厚さ・寸法を見直してください。');
 disposeCustom();const root=new T.Group(),low=new T.Group(),high=new T.Group(),top=new T.Group(),lid=new T.Group(),names=new T.Group();root.add(low,high,top,lid,names);scene.add(root);
 const wallMaterial=mat(d.wall,{roughness:.92,bumpMap:plaster,bumpScale:.0005}),owned=new Set([wallMaterial]);
 custom={d,space,root,low,high,top,lid,names,owned,wallMaterial,solids:planSolids(d),rooms:[],views:{planWalk:{p:[spawn.x,F+1.58,spawn.z],yaw:0,name:'図面の室内'}}};passWalls=false;
 // Separate upper walls before batching. Garden, ceiling lights and upper
 // partitions stay in high. The four perimeter groups are independent.
 custom.faces={north:new T.Group(),south:new T.Group(),east:new T.Group(),west:new T.Group()};
 root.add(...Object.values(custom.faces));
 const b=(w,h,dep,x,y,z,m,g=low)=>box(w,h,dep,x,y,z,m,g);
 const bounds=space.bounds,fw=bounds.maxX-bounds.minX,fd=bounds.maxZ-bounds.minZ,fx=(bounds.minX+bounds.maxX)/2,fz=(bounds.minZ+bounds.maxZ)/2;
 const outlines=[...new Map((d.roomsReviewed?d.annotations:[]).filter(a=>a.polygon).map(a=>[JSON.stringify(a.polygon),a.polygon])).values()];
 const polygonMesh=(p,y,material,group)=>{const shape=new T.Shape();shape.moveTo((p[0].x-.5)*d.width,-(p[0].y-.5)*d.depth);for(const a of p.slice(1))shape.lineTo((a.x-.5)*d.width,-(a.y-.5)*d.depth);shape.closePath();const mesh=new T.Mesh(new T.ShapeGeometry(shape),material);mesh.rotation.x=-Math.PI/2;mesh.position.y=y;mesh.receiveShadow=true;group.add(mesh);return mesh;};
 if(outlines.length){
  const tatamiFloor = mat('#b8b588');
  owned.add(tatamiFloor);
  const finishes = new Map();
  for (const room of d.annotations) {
   if (!room.polygon) continue;
   const material = {wet: tile, tatami: tatamiFloor}[room.kind];
   if (material) finishes.set(JSON.stringify(room.polygon), material);
  }
  for(const p of outlines)polygonMesh(p,F,finishes.get(JSON.stringify(p)) ?? M.floor,low);
 }else{
  b(fw,.4,fd,fx,.2,fz,concrete);
  // Match the metre-based UV coordinates of the confirmed polygon floors.
  const deck=b(fw,.16,fd,fx,F-.08,fz,M.floor);
  const {position,uv}=deck.geometry.attributes;
  for(let i=0;i<position.count;i++)uv.setXY(i,fx+position.getX(i),-fz-position.getZ(i));
 }
 for(const w of d.walls){const length=Math.hypot(w.x2-w.x1,w.z2-w.z1),x=(w.x1+w.x2)/2,z=(w.z1+w.z2)/2,angle=-Math.atan2(w.z2-w.z1,w.x2-w.x1);
  const face=wallFace(custom,w),upperWall=custom.faces[face]??high;
  const wb=(h,depth,y,m,g)=>{const mesh=b(length,h,depth,x,y,z,m,g);mesh.rotation.y=angle;};
  const piece=(lo,hi)=>{for(const [a,e,g] of [[lo,Math.min(hi,1.15),low],[Math.max(lo,1.15),hi,upperWall]])if(e>a)wb(e-a,d.thickness,F+(a+e)/2,wallMaterial,g);};
  if(w.kind==='door'){
   const doorHeight=Math.min(2.05,d.height-.05);piece(doorHeight,d.height);
   const frame=parent=>{
    const group=new T.Group();group.position.set(x,F,z);group.rotation.y=angle;parent.add(group);return group;
   };
   const bottom=frame(low),above=frame(upperWall);
   for(const side of [-1,1]){
    const offset=side*(length/2-.0225);
    b(.045,1.15,.08,offset,1.15/2,0,M.cedar,bottom);
    b(.045,doorHeight-1.15,.08,offset,(doorHeight+1.15)/2,0,M.cedar,above);
   }
   b(length,.045,.08,0,doorHeight-.0225,0,M.cedar,above);
   const leafDepth=Math.max(.1,length-.09),hinge=-length/2+.055;
   const parts=[
    b(.035,1.15,leafDepth,hinge,1.15/2,leafDepth/2,M.cedar,bottom),
    b(.035,doorHeight-.07-1.15,leafDepth,hinge,(doorHeight-.07+1.15)/2,leafDepth/2,M.cedar,above),
    b(.09,.04,.12,hinge,.994,Math.max(.05,length-.20),M.brass,bottom)
   ];
   // Exterior leaves swing out beyond the slab. Keep them inside the walk view only.
   if(face)for(const part of parts){
    part.userData.planDoor=true;(custom.outerDoors??=[]).push(part);
   }
  }
  else if(w.kind==='window'){const upperHeight=Math.min(2.32,d.height-.1);piece(0,.85);piece(upperHeight,d.height);wb(upperHeight-.85,.04,F+(upperHeight+.85)/2,M.glass,upperWall);
   const frame = new T.Group();
   frame.position.set(x,F,z);
   frame.rotation.y = angle;
   upperWall.add(frame);
   const rail = Math.min(.045, length / 4);
   for (const end of [-1, 1]) b(rail,upperHeight-.85,.065,end*(length-rail)/2,(upperHeight+.85)/2,0,M.sash,frame);
   b(length,rail,.075,0,upperHeight-rail/2,0,M.sash,frame);
   wb(rail,d.thickness+.035,F+.85,M.cedar,low);}
  else piece(0,d.height);
  if(w.kind!=='door')wb(.075,d.thickness+.025,F+.0375,white,low);
 }
 detailHome(custom,F,box,outlines);
 if(outlines.length){const ceiling=white.clone();ceiling.side=T.DoubleSide;owned.add(ceiling);for(const p of outlines)polygonMesh(p,F+d.height,ceiling,lid);}else b(fw,.07,fd,fx,F+d.height,fz,white,lid);
 $('#spaceChoices').replaceChildren();$('.room').replaceChildren();
 const roomName=(r,i)=>{const names=(d.annotations??[]).filter(a=>spaceAt(space,(a.x-.5)*d.width,(a.y-.5)*d.depth)===i).map(a=>a.name);return [...new Set(names)].join('・')||(space.provisional?'部屋候補':'空間')+(i+1);};
 const choices=space.rooms.length?space.rooms.map((r,i)=>({id:i?'planRoom'+i:'planWalk',r,name:roomName(r,i)})):[{id:'planWalk',r:{point:spawn},name:'室内位置を確認'}];
 for(const {id,r,name} of choices){custom.views[id]={p:[r.point.x,F+1.58,r.point.z],yaw:r.yaw??0,name};const button=document.createElement('button');button.dataset.room=id;button.textContent=name+'へ入る';button.onclick=()=>enter(id);$('.room').append(button);const pick=document.createElement('button');pick.textContent=name+'へ入る';pick.onclick=()=>{$('#spaceDialog').close();enter(id);};$('#spaceChoices').append(pick);}
 for(const a of d.annotations??[]){const x=(a.x-.5)*d.width,z=(a.y-.5)*d.depth;const c=document.createElement('canvas');c.width=512;c.height=100;const cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,512,100);cx.fillStyle=semanticKinds[a.kind].color;cx.font='bold 68px sans-serif';cx.textAlign='center';cx.fillText(a.name,256,65);const tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;const material=new T.SpriteMaterial({map:tx,depthTest:false,toneMapped:false});owned.add(material);const sp=new T.Sprite(material);sp.position.set(x,F+1.25,z);sp.scale.set(2.9,.57,1);names.add(sp);const tint=new T.MeshBasicMaterial({color:semanticKinds[a.kind].color,transparent:true,opacity:.055,depthWrite:false});owned.add(tint);if(a.polygon)polygonMesh(a.polygon,F+.008,tint,names);else b((a.right-a.left)*d.width,.008,(a.bottom-a.top)*d.depth,((a.left+a.right)/2-.5)*d.width,F+.008,((a.top+a.bottom)/2-.5)*d.depth,tint,names);}
 custom.furniture=stage(custom,F,box,mat,T);
 for(const group of [low,high,...Object.values(custom.faces),top,custom.furniture])batchBoxes(group);
 if(custom.island){
  const view=custom.views.planWalk;
  const delta=custom.island.position.clone().sub(new T.Vector3(...view.p));
  if(Math.hypot(delta.x,delta.z)>1.55)view.yaw=Math.atan2(-delta.x,-delta.z);
 }else if(custom.seating&&custom.views.planWalk){
  const v=custom.views.planWalk,[x,,z]=v.p;
  const dx=custom.seating.x-x,dz=custom.seating.z-z;
  if(Math.hypot(dx,dz)>1.2)v.yaw=Math.atan2(-dx,-dz);
 }
 custom.assumed=d.name.startsWith('仮寸法・');
 custom.fillLight=new T.PointLight(0xfff8ee,1.5,Math.max(fw,fd)*2,2);custom.fillLight.position.set(spawn.x,F+d.height-.25,spawn.z);root.add(custom.fillLight);
 if(!space.rooms.length)showToast('壁で囲まれた部屋を確認できません。間取りの床を選ぶか、壁と出入口を修正してください。');
 document.querySelector('header h1').textContent=d.name||'図面から作成';document.querySelector('header p').textContent=`図面モデル ${d.width.toFixed(1)} × ${d.depth.toFixed(1)} m`;
 orbit.maxDistance=Math.max(38,Math.max(d.width,d.depth)*3);camera.far=Math.max(160,orbit.maxDistance*3);
 setMode('cut');
 if(record)designHistory.push(d);updateDesignUI();
}
function readDesign(){return validateDesign({version:1,name:$('#designName').value,width:+$('#houseWidth').value,depth:+$('#houseDepth').value,height:+$('#houseHeight').value,bedrooms:+$('#bedrooms').value,ratio:+$('#roomRatio').value,side:$('#roomSide').value,roof:$('#roofType').value,wall:$('#wallColor').value,roofColor:$('#roofColor').value});}
function fillDesign(d){if(d.version===2)return;for(const [id,key] of Object.entries({designName:'name',houseWidth:'width',houseDepth:'depth',houseHeight:'height',bedrooms:'bedrooms',roomRatio:'ratio',roomSide:'side',roofType:'roof',wallColor:'wall',roofColor:'roofColor'}))$('#'+id).value=d[key];}
function downloadDesign(d){const blob=new Blob([JSON.stringify(d,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;const name=String(d.name||'house-design').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').trim().slice(0,40)||'house-design';a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

const roomViews={};
const velocity=new T.Vector2(),lookJoy=new T.Vector2(),padHeld=new Set();
const joystickControllers=[],padResetters=[];
function viewerInputBlocked(){return planDialogOpen||!$('#panel').classList.contains('collapsed')||document.querySelectorAll('dialog[open]').length>0;}
function updateCameraProjection(){camera.clearViewOffset();camera.fov=mode==='inside'?(camera.aspect<.75?75:68):48;camera.updateProjectionMatrix();}
function resetInput(){keys.clear();padHeld.clear();padResetters.forEach(reset=>reset());document.querySelectorAll('[data-key]').forEach(b=>b.classList.remove('pressed'));velocity.set(0,0);lookJoy.set(0,0);joystickControllers.forEach(c=>c.reset());drag=null;}
const REST_PITCH=-.08,MIN_PITCH=-.65,MAX_PITCH=.4;
function verticalLookEnabled(){return $('#verticalLook').checked===true;}
function updateStickLook(dt){yaw-=lookJoy.x*1.65*dt;if(verticalLookEnabled())pitch=T.MathUtils.clamp(pitch-lookJoy.y*.65*dt,MIN_PITCH,MAX_PITCH);}
function resetView(){if(mode!=='inside')return;resetInput();pitch=REST_PITCH;camera.position.y=F+1.58;indoorLook();showToast('視点を正面・少し下向きに戻しました');}


let mode='outside',yaw=0,pitch=0,drag=null,cutStart=null;const keys=new Set();
const planRay=new T.Raycaster(),planPlane=new T.Plane(new T.Vector3(0,1,0),-F),planPoint=new T.Vector3(),planMouse=new T.Vector2();
let routeEnabled=false,routeStart=null,routeComplete=false;
function clearRouteGeometry(){dirty=true;routeGroup.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});routeGroup.clear();}
function resetRoute(){clearRouteGeometry();routeEnabled=false;routeStart=null;routeComplete=false;const button=$('#routeToggle');button.classList.remove('active');button.setAttribute('aria-pressed','false');button.textContent='動線を表示';}
function routeBounds(){return custom?{minX:-custom.d.width/2,maxX:custom.d.width/2,minZ:-custom.d.depth/2,maxZ:custom.d.depth/2}:{minX:-1,maxX:1,minZ:-1,maxZ:1};}
function routeMarker(p,color){const marker=new T.Mesh(new T.CircleGeometry(.13,24),new T.MeshBasicMaterial({color,side:T.DoubleSide,depthTest:false}));marker.rotation.x=-Math.PI/2;marker.position.set(p.x,F+.13,p.z);marker.renderOrder=11;routeGroup.add(marker);}
function drawRoute(start,end){const bounds=routeBounds(),span=Math.max(bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ),path=findWalkRoute(start,end,{...bounds,walkable:allowed,step:Math.max(.2,span/140)});clearRouteGeometry();routeMarker(start,'#2e7d56');if(!path){routeStart=null;routeComplete=false;clearRouteGeometry();showToast('通れる動線が見つかりません。出入口を選び直してください。');return false;}const points=path.map(p=>new T.Vector3(p.x,F+.14,p.z));const curve=new T.CurvePath();for(let i=1;i<points.length;i++)curve.add(new T.LineCurve3(points[i-1],points[i]));const line=new T.Mesh(new T.TubeGeometry(curve,Math.max(16,points.length*8),.045,6,false),new T.MeshBasicMaterial({color:'#e36d24',depthTest:false}));line.renderOrder=10;routeGroup.add(line);routeMarker(end,'#e36d24');routeComplete=true;showToast('動線を表示しました。別の経路は床を2点タップ。');return true;}
function selectRoutePoint(p){dirty=true;if(!allowed(p.x,p.z)){showToast('壁や家具から離れた床を選んでください。');return;}if(!routeStart||routeComplete){routeStart={x:p.x,z:p.z};routeComplete=false;clearRouteGeometry();routeMarker(routeStart,'#2e7d56');showToast('出発点を選びました。行き先の床をタップしてください。');return;}drawRoute(routeStart,{x:p.x,z:p.z});}
$('#routeToggle').onclick=()=>{dirty=true;if(mode!=='cut'){setMode('cut');if(routeEnabled){showToast('動線を表示しました。');return;}}routeEnabled=!routeEnabled;const button=$('#routeToggle');button.classList.toggle('active',routeEnabled);button.setAttribute('aria-pressed',String(routeEnabled));button.textContent=routeEnabled?'動線を隠す':'動線を表示';routeGroup.visible=routeEnabled&&mode==='cut';if(!routeEnabled)return;if(!routeStart){const views=custom?.views||roomViews;const entry=views.customEntry||views.entry,living=views.customLiving||views.living;if(entry&&living&&allowed(entry.p[0],entry.p[2])&&allowed(living.p[0],living.p[2])){routeStart={x:entry.p[0],z:entry.p[2]};if(drawRoute(routeStart,{x:living.p[0],z:living.p[2]}))return;routeStart=null;clearRouteGeometry();}showToast('床を2点タップして動線を指定してください。');}};
function roomAt(x,z){if(custom?.d.version===2){const i=spaceAt(custom.space,x,z),b=custom.space.bounds;return i>=0?(i?'planRoom'+i:'planWalk'):x>b.minX&&x<b.maxX&&z>b.minZ&&z<b.maxZ?'planWalk':null;}if(custom){return custom.rooms.find(r=>x>=r.x1&&x<=r.x2&&z>=r.z1&&z<=r.z2)?.id||null;}return null;}
function enterFromPlan(clientX,clientY){const rect=renderer.domElement.getBoundingClientRect();planMouse.set((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1);planRay.setFromCamera(planMouse,camera);if(planRay.ray.intersectPlane(planPlane,planPoint)){if(routeEnabled){selectRoutePoint(planPoint);return;}const room=roomAt(planPoint.x,planPoint.z);if(room){if(custom?.d.version===2){const insideFloor=Math.abs(planPoint.x)<custom.d.width/2-.12&&Math.abs(planPoint.z)<custom.d.depth/2-.12;if(!(passWalls?insideFloor:allowed(planPoint.x,planPoint.z))){showToast('壁から離れた床をタップしてください。');return;}enter(room);camera.position.x=planPoint.x;camera.position.z=planPoint.z;}else enter(room);}}}
const mobile=()=>matchMedia('(max-width:700px), (max-height:500px) and (orientation:landscape)').matches;
function setPanelOpen(open){resetInput();cutStart=null;$('#panel').classList.toggle('collapsed',!open);$('#togglePanel').setAttribute('aria-expanded',String(open));$('#togglePanel').textContent=open?'閉じる':'メニュー';orbit.enabled=mode!=='inside'&&!viewerInputBlocked();}
const homeDialog=$('#homeDialog');
setupScan($,OrbitControls);
$('#openWalkScan').onclick=async()=>{
 const button=$('#openWalkScan');button.disabled=true;
 try{
   const {openWalk}=await import('./walk.mjs?v=qa20261228h');
   if($('#scanDialog').open)openWalk($,OrbitControls);
 }catch(e){$('#scanStatus').textContent='歩き撮りを開けません。通信を確認し、公開サイトから開いてください。';console.warn(e)}
 finally{button.disabled=false}
};
$('#homeButton').onclick=()=>{if(homeDialog.open)return;resetInput();setPanelOpen(false);planDialogOpen=true;orbit.enabled=false;homeDialog.showModal();};
$('#closeHome').onclick=()=>homeDialog.close();
homeDialog.addEventListener('close',()=>{if(!$('#planDialog').open&&!$('#mapDialog').open&&!$('#spaceDialog').open){planDialogOpen=false;orbit.enabled=mode!=='inside';}});
$('#homePlan').onclick=()=>{homeDialog.close();$('#planDialog').dispatchEvent(new Event('newdrawing'));$('#planFile').click();};
$('#homeBlank').onclick=()=>{homeDialog.close();$('#editor').open=true;setPanelOpen(true);$('#editor').scrollIntoView({block:'start'});$('#editor summary').focus();};
$('#homeView').onclick=()=>{homeDialog.close();$('#axon').click();};
$('#homeWalk').onclick=()=>{homeDialog.close();$('#tour').click();};
$('#homeSaved').onclick=()=>{homeDialog.close();$('#loadDesign').click();};
function closeMobilePanel(){if(mobile()||mode==='inside')setPanelOpen(false);}
function syncPanelForMode(){document.body.classList.toggle('walkMode',mode==='inside');setPanelOpen(false);refreshStudio(mode);}
let toastTimer;function showToast(message){const t=$('#toast');t.textContent=message;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3200);}
function indoorLook(){camera.rotation.order='YXZ';camera.rotation.set(pitch,yaw,0);}
let lastFitFactor=1;
function fitOverview(reset=false){if(mode==='cut'&&custom?.d.version===2){focusPlan(reset);return;}if(mode==='inside'){lastFitFactor=1;return;}const factor=Math.max(1,.78/camera.aspect),ratio=reset?factor:factor/lastFitFactor;camera.position.sub(orbit.target).multiplyScalar(ratio).add(orbit.target);lastFitFactor=factor;const span=custom?Math.max(custom.d.width,custom.d.depth):10;orbit.maxDistance=Math.max(38,span*3)*factor;orbit.update();}
function syncPassWalls(){const button=$('#passWalls');button.hidden=mode!=='inside'||custom?.d.version!==2;$('#walkPlan').hidden=button.hidden;button.setAttribute('aria-pressed',String(passWalls));button.textContent=passWalls?'壁通り抜け：ON':'壁通り抜け：OFF';if(mode==='inside'&&custom?.d.version===2)$('#helpText').textContent=passWalls?'壁を通り抜けて移動できます。通常の歩行に戻すにはOFFにしてください。':'十字キーで歩く／右スティックで回転。別の部屋へは「間取りから移動」も使えます。';if(custom?.wallMaterial){custom.wallMaterial.transparent=false;custom.wallMaterial.opacity=1;custom.wallMaterial.depthWrite=true;custom.wallMaterial.needsUpdate=true;}}
$('#chooseSpace').onclick=openRooms;$('#visitRooms').onclick=openRooms;
$('#miniToggle').onclick=()=>{miniMapOpen=!miniMapOpen;refreshNavigation();updateNavigationPosition();};$('#closeSpaces').onclick=()=>$('#spaceDialog').close();$('#spaceDialog').addEventListener('close',()=>{planDialogOpen=false;orbit.enabled=mode!=='inside';});
$('#walkPlan').onclick=()=>{setMode('cut');if(routeEnabled){resetRoute();routeGroup.visible=false;}showToast('移動したい部屋の、壁から離れた床をタップしてください。');};
function setMode(m){const span=custom?Math.max(custom.d.width,custom.d.depth):10;orbit.maxDistance=Math.max(38,span*3);camera.far=Math.max(160,span*9);scene.fog.near=Math.max(35,span*3);scene.fog.far=Math.max(100,span*7);renderer.shadowMap.needsUpdate=true;mode=m;locatedRoom=null;resetInput();cutStart=null;renderer.domElement.style.cursor=m==='cut'?'pointer':m==='inside'?'crosshair':'grab';orbit.enabled=m!=='inside';roof.visible=m==='outside';ceiling.visible=m==='inside';upper.visible=m!=='cut';labels.visible=m==='cut';routeGroup.visible=m==='cut'&&routeEnabled;$('#routeToggle').style.display='block';$('#routeToggle').textContent=m==='cut'?(routeEnabled?'動線を隠す':'動線を表示'):'動線を見る';$('#routeToggle').setAttribute('aria-label',m==='cut'?'間取りの動線を表示または非表示':'間取り画面に切り替えて動線を見る');$('#movePad').style.display=m==='inside'?'grid':'none';$('#lookControls').style.display=m==='inside'?'block':'none';document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===m));document.querySelectorAll('[data-room]').forEach(b=>b.classList.remove('active'));$('#status').textContent={outside:'EXTERIOR · 外観',cut:'FLOOR PLAN · 間取り',inside:'WALK THROUGH · 室内'}[m];$('#helpTitle').textContent=m==='inside'?'室内を見渡す・歩く':m==='cut'?'屋根を外して、間取りを見る':'家をぐるっと見渡す';$('#helpText').innerHTML=m==='inside'?(mobile()?'左の十字キーで歩く ／ 右スティックか画面ドラッグで回転':'ドラッグ：見回す ／ <span class="key">W A S D</span> または矢印：歩く<br>十字キーと右スティックで、歩きながら見回せます。'):m==='cut'?(mobile()?'動線を表示 → 床を2点タップ ／ ドラッグで回転':'動線を表示 → 床を2点クリック ／ ドラッグで回転'):(mobile()?'1本指で回転 ／ 2本指で拡大・縮小':'左ドラッグ：回転 ／ ホイール：拡大・縮小 ／ 右ドラッグ：平行移動');updateCameraProjection();syncPanelForMode();syncPassWalls();customVisibility(m);if(m==='cut'){camera.position.set(-10,17,14);orbit.target.set(0,0,0);orbit.update();$('#location').textContent='屋根を外した立体間取り';}if(m==='outside'){camera.position.set(-16,10,18);orbit.target.set(0,1.6,.3);orbit.update();$('#location').textContent='南西からの外観';}if(custom&&m!=='inside'){const b=custom.space?.bounds,cx=b?(b.minX+b.maxX)/2:0,cz=b?(b.minZ+b.maxZ)/2:0,distance=(b?Math.max(b.maxX-b.minX,b.maxZ-b.minZ):Math.max(custom.d.width,custom.d.depth))*1.5;camera.position.set(cx-distance,m==='cut'?distance:distance*.65,cz+distance);orbit.target.set(cx,1,cz);orbit.update();}fitOverview(true);
 if(m==='outside'&&custom?.space){
  const {minX,maxX,minZ,maxZ}=custom.space.bounds;
  const e=custom.entry,side=e?.side??1,fromX=e?.axis;
  const dir=new T.Vector3(fromX?side:-.44,.205,fromX?.44:side).normalize();
  const w=maxX-minX,h=maxZ-minZ;
  const projected=Math.abs(dir.z)*w+Math.abs(dir.x)*h;
  const dist=Math.max(span*1.12,projected*1.29/camera.aspect+2,10);
  orbit.target.set((minX+maxX)/2+(e?e.x*.086:0),1.47,(minZ+maxZ)/2+(e?e.z*.086:0));
  camera.position.copy(orbit.target).addScaledVector(dir,dist);
  orbit.update();
 }
}
function enter(id){const r=(custom?custom.views:roomViews)[id];if(!visitable(r,navigationAllowed)){showToast('この部屋に立てる位置がありません。壁と床を確認してください。');return false;}setMode('inside');camera.position.fromArray(r.p);if(custom?.fillLight)custom.fillLight.position.set(r.p[0],F+custom.d.height-.25,r.p[2]);yaw=r.yaw;pitch=REST_PITCH;indoorLook();$('#location').textContent=r.name;document.querySelector(`[data-room="${id}"]`)?.classList.add('active');closeMobilePanel();return true;}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>b.dataset.mode==='inside'?enter(interiorStartRoom(custom)):setMode(b.dataset.mode));document.querySelectorAll('[data-room]').forEach(b=>b.onclick=()=>enter(b.dataset.room));document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{setMode('outside');const p={sw:[-16,10,18],se:[17,10,18],ne:[17,10,-18],nw:[-17,10,-18]}[b.dataset.view];camera.position.fromArray(p);if(custom)camera.position.multiplyScalar(Math.max(custom.d.width,custom.d.depth)/10);fitOverview(true);$('#location').textContent=b.textContent;closeMobilePanel();});$('#reset').onclick=()=>setMode('outside');$('#togglePanel').onclick=()=>setPanelOpen($('#panel').classList.contains('collapsed'));$('#shot').onclick=()=>{renderer.render(scene,camera);const a=document.createElement('a');a.download='house-3d.png';a.href=renderer.domElement.toDataURL('image/png');a.click();};
const shareHouse=async()=>{if(location.protocol==='file:'){showToast('保存版は「モデルを書き出す」で共有してください。');return;}const url=custom?shareURL(location.href,custom.d):location.href.split('#')[0]+'#original';if(url.length>8000){showToast('図面モデルは大きいため「モデルを書き出す」でJSONを共有してください。');return;}try{if(navigator.share){await navigator.share({title:'住まいの3Dビュー',text:'家の外観と室内を見られます。',url});return;}if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);showToast('URLをコピーしました。LINEに貼り付けてください。');return;}window.prompt('このURLをコピーしてLINEに貼り付けてください',url);}catch(e){if(e.name!=='AbortError')window.prompt('このURLをコピーしてLINEに貼り付けてください',url);}};$('#share').onclick=shareHouse;$('#shareQuick').onclick=shareHouse;
$('#homeShare').onclick=()=>{homeDialog.close();shareHouse();};
renderer.domElement.addEventListener('pointerdown',e=>{if(viewerInputBlocked())return;if(mode==='cut')cutStart={x:e.clientX,y:e.clientY,id:e.pointerId};if(mode==='inside'&&!drag){drag={x:e.clientX,y:e.clientY,id:e.pointerId};renderer.domElement.setPointerCapture(e.pointerId);}});renderer.domElement.addEventListener('pointermove',e=>{if(viewerInputBlocked())return;if(mode==='inside'&&drag&&drag.id===e.pointerId){yaw-=(e.clientX-drag.x)*.004;if(verticalLookEnabled())pitch=T.MathUtils.clamp(pitch-(e.clientY-drag.y)*.0025,MIN_PITCH,MAX_PITCH);drag.x=e.clientX;drag.y=e.clientY;indoorLook();}});renderer.domElement.addEventListener('pointerup',e=>{if(viewerInputBlocked()){cutStart=null;drag=null;return;}if(mode==='cut'&&cutStart&&cutStart.id===e.pointerId&&Math.hypot(e.clientX-cutStart.x,e.clientY-cutStart.y)<8)enterFromPlan(e.clientX,e.clientY);if(cutStart?.id===e.pointerId)cutStart=null;if(drag?.id===e.pointerId)drag=null;});renderer.domElement.addEventListener('pointercancel',e=>{if(cutStart?.id===e.pointerId)cutStart=null;if(drag?.id===e.pointerId)drag=null;});renderer.domElement.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId)drag=null;});renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
const viewerGestureSurface='body > canvas,header,.north,.foot,#movePad,#lookControls,#routeToggle,#shareQuick,#togglePanel,#toast';
for(const type of ['contextmenu','selectstart'])document.addEventListener(type,e=>{if(e.target?.closest?.(viewerGestureSurface))e.preventDefault();});
window.addEventListener('keydown',e=>{if(viewerInputBlocked()||e.target.matches('input,select,textarea')||e.target.isContentEditable)return;const key=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key)){if(mode==='inside')e.preventDefault();if(!e.repeat||keys.has(key))keys.add(key);}});window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',resetInput);document.querySelectorAll('[data-key]').forEach(b=>{let pointer=null,started=0;padResetters.push(()=>{const previous=pointer;pointer=null;if(previous!==null&&b.hasPointerCapture?.(previous))b.releasePointerCapture(previous);});const release=(e,tap)=>{if(pointer!==e.pointerId)return;pointer=null;padHeld.delete(b.dataset.key);b.classList.remove('pressed');if(tap&&mode==='inside'&&!viewerInputBlocked()&&performance.now()-started<180){const f=b.dataset.key==='w'?1:b.dataset.key==='s'?-1:0,s=b.dataset.key==='d'?1:b.dataset.key==='a'?-1:0;const p=slideMove(camera.position.x,camera.position.z,(-Math.sin(yaw)*f+Math.cos(yaw)*s)*.25,(-Math.cos(yaw)*f-Math.sin(yaw)*s)*.25,allowed);camera.position.x=p.x;camera.position.z=p.z;}};b.onpointerdown=e=>{if(mode!=='inside'||viewerInputBlocked()||pointer!==null)return;e.preventDefault();pointer=e.pointerId;started=performance.now();padHeld.add(b.dataset.key);b.classList.add('pressed');b.setPointerCapture(e.pointerId);};b.onpointerup=e=>release(e,true);b.onpointercancel=b.onlostpointercapture=e=>release(e,false);});
function allowed(x,z){if(custom?.d.version===2){const b=custom.space.bounds;if(x<=b.minX+.12||x>=b.maxX-.12||z<=b.minZ+.12||z>=b.maxZ-.12)return false;return mode==='inside'&&passWalls?true:planAllowed(custom.d,x,z,custom.solids);}if(custom){if(Math.abs(x)>=custom.d.width/2-.14||Math.abs(z)>=custom.d.depth/2-.14)return false;return !custom.solids.some(s=>Math.abs(x-s.x)<s.w/2+.09&&Math.abs(z-s.z)<s.d/2+.09);}return false;}
// Stop redrawing a still view while preserving input and orbit damping.
const lastPosition=new T.Vector3(),lastRotation=new T.Quaternion();
let inputWasBlocked=false;
let prev=performance.now();function animate(now){requestAnimationFrame(animate);const dt=Math.min((now-prev)/1000,.05);prev=now;const blocked=viewerInputBlocked();if(blocked&&!inputWasBlocked){resetInput();cutStart=null;}inputWasBlocked=blocked;orbit.enabled=mode!=='inside'&&!blocked;joystickControllers.forEach(c=>c.update(dt));if(mode==='inside'&&!blocked){updateStickLook(dt);const keyForward=(keys.has('w')||keys.has('arrowup')?1:0)-(keys.has('s')||keys.has('arrowdown')?1:0),keySide=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0);const padX=Number(padHeld.has('d'))-Number(padHeld.has('a')),padY=Number(padHeld.has('s'))-Number(padHeld.has('w'));const {forward,side}=walkingVector(keyForward,keySide,padX,padY),speed=+$('#walkSpeed').value;const alpha=1-Math.exp(-22*dt);velocity.x+=(( -Math.sin(yaw)*forward+Math.cos(yaw)*side)*speed-velocity.x)*alpha;velocity.y+=((-Math.cos(yaw)*forward-Math.sin(yaw)*side)*speed-velocity.y)*alpha;const next=slideMove(camera.position.x,camera.position.z,velocity.x*dt,velocity.y*dt,allowed);camera.position.x=next.x;camera.position.z=next.z;indoorLook();updateCurrentRoom();}else if(!blocked)orbit.update();
 if(updateInterior(custom,mode,camera.position,scene,renderer))dirty=true;
 if(updateCutaway(custom,mode,camera.position,orbit.target))renderer.shadowMap.needsUpdate=true;
 const dir=new T.Vector3();camera.getWorldDirection(dir);$('#compass').style.transform=`rotate(${Math.atan2(dir.x,-dir.z)}rad)`;if(dirty||renderer.shadowMap.needsUpdate||!lastPosition.equals(camera.position)||!lastRotation.equals(camera.quaternion)){
 dirty=false;renderer.render(scene,camera);updateNavigationPosition();
 lastPosition.copy(camera.position);lastRotation.copy(camera.quaternion);
}}setMode('outside');$('#loading').style.display='none';requestAnimationFrame(animate);window.addEventListener('resize',()=>{dirty=true;camera.aspect=innerWidth/innerHeight;updateCameraProjection();renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<=700?1.65:2));renderer.setSize(innerWidth,innerHeight);fitOverview(false);});
// Exposed read-only diagnostic snapshot for local verification.
window.houseViewerState=()=>({mode,meshes:scene.children.length,roof:roof.visible,upper:upper.visible,position:camera.position.toArray(),webgl:!!renderer.getContext()});

$('#designForm').onsubmit=e=>{e.preventDefault();try{buildDesign(readDesign());showToast('新しい家を作成しました');}catch(err){showToast(err.message);}};
$('#exportDesign').onclick=()=>{try{if(custom)downloadDesign(custom.d);}catch(e){showToast(e.message);}};
$('#importDesign').onchange=async e=>{
 const input=e.target,read=++modelRead,revision=modelRevision;let building=false;
 try{
  const file=input.files[0];if(!file)return;
  if(file.size>DESIGN_FILE_LIMIT)throw Error('モデルファイルは2MB以内を選んでください。');
  const text=await file.text();if(read!==modelRead||revision!==modelRevision)return;
  const d=validateDesign(JSON.parse(text));building=true;fillDesign(d);buildDesign(d);showToast('モデルを読み込みました');
 }catch(err){if(read===modelRead&&(building||revision===modelRevision))showToast('モデルファイルを読み込めませんでした。JSONの形式と内容を確認してください。');}
 finally{if(read===modelRead)input.value='';}
};
$('#originalHouse').onclick=()=>{if(location.protocol==='file:')restoreOriginal();else location.assign('./?classic=1')};
$('#undoDesign').onclick=()=>{if(designHistory.canUndo)restoreHistory('undo');};
$('#redoDesign').onclick=()=>{if(designHistory.canRedo)restoreHistory('redo');};
$('#designForm').addEventListener('input',()=>{$('#designState').textContent='条件を変更中です。「この条件で3Dを作る」で反映します。';});
$('#walkSpeed').addEventListener('input',()=>{$('#walkSpeedValue').textContent=`${Number($('#walkSpeed').value).toFixed(1)} m/秒`;});
updateDesignUI();

joystickControllers.push(
 bindJoystick($('#lookJoystick'),$('#lookKnob'),(x,y)=>lookJoy.set(x,y),()=>mode==='inside'&&!viewerInputBlocked(),{reach:.29,centered:true,horizontalOnly:()=>!verticalLookEnabled()})
);
$('#levelView').onclick=resetView;$('#passWalls').onclick=()=>{if(mode!=='inside'||custom?.d.version!==2)return;passWalls=!passWalls;if(!passWalls&&!planAllowed(custom.d,camera.position.x,camera.position.z,custom.solids)){const p=planSpawn(custom.d);if(p){camera.position.x=p.x;camera.position.z=p.z;}}resetInput();syncPassWalls();showToast(passWalls?'壁を通り抜けて移動できます。出入口の位置は図面編集で指定できます。':'壁の衝突判定を有効にしました。');};
$('#verticalLook').onchange=()=>{resetInput();if(!verticalLookEnabled())pitch=REST_PITCH;if(mode==='inside')indoorLook();};
$('#turnAround').onclick=()=>{if(mode!=='inside')return;resetInput();yaw+=Math.PI;pitch=REST_PITCH;indoorLook();};
document.addEventListener('visibilitychange',()=>{if(document.hidden)resetInput();});

function readSharedLocation(initial=false){
 const hash=location.hash;if(hash==='#original'&&!planDialogOpen){restoreOriginal(false);return;}if(hash&&!hash.startsWith('#design=')&&!hash.startsWith('#plan='))return;
 if(initial&&!hash)return;
 if(planDialogOpen){window.history?.replaceState(null,'',shareURL(location.href,custom?.d));showToast('編集中の画面を閉じてから、共有リンクを開き直してください。表示中の案と編集内容は保持しています。');return;}
 try{const d=designFromHash(hash);if(d){fillDesign(d);preserveSharedHash=true;buildDesign(d);}else restoreOriginal();}
 catch(e){window.history?.replaceState(null,'',shareURL(location.href,custom?.d));showToast('共有モデルを読み込めませんでした。元の模型を表示しています。');}
 finally{preserveSharedHash=false;}
}
window.addEventListener('hashchange',()=>readSharedLocation());
readSharedLocation(true);

setupPlanImport({getDesign:()=>custom?.d,onBuild:(d,{automatic=false,floorPlan=null,inferredOpenings=0}={})=>{buildDesign(d);if(floorPlan)attachFloorPlan(floorPlan);showToast(custom.assumed?'仮寸法です。平面図から原図と全幅を確認できます。':inferredOpenings ? '建具を'+inferredOpenings+'か所仮表示しました。窓・引戸の種類を原図と照合してください。' : automatic?'概略3Dを自動生成しました。メニューから壁線・実寸を確認できます。':'図面から3Dモデルを更新しました');},onOpen:()=>{planDialogOpen=true;resetInput();orbit.enabled=false;},onClose:()=>{planDialogOpen=false;resetInput();orbit.enabled=mode!=='inside';}});

setupDesignLibrary({getDesign:()=>custom?.d,onLoad:d=>{fillDesign(d);buildDesign(d);},onDownload:downloadDesign,notify:showToast,onOpen:()=>{planDialogOpen=true;resetInput();orbit.enabled=false;},onClose:()=>{planDialogOpen=false;resetInput();orbit.enabled=mode!=='inside';}});
function refreshStudio(m){
 refreshNavigation(m);
 const hasPlan=custom?.d.version===2;
 $('#otherView').hidden=m!=='inside'||!custom?.island||!custom?.seating||!custom.furniture?.visible;
 $('#mapView').hidden=!hasPlan;
 $('#furnish').hidden=!custom?.furniture?.children.length;
 $('#furnish').textContent=custom?.furniture?.visible?'仮家具 ON':'仮家具 OFF';
 for(const [id,key] of [['axon','cut'],['tour','inside'],['facade','outside']])$('#'+id).setAttribute('aria-pressed',String(m===key));
}
function navigationAllowed(x,z){
 if(!custom)return false;
 if(custom.d.version===2){
  const b=custom.space.bounds;
  return x>b.minX+.12&&x<b.maxX-.12&&z>b.minZ+.12&&z<b.maxZ-.12&&planAllowed(custom.d,x,z,custom.solids);
 }
 return allowed(x,z);
}
function refreshNavigation(m=mode){
 $('#tourNav').hidden=!custom;
 $('#miniToggle').hidden=m!=='inside';
 $('#miniPanel').hidden=m!=='inside'||!miniMapOpen;
 $('#miniToggle').setAttribute('aria-expanded',String(m==='inside'&&miniMapOpen));
 if(!custom)return;
 if(navModel!==custom){
  navModel=custom;
  const markup=mapMarkup(custom.d,custom.solids,custom.views,navigationAllowed);
  $('#miniWalls').innerHTML=markup;$('#roomMap').innerHTML=markup;
 }
}
function updateNavigationPosition(){
 if(!custom||mode!=='inside')return;
 const marker=mapMarker(custom.d,camera.position.x,camera.position.z,yaw);
 $('#miniPointer').setAttribute('transform',`translate(${marker.x} ${marker.y}) rotate(${marker.angle})`);
 const id=roomAt(camera.position.x,camera.position.z);
 const onBoundary=custom.d.version===2&&spaceAt(custom.space,camera.position.x,camera.position.z)<0;
 const name=onBoundary?'出入口・部屋の境界':custom.views[id]?.name||'部屋の外・境界';
 $('#miniLocation').textContent=name;
 $('#miniMap').setAttribute('aria-label',`現在地：${name}。赤い矢印は向きを示します。`);
}
function openRooms(){
 if(!custom)return;
 resetInput();planDialogOpen=true;orbit.enabled=false;setPanelOpen(false);
 refreshNavigation();
 $('#spaceDialog h2').textContent='部屋を選んで移動';
 $('#spaceDialog p').textContent='番号を見比べて、移動先を選んでください。部屋名・範囲は図面でご確認ください。';
 $('#spaceChoices').replaceChildren();
 const current=mode==='inside'&&(custom.d.version!==2||spaceAt(custom.space,camera.position.x,camera.position.z)>=0)?roomAt(camera.position.x,camera.position.z):null;
 for(const [i,[id,r]] of Object.entries(custom.views).entries()){
  const button=document.createElement('button');button.dataset.navRoom=id;
  button.disabled=!visitable(r,navigationAllowed);
  button.textContent=`${i+1}　${r.name}${button.disabled?'（移動位置なし）':''}`;
  if(id===current)button.setAttribute('aria-current','location');
  button.onclick=()=>{if(enter(id))$('#spaceDialog').close();};
  $('#spaceChoices').append(button);
 }
 $('#spaceDialog').showModal();
}
// Fit the perimeter, including the upper windows, between the controls.
function focusPlan(reset){
 const {minX,maxX,minZ,maxZ}=custom.space.bounds;
 const bar=$('#studio').getBoundingClientRect().top;
 const bottom=bar>0?bar-10:innerHeight-(innerHeight<=500&&innerWidth>innerHeight?64:136);
 const top=Math.min(innerHeight*.24,camera.aspect<.85?175:innerHeight<=500?48:65);
 const halfHeight=Math.max(50,(bottom-top)/2);
 const halfWidth=innerWidth*.46;
 const shift=innerHeight/2-(top+bottom)/2;
 camera.setViewOffset(innerWidth,innerHeight,0,shift,innerWidth,innerHeight);
 const direction=new T.Vector3(.195,.77,.56).normalize();
 const right=new T.Vector3().crossVectors(camera.up,direction).normalize();
 const up=new T.Vector3().crossVectors(direction,right);
 const focal=innerHeight/(2*Math.tan(camera.fov*Math.PI/360));
 const center=new T.Vector3((minX+maxX)/2,1.03,(minZ+maxZ)/2);
 let distance=orbit.minDistance;
 for(const x of [minX,maxX])for(const z of [minZ,maxZ])for(const y of [-.08,F+custom.d.height]){
  const p=new T.Vector3(x,y,z).sub(center);
  const extent=Math.max(Math.abs(p.dot(right))/halfWidth,Math.abs(p.dot(up))/halfHeight);
  distance=Math.max(distance,p.dot(direction)+focal*extent);
 }
 orbit.maxDistance=Math.max(38,distance*1.65);
 camera.far=Math.max(160,orbit.maxDistance*3);
 camera.updateProjectionMatrix();
 scene.fog.near=Math.max(35,distance*1.5);scene.fog.far=Math.max(100,distance*3);
 if(reset||!custom.fitDistance){
  orbit.target.copy(center);
  camera.position.copy(center).addScaledVector(direction,distance);
 }else{
  // Resizing should retain a manually rotated, panned or zoomed view.
  camera.position.sub(orbit.target).multiplyScalar(distance/custom.fitDistance).add(orbit.target);
 }
 custom.fitDistance=distance;
 orbit.update();
}
$('#axon').onclick=()=>setMode('cut');
$('#tour').onclick=()=>{
 if(!enter(interiorStartRoom(custom)))return;
 if(custom?.island&&custom.furniture.visible){
  composedView(true);
 }else if(custom?.seating&&custom.furniture.visible){pitch=-.2;indoorLook()}
};
function composedView(kitchen){
 if(mode!=='inside'||!custom?.furniture?.visible)return;
 const target=kitchen?custom.island?.position:custom.seating;
 if(!target)return;
 const [x,y,z]=custom.views.planWalk.p;
 // Keep the viewpoint in the same room and on the accessible side of walls.
 const aim=target.clone().sub(new T.Vector3(x,F,z)).normalize();
 const move=aim.clone().multiplyScalar(kitchen?-.38:-1.45);
 if(kitchen)move.add(new T.Vector3(aim.z,0,-aim.x).multiplyScalar(camera.aspect<.75?.44:1.04));
 camera.position.set(x,y,z);
 for(let j=1;j<=15;j++){
  const u=x+move.x*j/15,v=z+move.z*j/15;
  if(!allowed(u,v)||spaceAt(custom.space,u,v)!==spaceAt(custom.space,x,z))break;
  camera.position.set(u,y,v);
 }
 yaw=Math.atan2(camera.position.x-target.x,camera.position.z-target.z);
 pitch=kitchen?-.129:-.205;indoorLook();
 $('#otherView').textContent=kitchen?'リビング':'キッチン';
}
$('#otherView').onclick=()=>composedView($('#otherView').textContent==='キッチン');
$('#facade').onclick=()=>setMode('outside');
$('#furnish').onclick=()=>{
 const group=custom?.furniture;if(!group)return;
 group.visible=!group.visible;custom.names.visible=mode==='cut'&&!group.visible;
 mood();
 refreshStudio(mode);
};
$('#pick').onclick=()=>$('#singleImage').click();
$('#singleImage').onchange=e=>{
 const file=e.target.files[0];if(!file)return;
 e.target.value='';
 $('#planDialog').dispatchEvent(new CustomEvent('instantplan',{detail:file}));
};
let sheetLayer=0;
function paintSheet(){
 const {d}=custom,c=$('#drawing'),g=c.getContext('2d');
 const scale=1600/Math.max(d.width,d.depth);
 c.width=Math.round(d.width*scale)+64;c.height=Math.round(d.depth*scale)+64;
 const X=x=>32+(x+d.width/2)*scale,Z=z=>32+(z+d.depth/2)*scale;
 g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
 if(sheetLayer&&custom.floorPlanOverlay){
  g.drawImage(custom.floorPlanOverlay.material.map.image,32,32,c.width-64,c.height-64);
  if(sheetLayer===2)return;
 }
 if(!sheetLayer)for(const a of d.annotations??[]){
  if(!a.polygon)continue;
  g.beginPath();for(const p of a.polygon)g.lineTo(32+p.x*d.width*scale,32+p.y*d.depth*scale);
  g.closePath();g.fillStyle=a.kind==='wet'?'#d8edef':'#f2ece0';g.fill();
 }
 for(const w of d.walls){
  g.strokeStyle={wall:'#183c36',door:'#dc6121',window:'#238cb0'}[w.kind];
  g.lineWidth=Math.max(5,d.thickness*scale);g.lineCap='butt';
  g.beginPath();g.moveTo(X(w.x1),Z(w.z1));g.lineTo(X(w.x2),Z(w.z2));g.stroke();
 }
 if(!sheetLayer)for(const a of d.annotations??[]){
  g.fillStyle='#233831';g.textAlign='center';g.textBaseline='middle';
  g.font='bold 48px sans-serif';g.fillText(a.name,32+a.x*d.width*scale,32+a.y*d.depth*scale,Math.max(65,(a.right-a.left)*d.width*scale*.82))
 }
}
$('#mapView').onclick=()=>{
 if(custom?.d.version!==2)return;
 const d=custom.d;
 sheetLayer=0;$('#underlay').hidden=!custom.floorPlanOverlay;
 $('#underlay').textContent='重ねる';$('#drawing').style.width='100%';$('#enlarge').textContent='拡大';
 $('#measure').textContent=d.width.toFixed(2)+' × '+d.depth.toFixed(2)+' m　ドア '+d.walls.filter(w=>w.kind==='door').length+'か所　'+(custom.assumed?'仮寸法です。全幅を実寸に合わせてください。':'寸法と開口位置を原図でご確認ください。');
 paintSheet();resetInput();planDialogOpen=true;orbit.enabled=false;$('#mapDialog').showModal();
};
$('#underlay').onclick=()=>{
 sheetLayer=(sheetLayer+1)%3;$('#underlay').textContent=['重ねる','原図のみ','平面図'][sheetLayer];paintSheet()
};
$('#enlarge').onclick=()=>{
 const big=$('#drawing').style.width==='100%';$('#drawing').style.width=big?'230%':'100%';$('#enlarge').textContent=big?'全体':'拡大';
};
$('#closeMap').onclick=()=>$('#mapDialog').close();
$('#mapDialog').onclose=()=>{if(!$('#planDialog').open){planDialogOpen=false;orbit.enabled=mode!=='inside'}};
$('#revise').onclick=()=>{$('#mapDialog').close();$('#openPlanImport').click();if(custom?.floorPlanOverlay)$('#fixBar').scrollIntoView({block:'start'})};
$('#sampleOne').onclick=()=>buildDesign(examplePlan(1));
$('#sampleTwo').onclick=()=>buildDesign(examplePlan(2));
if(!custom){
 buildDesign(examplePlan(1));
 const launch=new URLSearchParams(location.search);
 dusk=launch.get('time')==='dusk';
 if(launch.get('view')==='kitchen')$('#tour').click();
 if(launch.get('view')==='garden')$('#facade').click();
 if(!location.hash&&(!launch.has('view')||['scan','walk'].includes(launch.get('view')))){
   $('#homeButton').click();
   if(launch.has('view'))$('#homeScan').click();
   if(launch.get('view')==='walk')$('#openWalkScan').click();
 }
}

setupPhotoStudio({
 renderer,scene,camera,notify:showToast,
 open:()=>{resetInput();setPanelOpen(false);},
 adjust:(exposure,lamp)=>{photoExposure=exposure;photoLamp=lamp;mood();},
 reset:()=>{photoExposure=photoLamp=1;mood();}
});

setupBlenderExport(()=>({model:custom,camera,sun,dusk,exposure:photoExposure,width:innerWidth,height:innerHeight,floorElevation:F}),()=>{resetInput();setPanelOpen(false);});
