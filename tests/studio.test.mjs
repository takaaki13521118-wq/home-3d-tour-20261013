import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

// Exercise the current entry and its real geometry/material/furniture modules.
// DOM, WebGL, texture loading and the import dialog are doubles. This is not
// browser rendering, actual file upload, or floor-plan recognition validation.
const root=fileURLToPath(new URL('../',import.meta.url));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'house-studio-test-'));
class Element {
 constructor(){this.handlers={};this.style={};this.dataset={};this.children=[];this.value='1.6';this.textContent='';this.innerHTML='';this.checked=false;this.hidden=false;this.attributes={};const c=new Set();this.classList={add:x=>c.add(x),remove:x=>c.delete(x),contains:x=>c.has(x),toggle:(x,on)=>{on=on??!c.has(x);on?c.add(x):c.delete(x);return on;}};}
 addEventListener(k,f){this.handlers[k]=f;}
 setAttribute(k,v){this.attributes[k]=v;}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=items;}
 showModal(){this.open=true;}
 close(){this.open=false;this.handlers.close?.();this.onclose?.();}
 click(){this.clicks=(this.clicks??0)+1;return this.onclick?.();}
 focus(){this.focused=true;}
 scrollIntoView(){}
 dispatchEvent(event){this.handlers[event.type]?.(event);}
 setPointerCapture(){}
 querySelectorAll(){return [];}
 getBoundingClientRect(){return {left:0,top:0,width:1000,height:700};}
 getContext(){return {fillRect(){},beginPath(){},roundRect(){},fill(){},fillText(){},stroke(){},strokeRect(){},moveTo(){},lineTo(){},closePath(){},drawImage(){},createRadialGradient(){return {addColorStop(){}};},createLinearGradient(){return {addColorStop(){}};}};}
}
const elements=new Map();
const $=s=>{if(!elements.has(s))elements.set(s,new Element());return elements.get(s);};
const modes=['outside','cut','inside'].map(mode=>Object.assign(new Element(),{dataset:{mode}}));
const pads=['w','a','s','d'].map(key=>Object.assign(new Element(),{dataset:{key}}));
const events={},stored=new Map();
globalThis.document={querySelector:$,querySelectorAll:s=>s==='[data-mode]'?modes:s==='[data-key]'?pads:s==='[data-room]'?$('.room').children:s==='dialog[open]'?[...elements.entries()].filter(([key,el])=>key.endsWith('Dialog')&&el.open).map(([,el])=>el):[],createElement:()=>new Element(),body:{prepend(){},classList:{toggle(){}}},addEventListener(){}};
globalThis.window={addEventListener:(n,f)=>events[n]=f,history:{replaceState(_a,_b,url){location.href=new URL(url,location.href).href;location.hash=new URL(location.href).hash;}}};
globalThis.location={href:'https://example.test/',hash:'',pathname:'/',search:'',protocol:'https:'};
globalThis.localStorage={getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)};
globalThis.innerWidth=1000;globalThis.innerHeight=700;globalThis.devicePixelRatio=1;
globalThis.matchMedia=()=>({matches:false});globalThis.requestAnimationFrame=()=>{};
globalThis.StudioTestElement=Element;
try {
 const three=pathToFileURL(path.join(root,'vendor/three.module.js')).href;
 await fs.writeFile(path.join(temp,'three-test.mjs'),`export * from ${JSON.stringify(three)};
 import {Texture} from ${JSON.stringify(three)};
 export class TextureLoader {load(){return new Texture();}}
 export class WebGLRenderer {constructor(){this.domElement=new globalThis.StudioTestElement();this.shadowMap={};this.renders=0;}setPixelRatio(){}setSize(){}render(){this.renders++;this.shadowMap.needsUpdate=false;}getContext(){return {};}}
 `);
 await fs.writeFile(path.join(temp,'GLTFExporter.mjs'),(await fs.readFile(path.join(root,'vendor/GLTFExporter.js'),'utf8')).replace("from 'three'","from './three-test.mjs'"));
 for(const name of await fs.readdir(root)){
  if(!name.endsWith('.mjs'))continue;
  let code=await fs.readFile(path.join(root,name),'utf8');
  code=code.replace(/from ['"]three['"]/g,"from './three-test.mjs'");
  code=code.replace('./vendor/GLTFExporter.js','./GLTFExporter.mjs');
  if(name==='studio.mjs'){
   code=code.replace(/import \{OrbitControls\} from '[^']+';/,"class OrbitControls{constructor(){this.target=new T.Vector3()}update(){}}");
   code=code.replace(/import \{setupPlanImport\} from '[^']+';/,'const setupPlanImport=options=>{globalThis.studioImportHooks=options;$("#planDialog").addEventListener("newdrawing",()=>{options.onOpen();$("#planDialog").showModal()});$("#planDialog").addEventListener("close",options.onClose);};');
   code+='\nexport {$,custom,camera,mode,renderer,buildDesign,allowed,enter,shareURL,designFromHash,animate,prev,keys,padHeld,lookJoy,planDialogOpen,orbit,REST_PITCH,pitch,yaw};';
  }
  await fs.writeFile(path.join(temp,name),code);
 }
 const app=await import(pathToFileURL(path.join(temp,'studio.mjs')).href);
 const {examplePlan}=await import(pathToFileURL(path.join(temp,'examples.mjs')).href);
 const geometry=d=>JSON.parse(JSON.stringify(d));
 assert.equal(app.custom.d.name,examplePlan(1).name);
 assert.equal(app.mode,'cut');
 assert.ok(app.custom.island&&app.custom.seating,'sample A has kitchen and seating');
 // Geometric review only: no structural, fire, stair or fall-safety judgement.
 // Exclude decorative shadows and test solid furniture against doorway openings.
 const {Box3,Vector3,Mesh,BoxGeometry}=await import(three);
 function furnitureDoorHits(model){
  model.root.updateMatrixWorld(true);
  const doors=model.d.walls.filter(w=>w.kind==='door'),hits=[];
  model.furniture.traverse(o=>{
   if(!o.isMesh||o.userData.housePreviewOnly)return;
   const bounds=new Box3().setFromObject(o);
   if(bounds.max.y<.645||bounds.min.y>2.615)return;
   for(const [i,w]of doors.entries()){
    const gate=new Box3(new Vector3(Math.min(w.x1,w.x2)-.025,.645,Math.min(w.z1,w.z2)-.025),new Vector3(Math.max(w.x1,w.x2)+.025,2.615,Math.max(w.z1,w.z2)+.025));
    if(bounds.intersectsBox(gate))hits.push(i);
   }
  });
  return hits;
 }
 for(const id of ['sampleOne','sampleTwo']){
  $('#'+id).click();
  assert.deepEqual(furnitureDoorHits(app.custom),[],id+' furniture does not overlap door openings');
  const w=app.custom.d.walls.find(w=>w.kind==='door');
  const obstacle=new Mesh(new BoxGeometry(.3,1,.3));
  obstacle.position.set((w.x1+w.x2)/2,1.1,(w.z1+w.z2)/2);app.custom.furniture.add(obstacle);
  assert.ok(furnitureDoorHits(app.custom).length,'review detects a deliberately blocked opening');
  obstacle.removeFromParent();obstacle.geometry.dispose();obstacle.material.dispose();
 }
 $('#sampleOne').click();
 const {updateInterior}=await import(pathToFileURL(path.join(temp,'interior-detail.mjs')).href);
 assert.doesNotThrow(()=>updateInterior({},'inside',app.camera.position,{},app.renderer),'old designs without furnishings stay usable');
 updateInterior(app.custom,'inside',app.camera.position,{},app.renderer);
 assert.ok(app.custom.shadowLamp?.castShadow,'one local lamp casts real shadows');
 const selected=app.custom.shadowLamp;
 updateInterior(app.custom,'outside',app.camera.position,{},app.renderer);
 assert.equal(selected.castShadow,false,'outside view disables indoor shadow map');
 const original=geometry(app.custom.d);
 const walls=app.custom.solids;
 assert.equal($('#homeDialog').open,true,'starts on the home dashboard');
 $('#homeScan').click();
 assert.equal($('#scanDialog').open,true);
 $('#scanClose').click();
 assert.equal($('#scanDialog').open,false);
 assert.equal($('#homeDialog').open,true,'returning from scan keeps the dashboard open');
 assert.deepEqual(geometry(app.custom.d),original,'scan does not replace the active plan');
 assert.equal(app.planDialogOpen,true,'movement pauses while the home screen is open');
 $('#homePlan').click();
 assert.equal($('#homeDialog').open,false);
 assert.equal($('#planDialog').open,true,'3D generation opens the drawing importer');
 assert.equal($('#planFile').clicks,1,'the home import action opens the file chooser');
 assert.deepEqual(geometry(app.custom.d),original,'cancelling file choice must preserve the displayed house');
 $('#planDialog').close();
 $('#homeButton').click();
 $('#homeBlank').click();
 assert.equal($('#editor').open,true,'the second home action opens the manual house form');
 assert.equal($('#panel').classList.contains('collapsed'),false);
 $('#togglePanel').click();
 $('#tour').click();
 assert.equal(app.mode,'inside');
 assert.ok(app.allowed(app.camera.position.x,app.camera.position.z));

 // Rotation must use the same portrait field of view as entering a room there.
 const rotatedPosition=app.camera.position.toArray(),rotatedLook=app.camera.quaternion.toArray();
 globalThis.innerWidth=390;globalThis.innerHeight=744;events.resize();
 assert.equal(app.camera.fov,75);
 assert.deepEqual(app.camera.position.toArray(),rotatedPosition);
 assert.deepEqual(app.camera.quaternion.toArray(),rotatedLook);
 globalThis.innerWidth=1000;globalThis.innerHeight=700;events.resize();
 assert.equal(app.camera.fov,68);
 assert.deepEqual(app.camera.position.toArray(),rotatedPosition);
 assert.deepEqual(app.camera.quaternion.toArray(),rotatedLook);
 // Uncommon interruption: a held movement key must stop when opening settings.
 const pausedPosition=app.camera.position.toArray();
 app.keys.add('w');
 $('#togglePanel').click();
 app.animate(app.prev+50);
 assert.deepEqual(app.camera.position.toArray(),pausedPosition,'opening the menu must stop held movement');
 const keyDown=(repeat=false)=>events.keydown({key:'w',repeat,target:{matches:()=>false},preventDefault(){}});
 const pointer={pointerId:1,preventDefault(){}};
 keyDown();pads[0].onpointerdown(pointer);
 assert.equal(app.keys.size,0,'keys behind an open menu are ignored');
 assert.equal(app.padHeld.size,0,'touch controls behind an open menu are ignored');
 $('#togglePanel').click();
 app.animate(app.prev+50);
 assert.deepEqual(app.camera.position.toArray(),pausedPosition,'closing the menu must not resume stale movement');
 keyDown(true);app.animate(app.prev+50);
 assert.deepEqual(app.camera.position.toArray(),pausedPosition,'a held key repeat is not a fresh press after interruption');
 keyDown();app.animate(app.prev+50);events.keyup({key:'w'});
 assert.notDeepEqual(app.camera.position.toArray(),pausedPosition,'fresh movement works after closing settings');
 app.enter('planWalk');
 pads[0].onpointerdown(pointer);
 assert.equal(app.padHeld.size,1);
 $('#togglePanel').click();$('#togglePanel').click();
 const afterCancel=app.camera.position.toArray();
 pads[0].onpointerup(pointer);
 assert.deepEqual(app.camera.position.toArray(),afterCancel,'releasing an interrupted touch must not trigger a short-step tap');
 pads[0].onpointerdown({...pointer,pointerId:2});
 assert.equal(app.padHeld.size,1,'a new finger can start after the previous gesture was reset');
 events.blur();pads[0].onpointerup({...pointer,pointerId:2});
 assert.deepEqual(app.camera.position.toArray(),afterCancel,'returning from app switch must not trigger a delayed tap');
 // A dialog owned by a different feature must also suspend the house viewer.
 app.keys.add('w');$('#scanDialog').showModal();
 assert.equal(app.planDialogOpen,false,'scan does not depend on the plan importer flag');
 app.animate(app.prev+50);keyDown();
 assert.equal(app.keys.size,0);
 assert.equal(app.orbit.enabled,false);
 assert.deepEqual(app.camera.position.toArray(),afterCancel);
 $('#scanClose').click();app.animate(app.prev+50);
 assert.deepEqual(app.camera.position.toArray(),afterCancel);
 // Closing a lower dialog must not enable controls under the remaining dialog.
 $('#homeButton').click();$('#homeScan').click();$('#homeDialog').close();
 keyDown();app.animate(app.prev+50);
 assert.equal(app.keys.size,0);assert.equal(app.orbit.enabled,false);
 $('#scanClose').click();


 // Room navigation pauses held input, uses the current model, and refuses wall targets.
 app.keys.add('w');
 $('#visitRooms').click();
 assert.equal($('#spaceDialog').open,true);
 assert.equal(app.planDialogOpen,true);
 assert.equal(app.keys.size,0);
 assert.equal($('#spaceChoices').children.length,Object.keys(app.custom.views).length);
 const destination=$('#spaceChoices').children.find(b=>!b.disabled&&b.dataset.navRoom!=='planWalk');
 assert.ok(destination);
 destination.click();
 assert.equal($('#spaceDialog').open,false);
 assert.equal(app.planDialogOpen,false);
 assert.deepEqual(app.camera.position.toArray(),app.custom.views[destination.dataset.navRoom].p);
 assert.ok(app.allowed(app.camera.position.x,app.camera.position.z));
 $('#miniToggle').click();
 assert.equal($('#miniPanel').hidden,false);
 assert.equal($('#miniToggle').attributes['aria-expanded'],'true');
 assert.match($('#miniPointer').attributes.transform,/translate/);
 assert.ok(!$('#miniPointer').attributes.transform.includes('NaN'));
 assert.ok($('#miniLocation').textContent.length);
 $('#axon').click();
 assert.equal($('#miniPanel').hidden,true);
 $('#tour').click();
 assert.equal($('#miniPanel').hidden,false,'map preference survives mode changes');
 const positionBefore=app.camera.position.toArray();
 const savedPoint=app.custom.views.planWalk.p;
 app.custom.views.planWalk.p=[1000,2,1000];
 assert.equal(app.enter('planWalk'),false,'invalid targets do not change mode or position');
 assert.deepEqual(app.camera.position.toArray(),positionBefore);
 const wall=app.custom.d.walls.find(w=>w.kind==='wall');
 app.custom.views.planWalk.p=[(wall.x1+wall.x2)/2,2,(wall.z1+wall.z2)/2];
 assert.equal(app.enter('planWalk'),false,'wall center cannot be a visit target');
 assert.deepEqual(app.camera.position.toArray(),positionBefore);
 app.custom.views.planWalk.p=savedPoint;
 $('#miniToggle').click();
 assert.equal($('#otherView').hidden,false);
 $('#otherView').click();
 assert.ok(app.allowed(app.camera.position.x,app.camera.position.z),'composed view stays in walkable space');
 $('#furnish').click();
 assert.equal(app.custom.furniture.visible,false);
 assert.equal($('#otherView').hidden,true,'hidden furniture must not offer furniture viewpoints');
 const hiddenView=app.camera.position.clone();
 $('#otherView').click();
 assert.deepEqual(app.camera.position.toArray(),hiddenView.toArray(),'stale viewpoint action cannot move to hidden furniture');
 assert.equal(app.custom.solids,walls,'decorative furniture does not replace collision geometry');
 assert.deepEqual(geometry(app.custom.d),original,'furniture toggle must not rewrite the plan');
 $('#furnish').click();
 assert.equal($('#otherView').hidden,false);

 const sunBefore=app.renderer.toneMappingExposure;
 $('#timeOfDay').click();
 assert.notEqual(app.renderer.toneMappingExposure,sunBefore);
 app.animate(app.prev+16);
 const draws=app.renderer.renders;
 app.animate(app.prev+16);
 assert.equal(app.renderer.renders,draws,'stationary scene does not continuously redraw');
 app.lookJoy.set(1,0);app.padHeld.add('w');
 $('#facade').click();
 assert.equal(app.mode,'outside');
 assert.equal(app.lookJoy.length(),0);assert.equal(app.padHeld.size,0);
 assert.equal(app.custom.top.visible,true);assert.equal(app.custom.lid.visible,false);
 $('#axon').click();
 assert.equal(app.custom.high.visible,false);assert.equal(app.custom.top.visible,false);
 // Project the actual model corners with a perspective camera on rotation.
 for(const [width,height,bar] of [[390,744,625],[744,390,336],[1100,750,629],[320,568,449]]){
  globalThis.innerWidth=width;globalThis.innerHeight=height;
  $('#studio').getBoundingClientRect=()=>({top:bar});
  events.resize();
  app.camera.lookAt(app.orbit.target);app.camera.updateMatrixWorld();
  const {minX,maxX,minZ,maxZ}=app.custom.space.bounds;
  for(const x of [minX,maxX])for(const z of [minZ,maxZ])for(const y of [-.08,.565+app.custom.d.height]){
   const ndc=app.camera.position.clone().set(x,y,z).project(app.camera);
   assert.ok(Math.abs(ndc.x)<.93&&ndc.y<1&&(1-ndc.y)*height/2<bar-8,'initial cutaway clears the screen edges and bottom controls');
  }
 }
 delete $('#studio').getBoundingClientRect;
 globalThis.innerWidth=1000;globalThis.innerHeight=700;events.resize();
 const sides=()=>Object.keys(app.custom.faces).filter(k=>app.custom.faces[k].visible).sort();
 const orbitTo=(x,z)=>{
  app.camera.position.copy(app.orbit.target);
  app.camera.position.x+=x;app.camera.position.z+=z;app.camera.position.y+=10;
  app.animate(app.prev+16);
  return sides();
 };
 const allSides=['east','north','south','west'];
 assert.ok(app.custom.lid.getObjectByName('Wall seams'));
 assert.ok(Object.values(app.custom.faces).every(g=>g.children.length));
 assert.deepEqual(orbitTo(1,1),['north','west']);
 assert.deepEqual(orbitTo(-.176,1),['north','west'],'hold on a 10° reversal');
 assert.deepEqual(orbitTo(-.3,1),['east','north']);
 assert.deepEqual(orbitTo(-1,-1),['east','south']);
 assert.deepEqual(orbitTo(1,-1),['south','west']);
 assert.deepEqual(orbitTo(0,0),['south','west'],'overhead keeps the last pair');
 app.custom.showFloorPlan=true;
 assert.deepEqual(orbitTo(1,1),[],'keep the source drawing readable');
 app.custom.showFloorPlan=false;
 assert.deepEqual(orbitTo(1,1),['north','west']);
 assert.ok(app.custom.outerDoors.every(part=>!part.visible));
 assert.equal(app.custom.solids,walls);
 assert.deepEqual(geometry(app.custom.d),original);
 const wood=()=>app.custom.low.children.find(o=>o.material?.bumpMap);
 const confirmedOak=wood().material;
 for(const [id,v] of Object.entries(app.custom.views)){
  app.enter(id);
  app.animate(app.prev+16);
  assert.deepEqual(sides(),allSides);
  assert.equal(app.camera.view.enabled,false);
  assert.ok(app.custom.outerDoors.every(part=>part.visible));
  assert.ok(app.allowed(v.p[0],v.p[2]),`safe entry: ${id}`);
  assert.equal(app.custom.high.visible,true);assert.equal(app.custom.lid.visible,true);
 }
 assert.equal(app.custom.wallMaterial.opacity,1);
 assert.equal(app.custom.wallMaterial.transparent,false);

 $('#saveDesign').click();
 $('#sampleTwo').click();
 $('#loadDesign').click();
 assert.equal(app.planDialogOpen,true);assert.equal(app.orbit.enabled,false);
 $('#libraryOpen').click();
 assert.deepEqual(geometry(app.custom.d),original,'saved sample restores its exact walls and annotations');
 assert.equal(app.planDialogOpen,false);
 const shared=app.shareURL(location.href,app.custom.d);
 assert.deepEqual(app.designFromHash(new URL(shared).hash),app.custom.d);
 const json=JSON.stringify(app.custom.d);
 await $('#importDesign').onchange({target:{files:[{size:json.length,text:async()=>json}],value:'test.json'}});
 assert.deepEqual(geometry(app.custom.d),original,'JSON import restores exact plan');
 await $('#importDesign').onchange({target:{files:[{size:1,text:async()=>'{'}],value:'bad.json'}});
 assert.deepEqual(geometry(app.custom.d),original,'bad JSON preserves the current model');
 assert.match($('#toast').textContent,/読み込めません/);
 $('#sampleTwo').click();$('#undoDesign').click();
 assert.deepEqual(geometry(app.custom.d),original);
 $('#redoDesign').click();assert.equal(app.custom.d.name,examplePlan(2).name);
 $('#mapView').click();
 assert.equal(app.planDialogOpen,true);assert.equal($('#mapDialog').open,true);
 $('#closeMap').click();assert.equal(app.planDialogOpen,false);

 // A builder callback is tested independently of source-image recognition.
 const imported={...examplePlan(2),name:'取込コールバック検査',annotations:[]};
 delete imported.roomsReviewed;
 globalThis.studioImportHooks.onBuild(imported);
 assert.equal(app.custom.d.name,imported.name);
 assert.equal(app.custom.furniture.children.length,0,'unreviewed areas have no invented furnishings');
 assert.equal($('#furnish').hidden,true);
 $('#tour').click();
 assert.ok(app.allowed(app.camera.position.x,app.camera.position.z));
 assert.equal($('#otherView').hidden,true);
 const provisional=geometry(original);
 delete provisional.roomsReviewed;
 globalThis.studioImportHooks.onBuild(provisional);
 const deck=wood();
 assert.equal(deck.material,confirmedOak,'one oak finish across review states');
 const {position,uv}=deck.geometry.attributes;
 for(let i=0;i<uv.count;i++){
  assert.ok(Math.abs(uv.getX(i)-deck.position.x-position.getX(i))<.0001);
  assert.ok(Math.abs(uv.getY(i)+deck.position.z+position.getZ(i))<.0001);
 }
 const {makePlanDesign}=await import(pathToFileURL(path.join(temp,'plan-core.mjs')).href);
 const f=JSON.parse(await fs.readFile(path.join(root,'tests/fixtures/house-c-review.json'),'utf8'));
 const c=makePlanDesign(f.lines,f.source.w,f.source.h,{name:'見本C',width:f.width,depth:f.width*f.aspect});
 globalThis.studioImportHooks.onBuild(c);
 assert.equal(app.custom.d.name,c.name);
 assert.deepEqual(orbitTo(-1,-1),['east','south']);
 $('#facade').click();app.animate(app.prev+16);
 assert.deepEqual(sides(),allSides);
 $('#tour').click();app.animate(app.prev+16);
 assert.equal(app.mode,'inside');
 assert.ok(app.allowed(app.camera.position.x,app.camera.position.z));
 const {makeBlenderScene,blenderZip}=await import(pathToFileURL(path.join(temp,'blender-export.mjs')).href);
 const modelBefore=geometry(app.custom.d);
 const visibleBefore=[];
 app.custom.root.traverse(o=>visibleBefore.push(o.visible));
 const prepared=makeBlenderScene({model:app.custom,camera:app.camera,full:true,width:390,height:744});
 let meshes=0,instances=0,cameras=0;
 prepared.scene.traverse(o=>{if(o.isMesh)meshes++;if(o.isInstancedMesh)instances++;if(o.isCamera)cameras++;assert.ok(!o.isSprite);assert.ok(!o.userData.housePreviewOnly);});
 assert.ok(meshes>20);assert.equal(instances,0);assert.equal(cameras,1);
 prepared.dispose();
 const after=[];app.custom.root.traverse(o=>after.push(o.visible));
 assert.deepEqual(after,visibleBefore,'Blender snapshot cannot reveal or hide source walls');
 assert.deepEqual(geometry(app.custom.d),modelBefore,'Blender export cannot change saved walls');
 const lamp=new (await import(pathToFileURL(path.join(temp,'three-test.mjs')).href)).PointLight(0xffffff,0);
 app.custom.root.add(lamp);
 const lit=makeBlenderScene({model:app.custom,camera:app.camera,full:true,floorElevation:.565});
 const daylightCamera=lit.scene.children.find(o=>o.isCamera);
 const exportedWindows=JSON.parse(daylightCamera.userData.houseWindows);
 assert.ok(exportedWindows.length>0,'exterior windows retain lighting metadata');
 assert.ok(exportedWindows.every(w=>w.width>0&&w.height>0&&Math.hypot(w.nx,w.nz)===1));
 let off=false;lit.scene.traverse(o=>{if(o.isPointLight&&o.userData.houseLightPower===0)off=true;});
 assert.ok(off,'zero power must survive Blender conversion');
 assert.equal(lamp.userData.houseLightPower,undefined,'export metadata stays on the clone');
 lit.dispose();lamp.removeFromParent();
 const zip=new DataView(await blenderZip({'house.glb':new Uint8Array([1,2,3]),'finish.py':'# test'}).arrayBuffer());
 assert.equal(zip.getUint32(0,true),0x04034b50);
 assert.equal(zip.getUint32(14,true),0x55bc801d,'known CRC32 for 1,2,3');
 assert.equal(zip.getUint32(zip.byteLength-22,true),0x06054b50);
 // Light controls are session-only and must never accumulate on redraw.
 const exposureBefore=app.renderer.toneMappingExposure;
 $('#photoLamp').value='1';$('#photoExposure').value='1.5';
 $('#photoExposure').oninput();
 assert.equal(app.renderer.toneMappingExposure,exposureBefore*1.5);
 $('#photoExposure').oninput();
 assert.equal(app.renderer.toneMappingExposure,exposureBefore*1.5);
 $('#photoReset').click();
 assert.equal(app.renderer.toneMappingExposure,exposureBefore);
 const cameraBeforePhoto=app.camera.position.toArray();
 app.keys.add('w');$('#openPhoto').click();app.animate(app.prev+16);
 assert.equal($('#photoDialog').open,true);
 assert.equal(app.keys.size,0);
 assert.deepEqual(app.camera.position.toArray(),cameraBeforePhoto);
 $('#closePhoto').click();
 assert.equal($('#photoDialog').open,false);
 console.log('PASS: cutaway rotation, floor finish, model C and full interior/exterior walls');
 // The manual form and existing version-1 saved houses use a different builder.
 for(const side of ['north','south'])for(const bedrooms of [1,2,3]){
  const d={version:1,name:'図面なしの検証',width:10,depth:9,height:2.6,bedrooms,ratio:.45,side,roof:bedrooms%2?'shed':'flat',wall:'#78815b',roofColor:'#b97d50'};
  assert.doesNotThrow(()=>app.buildDesign(d),'manual house generation must build all wall groups');
  assert.deepEqual(geometry(app.custom.d),d);assert.ok(app.custom.high.children.length>0);
  assert.equal(app.custom.rooms.length,bedrooms+3);
  for(const [id,view]of Object.entries(app.custom.views))assert.ok(app.allowed(view.p[0],view.p[2]),'manual house room is reachable: '+id);
  assert.equal(app.enter('customLiving'),true);assert.equal(app.mode,'inside');
  $('#facade').click();assert.equal(app.custom.high.visible,true);
 }
 const manual=geometry(app.custom.d);let firstReady,secondReady;
 const firstText=new Promise(r=>firstReady=r),secondText=new Promise(r=>secondReady=r);
 const importModel=file=>$('#importDesign').onchange({target:{files:[file],value:'qa'}});
 const early=importModel({size:200,text:()=>firstText}),latest=importModel({size:200,text:()=>secondText});
 firstReady(JSON.stringify({...manual,name:'古いファイル'}));await early;
 assert.equal(app.custom.d.name,manual.name,'older model does not replace the view while the latest file is pending');
 secondReady(JSON.stringify({...manual,name:'最後に選んだファイル'}));await latest;
 assert.equal(app.custom.d.name,'最後に選んだファイル');
 assert.equal($('#toast').textContent,'モデルを読み込みました');
 let cloudReady;const cloudText=new Promise(r=>cloudReady=r);
 const cloudLoad=importModel({size:200,text:()=>cloudText});
 app.buildDesign({...manual,name:'読み込み中に手で作った家'});
 cloudReady(JSON.stringify({...manual,name:'遅れて届くファイル'}));await cloudLoad;
 assert.equal(app.custom.d.name,'読み込み中に手で作った家','a completed new build invalidates an older pending import');
 const polygon=Array.from({length:160},(_,i)=>({x:.5+.4*Math.cos(2*Math.PI*i/160),y:.5+.4*Math.sin(2*Math.PI*i/160)}));
 const large={version:2,name:'上限内の輪郭を持つ大きな模型',width:10,depth:8,height:2.6,thickness:.12,wall:'#e9e4d8',roof:'none',walls:Array.from({length:400},(_,i)=>{const [x1,z1,x2,z2]=[[-5,-4,5,-4],[5,-4,5,4],[5,4,-5,4],[-5,4,-5,-4]][i%4];return {x1,z1,x2,z2,kind:'wall'}}),annotations:Array.from({length:60},(_,i)=>({kind:'room',name:'区画'+i,x:.5,y:.5,left:.1,right:.9,top:.1,bottom:.9,polygon})),roomsReviewed:true};
 const {validateDesign}=await import(pathToFileURL(path.join(temp,'house-core.mjs')).href);
 const exported=JSON.stringify(validateDesign(large),null,2),largeFile=new Blob([exported],{type:'application/json'});
 assert.ok(largeFile.size>200000,'fixture exceeds the old reader cap');
 await importModel(largeFile);assert.equal(app.custom.d.name,large.name,'a valid exported model must be readable');
 console.log('PASS: current studio entry, real scene/furnishing geometry, safe views, mode/input reset, idle rendering, save/JSON/share/history and import callback');
} finally {
 await fs.rm(temp,{recursive:true,force:true});
}
