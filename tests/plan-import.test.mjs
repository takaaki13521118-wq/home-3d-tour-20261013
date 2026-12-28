// DOM/canvas doubles exercise the upload/edit/build wiring, not browser rendering.
import assert from 'node:assert/strict';
import {setupPlanImport} from '../plan-import.mjs?v=20261213-rooms';
import {validateDesign} from '../house-core.mjs?v=20261213-rooms';
class Element{querySelectorAll(){return []}get selectedOptions(){return this.children.filter(o=>o.selected);}constructor(){this.value='';this.checked=false;this.style={};this.handlers={};this.children=[];}addEventListener(t,f){this.handlers[t]=f;}append(e){this.children.push(e);}replaceChildren(){this.children=[];}getBoundingClientRect(){return {left:0,top:0,width:240,height:180};}setPointerCapture(){}showModal(){this.open=true;}close(){this.open=false;this.handlers.close?.();}}
function pixels(){const data=new Uint8ClampedArray(240*180*4).fill(255);for(let y=20;y<160;y++)for(let x=20;x<220;x++)if(x<24||x>215||y<24||y>155){const i=(y*240+x)*4;data[i]=data[i+1]=data[i+2]=0;}return data;}
class Canvas extends Element{constructor(){super();this.width=240;this.height=180;this.data=pixels();}getContext(){const c=this;return {drawImage(img){if(img.data)c.data=img.data.slice();},fillRect(){c.data=new Uint8ClampedArray(c.width*c.height*4).fill(255);},getImageData(x,y,w,h){const data=new Uint8ClampedArray(w*h*4);for(let j=0;j<h;j++)for(let i=0;i<w;i++){const src=((y+j)*c.width+x+i)*4;data.set(c.data.slice(src,src+4),(j*w+i)*4);}return {width:w,height:h,data};},putImageData(d){c.data=d.data.slice();},closePath(){},beginPath(){},moveTo(){},lineTo(){},stroke(){c.strokes??=[];c.strokes.push(this.strokeStyle);},arc(){},fill(){}};}}
const elements=new Map();const $=s=>{if(!elements.has(s))elements.set(s,['#planCanvas','#planOriginalCanvas'].includes(s)?new Canvas():new Element());return elements.get(s);};
globalThis.document={querySelector:$,createElement:t=>t==='canvas'?new Canvas():new Element()};globalThis.window={confirm:()=>true};let imagePixels=pixels();globalThis.Image=class{constructor(){this.naturalWidth=240;this.naturalHeight=180;this.data=imagePixels;}async decode(){}};
for(const [id,value]of Object.entries({planWidth:'12',planHeight:'2.6',planThickness:'.12',planRoof:'none',planThreshold:'155',planMinLength:'24',planKnownLength:'5',planTool:'erase',planDoorWidth:'.9',planWindowWidth:'1.6'}))$('#'+id).value=value;
let builtOptions,result,opened=0,closed=0,currentDesign=null;
const pdfLib={GlobalWorkerOptions:{},getDocument(){return {destroy:async()=>{},promise:Promise.resolve({numPages:2,getPage:async()=>({getViewport:()=>({width:240,height:180}),render({canvasContext}){canvasContext.drawImage({data:pixels()});return {promise:Promise.resolve(),cancel(){}};}})})};}};
let semanticOCR=async()=>[];
setupPlanImport({readOCR:(...a)=>semanticOCR(...a),getDesign:()=>currentDesign,onBuild:(d,options)=>{builtOptions=options;result=validateDesign(d);},onOpen:()=>opened++,onClose:()=>closed++,loadPDF:async()=>pdfLib,loadCAD:async file=>({format:file.name.split('.').pop(),doc:{header:{$INSUNITS:4},entities:[{type:"LWPOLYLINE",layer:"Walls",shape:true,vertices:[{x:0,y:0},{x:8000,y:0},{x:8000,y:6000},{x:0,y:6000}]},{type:"LINE",layer:"Dims",vertices:[{x:0,y:-1000},{x:8000,y:-1000}]}]}})});
$('#openPlanImport').onclick();assert.equal(opened,1);assert.equal($('#planDialog').open,true);
const file=new Blob(['fixture'],{type:'image/png'});file.name='平面図.png';
await $('#planFile').onchange({target:{files:[file],value:'file'}});assert.equal($('#planBuild').disabled,false);assert.match($('#planCount').textContent,/4 本/);
assert.equal($('#semanticAnalyze').disabled,false,'image completion enables recognition without a zoom or edit');
assert.equal($('#topologyFindDoors').disabled,false,'image completion enables opening search without another edit');
assert.equal($('#planQuick3D').hidden,false);$('#planQuick3D').onclick();assert.equal(builtOptions.floorPlan.width,240);assert.equal(builtOptions.floorPlan.height,180);assert.equal(result.floorPlan,undefined);assert.equal(result.version,2);assert.equal(result.width,12);assert.equal(result.depth,9);assert.equal(result.walls.length,4);assert.equal(closed,1);
const click=(x,y)=>{const e={pointerId:1,clientX:x,clientY:y,preventDefault(){}};$('#planCanvas').handlers.pointerdown(e);$('#planCanvas').handlers.pointerup(e);};
$('#planTool').value='wall';click(120,24);click(120,155);$('#planBuild').onclick();assert.equal(result.walls.length,5);
$('#planUndo').onclick();$('#planBuild').onclick();assert.equal(result.walls.length,4);$('#planRedo').onclick();$('#planBuild').onclick();assert.equal(result.walls.length,5);
$('#planTool').value='door';click(120,90);$('#planBuild').onclick();assert(result.walls.some(w=>w.kind==='door'));
$('#planTool').value='scale';click(20,20);click(220,20);assert.equal(+$('#planWidth').value,6);
$('#planKnownLength').value='8';$('#planKnownLength').handlers.input();assert.equal(+$('#planWidth').value,9.6);assert.match($('#planStatus').textContent,/8 m/);
$('#openPlanImport').onclick();const pdf=new Blob(['pdf'],{type:'application/pdf'});pdf.name='plan.pdf';await $('#planFile').onchange({target:{files:[pdf],value:'file'}});assert.equal($('#planPageRow').hidden,false);assert.equal($('#planPage').children.length,3);assert.equal($('#planBuild').disabled,true);assert.equal($('#planCount').textContent.includes('0 本'),true);
$('#planPage').value='2';await $('#planPage').onchange();assert.equal($('#planBuild').disabled,false);assert.equal($('#planDialog').open,true);
assert.equal($('#semanticAnalyze').disabled,false,'PDF page completion enables recognition immediately');
assert.equal($('#topologyFindDoors').disabled,false,'PDF page completion enables opening search immediately');
const invalid=new Blob(['invalid'],{type:'application/zip'});invalid.name='test.zip';await $('#planFile').onchange({target:{files:[invalid],value:'file'}});assert.equal($('#planBuild').disabled,false);assert.match($('#planStatus').textContent,/読み込めません/);assert.equal($('#planCount').textContent.includes('4 本'),true);
console.log('PASS: image/PDF upload wiring, page selection, editing, undo/redo, scale, model build and failure state');
// Automatic path: no build-button click is required after image selection.
$('#planAutoPreview').checked=true;$('#openPlanImport').onclick();result=null;
await $('#planFile').onchange({target:{files:[file],value:'file'}});assert.equal(result?.version,2);assert.equal($('#planDialog').open,false);assert.equal(result.width,10); // new source never inherits previous calibration
const crowdedPixels=()=>{const data=new Uint8ClampedArray(240*180*4).fill(255);const rect=(x,y,w,h)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){const p=(j*240+i)*4;data[p]=data[p+1]=data[p+2]=0;}};for(let k=0;k<26;k++){rect(6,6+k*6,200,3);rect(6+k*8,6,3,160);}return data;};
imagePixels=crowdedPixels();$('#openPlanImport').onclick();result=null;await $('#planFile').onchange({target:{files:[file],value:'file'}});
assert.equal(result,null);assert.equal($('#planDialog').open,true);assert.equal($('#planReviewTools').hidden,false);assert.match($('#planStatus').textContent,/自動3D化を止めました/);
$('#planQuickCrop').onclick();assert.equal($('#planTool').value,'crop');assert.match($('#planStatus').textContent,/対角2点|左上と右下/);
click(30,20);click(210,160);assert.equal($('#planWidth').value,'10.000');assert.equal($('#planTool').value,'pan');
imagePixels=pixels();await $('#planFile').onchange({target:{files:[file],value:'file'}});assert.equal(result?.version,2);
// A multi-page PDF with no readable title stays open rather than showing an arbitrary page as a house.
$('#openPlanImport').onclick();result=null;
await $('#planFile').onchange({target:{files:[pdf],value:'file'}});assert.equal(result,null);assert.equal($('#planDialog').open,true);assert.match($('#planStatus').textContent,/特定できません/);
$('#planPage').value='2';await $('#planPage').onchange();assert.equal(result,null);assert.equal($('#planDialog').open,true);$('#planBuild').onclick();assert.equal(result?.version,2);assert.equal($('#planDialog').open,false);
// A single-page PDF without floor-plan text also needs review before 3D generation.
pdfLib.getDocument=()=>({destroy:async()=>{},promise:Promise.resolve({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[{str:'照明計画'}]}),getViewport:()=>({width:240,height:180}),render({canvasContext}){canvasContext.drawImage({data:pixels()});return {promise:Promise.resolve(),cancel(){}};}})})});
$('#openPlanImport').onclick();result=null;
await $('#planFile').onchange({target:{files:[pdf],value:'file'}});assert.equal(result,null);assert.equal($('#planDialog').open,true);assert.equal($('#planPage').value,'1');assert.equal($('#planBuild').disabled,false);assert.match($('#planStatus').textContent,/平面図と判定できませんでした/);
$('#planBuild').onclick();assert.equal(result?.version,2);assert.equal($('#planDialog').open,false);
// Readable title selects the floor-plan page and generates the model automatically.
pdfLib.getDocument=()=>({destroy:async()=>{},promise:Promise.resolve({numPages:3,getPage:async n=>({getTextContent:async()=>({items:[{str:n===2?'１階 平面詳細図':'立面図'}]}),getViewport:()=>({width:240,height:180}),render({canvasContext}){canvasContext.drawImage({data:pixels()});return {promise:Promise.resolve(),cancel(){}};}})})});
$('#openPlanImport').onclick();result=null;
await $('#planFile').onchange({target:{files:[pdf],value:'file'}});assert.equal($('#planPage').value,'2');assert.equal(result?.version,2);assert.equal($('#planDialog').open,false);
// Opting out preserves review-before-build behaviour.
$('#planAutoPreview').checked=false;$('#openPlanImport').onclick();result=null;
await $('#planFile').onchange({target:{files:[file],value:'file'}});assert.equal(result,null);assert.equal($('#planDialog').open,true);
console.log('PASS: automatic image/PDF generation, PDF-page fallback, calibration reset and manual-review option');

// CAD uploads stay open for explicit layer/units review, even with auto-preview enabled.
$('#planAutoPreview').checked=true;
for(const ext of ['dxf','dwg','jww']){
 $('#openPlanImport').onclick();result=null;
 const f=new Blob(['cad']);f.name='house.'+ext;
 await $('#planFile').onchange({target:{files:[f],value:'file'}});
 assert.equal(result,null);assert.equal($('#planDialog').open,true);assert.equal($('#cadOptions').hidden,false);
 assert.equal($('#planQuick3D').hidden,true);assert.equal($('#cadLayers').selectedOptions.length,1);assert.equal($('#cadLayers').selectedOptions[0].value,'Walls');
 if(ext==='jww'){$('#cadScale').value='1';$('#cadApply').onclick();}
 $('#planBuild').onclick();assert.equal(result?.version,2);assert.equal(builtOptions.floorPlan,null);assert.equal(result.walls.length,4);assert(Math.abs(result.walls[0].x2-result.walls[0].x1-8)<.001);
}
$('#openPlanImport').onclick();$('#cadUnit').value='1';$('#cadUnit').onchange();assert.equal($('#planBuild').disabled,true);
$('#cadUnit').value='0.001';$('#cadApply').onclick();assert.equal($('#planBuild').disabled,false);
await $('#planFile').onchange({target:{files:[file],value:'file'}});assert.equal($('#cadOptions').hidden,true);
console.log('PASS: DXF/DWG/JWW upload, layer selection, JWW scale, review and image switching');

// Zoom changes display size, while all edits still use source-image coordinates.
$('#planAutoPreview').checked=false;$('#openPlanImport').onclick();
await $('#planFile').onchange({target:{files:[file],value:'file'}});
$('#planZoomIn').onclick();$('#planZoomIn').onclick();assert.equal($('#planCanvas').style.width,'200%');
$('#planCanvas').getBoundingClientRect=()=>({left:-120,top:-90,width:480,height:360});
$('#planTool').value='door';$('#planDoorWidth').value='1.2';click(120,-47);
$('#planBuild').onclick();let opening=result.walls.find(w=>w.kind==='door');assert(opening);assert(Math.abs(Math.hypot(opening.x2-opening.x1,opening.z2-opening.z1)-1.2)<.001);
$('#planUndo').onclick();$('#planTool').value='window';$('#planWindowWidth').value='2';click(120,-47);$('#planBuild').onclick();opening=result.walls.find(w=>w.kind==='window');assert(Math.abs(Math.hypot(opening.x2-opening.x1,opening.z2-opening.z1)-2)<.001);
$('#planUndo').onclick();$('#planDoorWidth').value='0';$('#planTool').value='door';click(120,-47);assert.match($('#planStatus').textContent,/0.3〜6/);
const beforePan=$('#planCount').textContent;$('#planTool').value='pan';$('#planTool').onchange();click(120,-47);assert.equal($('#planCount').textContent,beforePan);assert.equal($('#planCanvas').style.touchAction,'pan-x pan-y');
$('#planZoomFit').onclick();assert.equal($('#planCanvas').style.width,'100%');assert.equal($('#planZoomOut').disabled,true);
$('#planCanvas').getBoundingClientRect=()=>({left:0,top:0,width:240,height:180});
$('#planTool').value='erase';$('#planTool').onchange();
console.log('PASS: zoomed coordinate picking, variable door/window sizes, invalid width rejection and pan without edits');

const tick=()=>new Promise(resolve=>setImmediate(resolve));
// Closing an image load and reopening must not allow its late completion to build.
let finishImage;globalThis.Image.prototype.decode=()=>new Promise(resolve=>{finishImage=resolve;});
$('#planAutoPreview').checked=true;$('#openPlanImport').onclick();result=null;
let pendingLoad=$('#planFile').onchange({target:{files:[file],value:'file'}});await tick();
assert.equal($('#planBuild').disabled,true);assert.equal($('#planUndo').disabled,true);
$('#closePlanImport').onclick();assert.equal($('#planFile').disabled,false);$('#openPlanImport').onclick();finishImage();await pendingLoad;
assert.equal(result,null);assert.equal($('#planBuild').disabled,false);assert.match($('#planStatus').textContent,/中止/);
globalThis.Image.prototype.decode=async()=>{};
await $('#planFile').onchange({target:{files:[file],value:'file'}});assert.equal(result?.version,2);
// Closing while PDF bytes are being read must prevent creation of a late PDF task.
let finishBytes,starts=0;const validGetDocument=pdfLib.getDocument;
pdfLib.getDocument=(...args)=>{starts++;return validGetDocument(...args);};
const slowPDF={name:'slow.pdf',size:3,type:'application/pdf',arrayBuffer:()=>new Promise(resolve=>{finishBytes=resolve;})};
$('#openPlanImport').onclick();result=null;pendingLoad=$('#planFile').onchange({target:{files:[slowPDF],value:'file'}});await tick();$('#closePlanImport').onclick();$('#openPlanImport').onclick();finishBytes(new ArrayBuffer(3));await pendingLoad;assert.equal(starts,0);assert.equal(result,null);
// Closing an active PDF load destroys its task and ignores late resolution.
let finishDocument,destroyed=0;
pdfLib.getDocument=()=>({destroy:async()=>{destroyed++;},promise:new Promise(resolve=>{finishDocument=resolve;})});
pendingLoad=$('#planFile').onchange({target:{files:[pdf],value:'file'}});await tick();$('#closePlanImport').onclick();$('#openPlanImport').onclick();finishDocument({numPages:99});await pendingLoad;assert.equal(destroyed,1);assert.equal(result,null);assert.equal($('#planPageRow').hidden,true);
pdfLib.getDocument=validGetDocument;result=null;await $('#planFile').onchange({target:{files:[pdf],value:'file'}});assert.equal(result?.version,2);
console.log('PASS: image/PDF cancellation, late bytes/task suppression, clean controls and retry after cancellation');

// Reopen saved/shared JSON wall models without referring to a previous PDF/image.
currentDesign={version:2,name:'保存から再編集',width:10.123,depth:8.237,height:2.8,thickness:.18,roof:'flat',wall:'#557799',walls:[{x1:-4,z1:-3,x2:4,z2:-3,kind:'wall'},{x1:-4,z1:3,x2:4,z2:3,kind:'wall'},{x1:-4,z1:-3,x2:-4,z2:3,kind:'wall'},{x1:4,z1:-3,x2:4,z2:3,kind:'wall'},{x1:0,z1:-3,x2:0,z2:0,kind:'wall'},{x1:0,z1:0,x2:0,z2:1,kind:'door'},{x1:0,z1:1,x2:0,z2:3,kind:'window'},{x1:-3,z1:-2,x2:-1,z2:1,kind:'wall'}]};
const original=JSON.stringify(currentDesign);result=null;$('#editCurrentPlan').onclick();
assert.equal($('#planDialog').open,true);assert.equal($('#cadOptions').hidden,true);assert.equal($('#planPageRow').hidden,true);assert.equal($('#planDetect').disabled,true);assert.equal($('#planShowOriginal').disabled,true);assert.match($('#planSourceInfo').textContent,/保存から再編集/);
$('#planBuild').onclick();assert.equal(result.name,currentDesign.name);assert.equal(result.wall,currentDesign.wall);assert.equal(result.roof,'flat');assert.equal(result.height,2.8);assert.equal(result.thickness,.18);assert(Math.abs(result.depth-currentDesign.depth)<1e-9);assert.deepEqual(result.walls,currentDesign.walls);assert.equal(JSON.stringify(currentDesign),original);
// Editing uses restored geometry; cancel/undo do not mutate the saved input.
$('#editCurrentPlan').onclick();$('#planTool').value='erase';click(120,24);$('#planUndo').onclick();$('#planBuild').onclick();assert.deepEqual(result.walls,currentDesign.walls);
$('#editCurrentPlan').onclick();$('#planTool').value='solid';click(120,(.5+.5/currentDesign.depth)*180);$('#planBuild').onclick();assert.equal(result.walls.filter(w=>w.kind==='door').length,0);assert.equal(result.walls.length,currentDesign.walls.length);$('#planUndo').onclick();$('#planBuild').onclick();assert.deepEqual(result.walls,currentDesign.walls);
// A physically specified opening remains exact despite integer preview aspect rounding.
$('#editCurrentPlan').onclick();$('#planTool').value='door';$('#planDoorWidth').value='1.3';
const px=120,py=(.5-3/currentDesign.depth)*180;click(px,py);$('#planBuild').onclick();
assert(result.walls.some(w=>w.kind==='door'&&Math.abs(Math.hypot(w.x2-w.x1,w.z2-w.z1)-1.3)<.0002));
// Starting a different image resets native dimensions, colour and direct-vector mode.
$('#openPlanImport').onclick();await $('#planFile').onchange({target:{files:[file],value:'file'}});assert.equal(result.wall,'#e9e4d8');assert.equal(result.width,10);assert.equal(result.depth,7.5);assert.equal($('#planDetect').disabled,false);
console.log('PASS: restored plan editing preserves dimensions, colour, roof, diagonal walls and openings; new sources reset correctly');

// A worker setup failure must preserve an edited source and retry with a fresh worker URL.
$('#planAutoPreview').checked=false;$('#openPlanImport').onclick();
$('#planName').value='編集中の図面';$('#planWidth').value='12.667';
const beforeFailure=$('#planCount').textContent;
const workingPDF=pdfLib.getDocument;
pdfLib.getDocument=()=>({destroy:async()=>{},promise:Promise.reject(new Error('Setting up fake worker failed'))});
await $('#planFile').onchange({target:{files:[pdf],value:'file'}});
assert.equal($('#planName').value,'編集中の図面');assert.equal($('#planWidth').value,'12.667');assert.equal($('#planCount').textContent,beforeFailure);
assert.match($('#planStatus').textContent,/編集内容を保持/);assert.doesNotMatch($('#planStatus').textContent,/fake worker/);
pdfLib.getDocument=workingPDF;
await $('#planFile').onchange({target:{files:[pdf],value:'file'}});
assert.match(pdfLib.GlobalWorkerOptions.workerSrc,/pdf\.worker\.mjs\?retry=/);
const afterRetry=$('#planCount').textContent;
window.confirm=()=>false;
await $('#planFile').onchange({target:{files:[file],value:'file'}});
assert.equal($('#planCount').textContent,afterRetry);
window.confirm=()=>true;
$('#closePlanImport').onclick();
// After design undo, reopening the editor must use the model currently on screen.
currentDesign={...currentDesign,name:'履歴から戻した案',walls:currentDesign.walls.slice(0,-1)};
$('#openPlanImport').onclick();
assert.match($('#planSourceInfo').textContent,/履歴から戻した案/);
assert.match($('#planCount').textContent,new RegExp(`${currentDesign.walls.length} 本`));
console.log('PASS: PDF worker retry, failed-load rollback, replacement confirmation and undo editor sync');

// A PDF page rendering error also rolls back the source that was being edited.
const renderedName=$('#planName').value,renderedCount=$('#planCount').textContent;
pdfLib.getDocument=()=>({destroy:async()=>{},promise:Promise.resolve({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[{str:'平面図'}]}),getViewport:()=>({width:240,height:180}),render:()=>({promise:Promise.reject(new Error('render failed')),cancel(){}})})})});
await $('#planFile').onchange({target:{files:[pdf],value:'file'}});
assert.equal($('#planName').value,renderedName);assert.equal($('#planCount').textContent,renderedCount);
assert.match($('#planStatus').textContent,/編集内容を保持/);
console.log('PASS: PDF render failure rolls back source editing state');

// Review a rectangular furniture exclusion before touching the model.
const furniturePixels=pixels();
for(let y=60;y<120;y++)for(let x=70;x<170;x++)if(x<74||x>=166||y<64||y>=116){const i=(y*240+x)*4;furniturePixels[i]=furniturePixels[i+1]=furniturePixels[i+2]=0;}
imagePixels=furniturePixels;$('#planAutoPreview').checked=false;currentDesign=null;
await $('#planFile').onchange({target:{files:[file],value:'file'}});
assert.match($('#planCount').textContent,/8 本/);
$('#planExclude').onclick();click(40,40);click(200,140);
assert.equal($('#planExclusionReview').hidden,false);assert.equal($('#planBuild').disabled,true);assert.match($('#planCount').textContent,/8 本/);
assert.match($('#planExclusionSummary').textContent,/4 区間/);
result=null;$('#planBuild').onclick();assert.equal(result,null);
$('#planCancelExclusion').onclick();assert.match($('#planCount').textContent,/8 本/);assert.equal($('#planBuild').disabled,false);
click(40,40);click(200,140);$('#planApplyExclusion').onclick();assert.match($('#planCount').textContent,/4 本/);assert.match($('#planExcludedCount').textContent,/1 か所/);
$('#planUndo').onclick();assert.match($('#planCount').textContent,/8 本/);assert.equal($('#planExcludedCount').textContent,'');
$('#planRedo').onclick();assert.match($('#planCount').textContent,/4 本/);assert.match($('#planExcludedCount').textContent,/1 か所/);
$('#planDetect').onclick();assert.match($('#planCount').textContent,/4 本/);assert.match($('#planExcludedCount').textContent,/1 か所/);
$('#planShowOriginal').checked=true;$('#planShowOriginal').onchange();const noEdit=$('#planCount').textContent;
$('#planTool').value='erase';click(21,90);assert.equal($('#planCount').textContent,noEdit); // original-only mode cannot invisibly edit
$('#planShowOriginal').checked=false;
// Cropping keeps the reviewed vectors and exclusion, rather than detecting furniture again.
$('#planTool').value='crop';click(10,10);click(230,170);assert.match($('#planCount').textContent,/4 本/);assert.match($('#planExcludedCount').textContent,/1 か所/);
$('#planDetect').onclick();assert.match($('#planCount').textContent,/4 本/);
$('#planBuild').onclick();assert.equal(result.walls.length,4);
// A failed replacement preserves the exclusion as well as the lines.
await $('#planFile').onchange({target:{files:[invalid],value:'file'}});assert.match($('#planExcludedCount').textContent,/1 か所/);$('#planDetect').onclick();assert.match($('#planCount').textContent,/4 本/);
imagePixels=pixels();await $('#planFile').onchange({target:{files:[file],value:'file'}});assert.equal($('#planExcludedCount').textContent,'');
console.log('PASS: exclusion preview/confirm/cancel, build guard, undo/redo, reanalysis, source-only view, crop preservation and failed-load rollback');

$('#planExclude').onclick();click(10,10);click(60,60);assert.equal($('#planBuild').disabled,true);$('#closePlanImport').onclick();$('#openPlanImport').onclick();assert.equal($('#planExclusionReview').hidden,true);assert.equal($('#planBuild').disabled,false);
console.log('PASS: closing an unconfirmed exclusion leaves no stale preview or build lock');

$('#planExclude').onclick();const beforeFirstPointStatus=$('#planStatus').textContent;click(30,30);assert.equal($('#planStatus').textContent,beforeFirstPointStatus);assert.match($('#planCount').textContent,/1点目/);
console.log('PASS: first-point selection does not resize the instructions above the canvas');

$('#planDoorSpan').onclick();click(70,21);click(100,21);assert.match($('#planStatus').textContent,/ドア・通り道を追加/);$('#planBuild').onclick();assert(result.walls.some(w=>w.kind==='door'));const beforeDoorUndo=result.walls.length;$('#planUndo').onclick();$('#planBuild').onclick();assert(result.walls.length<beforeDoorUndo);console.log('PASS: door-span UI, build and undo');

// Read -> review -> confirmed annotations -> model, without erasing walls.
$('#planAutoPreview').checked=false;$('#planReadLabels').checked=true;currentDesign=null;imagePixels=pixels();
semanticOCR=async()=>[{text:'和室',line:1,confidence:92,bbox:{x0:90,y0:75,x1:125,y1:95}}];
$('#openPlanImport').onclick();result=null;await $('#planFile').onchange({target:{files:[file],value:'file'}});
assert.equal($('#semanticList').children.length,1);assert.equal($('#planBuild').disabled,true);
$('#planBuild').onclick();assert.equal(result,null);assert.match($('#planStatus').textContent,/確認待ち/);
$('#semanticName').value='和室A';$('#semanticName').oninput();$('#semanticAccept').onclick();
assert.equal($('#planBuild').disabled,false);$('#planBuild').onclick();assert.equal(result.annotations[0].name,'和室A');assert.equal(result.annotations[0].kind,'tatami');assert.equal(result.walls.length,4);
currentDesign=result;$('#editCurrentPlan').onclick();assert.equal($('#semanticList').children.length,1);assert.equal($('#semanticName').value,'和室A');assert.equal($('#planBuild').disabled,false);
$('#planTool').value='wall';click(100,25);click(100,150);assert.equal($('#planBuild').disabled,true);$('#planUndo').onclick();assert.equal($('#planBuild').disabled,false);
currentDesign=null;$('#planReadLabels').checked=false;await $('#planFile').onchange({target:{files:[file],value:'file'}});
semanticOCR=async()=>{throw Error('offline');};await $('#semanticAnalyze').onclick();assert.match($('#semanticMessage').textContent,/再試行/);assert.equal($('#planBuild').disabled,false);
let finishOCR;semanticOCR=()=>new Promise(r=>finishOCR=r);const pendingOCR=$('#semanticAnalyze').onclick();$('#semanticCancel').onclick();finishOCR([{text:'収納',line:1,confidence:90,bbox:{x0:90,y0:75,x1:125,y1:95}}]);await pendingOCR;assert.equal($('#semanticList').children.length,0);assert.equal($('#planBuild').disabled,false);
semanticOCR=async()=>[{text:'収納',line:1,confidence:90,bbox:{x0:90,y0:75,x1:125,y1:95}}];await $('#semanticAnalyze').onclick();assert.equal($('#semanticList').children.length,1);$('#semanticReject').onclick();assert.equal($('#planBuild').disabled,false);$('#planBuild').onclick();assert.equal(result.annotations,undefined);
console.log('PASS: semantic OCR review, name edits, approval gate, model re-edit, undo, cancellation and retry');

// A pending name must not trap users: explicitly preview walls and retain the review draft.
await $('#semanticAnalyze').onclick();assert.equal($('#planBuild').disabled,true);
assert.match($('#planBuildReason').textContent,/確認待ち/);assert.equal($('#planBuildReason').hidden,false);
assert.equal($('#planBuildWalls').hidden,false);assert.equal($('#planBuildWalls').disabled,false);
$('#planReviewPending').onclick();assert.equal($('#semanticName').value,'収納');
result=null;$('#planBuildWalls').onclick();assert.equal(result.walls.length,4);assert.equal(result.annotations,undefined);assert.equal($('#planDialog').open,false);
currentDesign=result;$('#openPlanImport').onclick();assert.equal($('#planDialog').open,true);assert.match($('#semanticSummary').textContent,/確認待ち 1 件/);assert.equal($('#semanticName').value,'収納');
$('#planExclude').onclick();click(10,10);click(60,60);assert.equal($('#planBuildWalls').disabled,true);assert.match($('#planBuildReason').textContent,/線の除外/);result=null;$('#planBuildWalls').onclick();assert.equal(result,null);
$('#planCancelExclusion').onclick();assert.equal($('#planBuildWalls').disabled,false);
$('#planTool').value='scale';click(20,20);click(220,20);$('#planKnownLength').value='0';$('#planKnownLength').handlers.input();assert.equal($('#planBuildWalls').disabled,true);assert.match($('#planBuildReason').textContent,/実寸/);$('#planBuildWalls').onclick();assert.equal(result,null);
$('#planKnownLength').value='5';$('#planKnownLength').handlers.input();assert.equal($('#planBuildWalls').disabled,false);
$('#semanticAccept').onclick();assert.equal($('#planBuild').disabled,false);assert.equal($('#planBuildWalls').hidden,true);assert.equal($('#planBuildReason').hidden,true);
$('#planBuild').onclick();assert.equal(result.annotations[0].name,'収納');
console.log('PASS: bottom build reason, review navigation, walls-only preview, draft retention and geometry validation guards');

// New room-first workflow: explicit extents, polygon editing, preview, undo and persistence.
currentDesign=null;$('#planReadLabels').checked=false;
await $('#planFile').onchange({target:{files:[file],value:'file'}});
$('#planExtentWidth').value='10.920';$('#planExtentDepth').value='7.280';$('#planExtent').onclick();click(20,20);click(220,160);
assert.equal(+$('#planWidth').value,10.92);assert.match($('#planDimensions').textContent,/7.280/);
$('#semanticAdd').onclick();$('#semanticName').value='L字の居間';$('#semanticName').oninput();$('#semanticPolygon').onclick();
for(const p of [[20,20],[220,20],[220,90],[120,90],[120,160],[20,160]])click(...p);
assert.equal($('#planBuild').disabled,true);assert.match($('#planBuildReason').textContent,/輪郭を指定中/);
$('#semanticUndoPoint').onclick();click(20,160);$('#semanticFinishCanvas').onclick();$('#semanticAccept').onclick();
assert.equal($('#topologyRebuild').disabled,false);$('#topologyRebuild').onclick();assert.equal($('#topologyApply').hidden,false);assert.equal($('#planBuild').disabled,true);
assert.match($('#topologyIssues').textContent,/出入口が未確認/);
$('#topologyCancel').onclick();assert.equal($('#topologyApply').hidden,true);$('#topologyRebuild').onclick();$('#topologyApply').onclick();
$('#planBuild').onclick();assert.equal(result.roomsReviewed,true);assert.equal(result.annotations[0].polygon.length,6);assert.equal(result.width,10.92);assert(Math.abs(result.depth-7.28)<1e-9);
$('#planUndo').onclick();$('#planBuild').onclick();assert.equal(result.roomsReviewed,undefined);$('#planRedo').onclick();$('#planBuild').onclick();assert.equal(result.roomsReviewed,true);
currentDesign=result;$('#editCurrentPlan').onclick();$('#planBuild').onclick();assert.equal(result.roomsReviewed,true);assert.equal(result.annotations[0].polygon.length,6);
console.log('PASS: extent calibration, polygon correction, rebuild confirmation, connection warning, undo/redo and reviewed model re-edit');
$('#openPlanImport').onclick();$('#semanticRect').onclick();click(30,30);click(200,140);$('#semanticAccept').onclick();
assert.equal($('#planBuild').disabled,true);assert.match($('#planBuildReason').textContent,/輪郭を変更/);
$('#topologyRebuild').onclick();$('#topologyApply').onclick();assert.equal($('#planBuild').disabled,false);$('#planBuild').onclick();assert.equal(result.roomsReviewed,true);
console.log('PASS: changing a reviewed outline requires rebuilding walls before 3D, preventing mismatched floor and wall geometry');

// Previously untested: changing pages within an edited PDF must be transactional.
currentDesign=null;$('#planReadLabels').checked=false;$('#planAutoPreview').checked=false;
let pageFailure=false,pageWait=null,releasePage,destroyPageDocument=0;
pdfLib.getDocument=()=>({destroy:async()=>{destroyPageDocument++;},promise:Promise.resolve({numPages:2,getPage:async n=>({getTextContent:async()=>({items:[{str:n===1?'平面図':'別の平面図'}]}),getViewport:()=>({width:240,height:180}),render({canvasContext}){return {promise:(async()=>{if(pageWait)await new Promise(r=>releasePage=r);if(pageFailure)throw Error('Page download failed');canvasContext.drawImage({data:pixels()});})(),cancel(){}};}})})});
await $('#planFile').onchange({target:{files:[pdf],value:'file'}});
$('#planTool').value='wall';click(120,24);click(120,155);
$('#planTool').value='scale';click(20,20);click(220,20);$('#planKnownLength').value='8';$('#planKnownLength').handlers.input();
const editedPageCount=$('#planCount').textContent,editedPageWidth=$('#planWidth').value;
window.confirm=()=>false;$('#planPage').value='2';await $('#planPage').onchange();
assert.equal($('#planPage').value,'1','Cancelling page change must restore the selected page');assert.equal($('#planCount').textContent,editedPageCount);assert.equal($('#planWidth').value,editedPageWidth);
window.confirm=()=>true;pageFailure=true;$('#planPage').value='2';await $('#planPage').onchange();
assert.equal($('#planPage').value,'1');assert.equal($('#planCount').textContent,editedPageCount);assert.equal($('#planWidth').value,editedPageWidth);assert.match($('#planStatus').textContent,/保持/);
pageFailure=false;pageWait=true;$('#planPage').value='2';const pendingPageChange=$('#planPage').onchange();await tick();$('#closePlanImport').onclick();releasePage();await pendingPageChange;
assert.equal(destroyPageDocument,0,'Cancelling a page render must not destroy the previous PDF document');
$('#openPlanImport').onclick();assert.equal($('#planPage').value,'1');assert.equal($('#planCount').textContent,editedPageCount);assert.equal($('#planWidth').value,editedPageWidth);
pageWait=null;$('#planPage').value='2';await $('#planPage').onchange();assert.equal($('#planPage').value,'2');assert.match($('#planCount').textContent,/4 本/);assert.equal(+$('#planWidth').value,10,'Another page needs its own calibration');
$('#planBuild').onclick();assert.equal(result.width,10);assert.equal(result.depth,7.5);
console.log('PASS: PDF page replacement confirmation, failure/cancellation rollback, retry and independent calibration');

// Opening a saved/shared model before any import must populate the editor.
const savedModel=structuredClone(result);savedModel.name='初回の保存案';currentDesign=savedModel;
elements.clear();for(const [id,value]of Object.entries({planWidth:'10',planHeight:'2.6',planThickness:'.12',planRoof:'none',planThreshold:'155',planMinLength:'24',planKnownLength:'5'}))$('#'+id).value=value;
setupPlanImport({getDesign:()=>currentDesign,onBuild:(d,options)=>{builtOptions=options;result=validateDesign(d);},onOpen(){},onClose(){},readOCR:async()=>[]});
$('#openPlanImport').onclick();assert.match($('#planSourceInfo').textContent,/初回の保存案/);assert.equal($('#planBuild').disabled,false);
$('#planTool').value='wall';click(120,24);click(120,155);const savedDraftCount=$('#planCount').textContent;
$('#closePlanImport').onclick();$('#openPlanImport').onclick();assert.equal($('#planCount').textContent,savedDraftCount,'Reopening the same model must retain its unbuilt edits');
currentDesign={...savedModel,name:'別の保存案',walls:savedModel.walls.slice(0,3)};$('#closePlanImport').onclick();$('#openPlanImport').onclick();assert.match($('#planSourceInfo').textContent,/別の保存案/);assert.match($('#planCount').textContent,/3 本/);
console.log('PASS: first-use saved/shared model editor, draft reopen and switching saved models');

// Rejecting reviewed rooms must rebuild only the remaining room, with an escape
// to an explicit walls-only preview when every room candidate is rejected.
const roomPolygon=(l,r)=>[{x:l,y:.1},{x:r,y:.1},{x:r,y:.9},{x:l,y:.9}];
const reviewedRooms=[{name:'居間',kind:'room',x:.3,y:.5,left:.1,right:.5,top:.1,bottom:.9,polygon:roomPolygon(.1,.5)},{name:'収納',kind:'storage',x:.7,y:.5,left:.5,right:.9,top:.1,bottom:.9,polygon:roomPolygon(.5,.9)}];
currentDesign={version:2,name:'除外の検証',width:10,depth:10,height:2.6,thickness:.12,roof:'none',wall:'#eeeeee',roomsReviewed:true,annotations:reviewedRooms,walls:reviewedRooms.flatMap(r=>r.polygon.map((a,i)=>({x1:(a.x-.5)*10,z1:(a.y-.5)*10,x2:(r.polygon[(i+1)%4].x-.5)*10,z2:(r.polygon[(i+1)%4].y-.5)*10,kind:'wall'})))};
$('#closePlanImport').onclick();$('#openPlanImport').onclick();
$('#semanticPolygon').onclick();assert.equal($('#planFile').disabled,true);assert.equal($('#planBuild').disabled,true);assert.equal($('#planUndo').disabled,true);$('#semanticCancelShape').onclick();assert.equal($('#planFile').disabled,false);assert.equal($('#planBuild').disabled,false);
$('#semanticReject').onclick();assert.equal($('#planBuild').disabled,true);$('#topologyRebuild').onclick();$('#topologyApply').onclick();$('#planBuild').onclick();
assert.equal(result.annotations.length,1);assert.equal(result.annotations[0].name,'収納');assert(result.walls.every(w=>w.x1>=0&&w.x2>=0),'Rejected living room must not leave its outline after rebuilding');
currentDesign=result;$('#editCurrentPlan').onclick();$('#semanticReject').onclick();assert.equal($('#planBuild').disabled,true);assert.equal($('#planBuildWalls').hidden,false,'Rejecting all room labels must offer an explicit walls-only preview');
$('#planBuildWalls').onclick();assert.equal(result.annotations,undefined);assert.equal(result.roomsReviewed,undefined);assert.equal(result.walls.length,4);
console.log('PASS: guarded empty stroke, single-room removal/rebuild and all-room rejection with explicit walls-only preview');

// The operation dropdown must start the same polygon session as its shortcut.
currentDesign={...currentDesign,roomsReviewed:true,annotations:reviewedRooms};$('#editCurrentPlan').onclick();
$('#planTool').value='roomPolygon';$('#planTool').onchange();
assert.equal($('#planBuild').disabled,true,'Dropdown polygon selection must begin an edit session');
assert.equal($('#semanticCancelShape').disabled,false);
click(35,30);click(100,30);click(100,130);click(35,130);$('#semanticFinishCanvas').onclick();$('#semanticAccept').onclick();
$('#topologyRebuild').onclick();$('#topologyApply').onclick();$('#planBuild').onclick();
assert.equal(result.annotations[0].name,'居間');assert.notDeepEqual(result.annotations[0].polygon,reviewedRooms[0].polygon);
// A rectangle's first corner belongs to its original room, not the next selection.
currentDesign={...currentDesign,annotations:reviewedRooms};$('#editCurrentPlan').onclick();
$('#semanticRect').onclick();click(30,30);assert.match($('#planCount').textContent,/1点目/);
$('#semanticList').children[1].onclick();assert.doesNotMatch($('#planCount').textContent,/1点目/,'Switching a room must discard an unfinished corner');
click(190,140);$('#planBuild').onclick();assert.deepEqual(result.annotations,reviewedRooms);
// Without any room candidate, the dropdown explains how to start rather than silently ignoring taps.
currentDesign={...currentDesign,roomsReviewed:undefined,annotations:undefined};$('#editCurrentPlan').onclick();
$('#planTool').value='roomPolygon';$('#planTool').onchange();assert.equal($('#planTool').value,'pan');assert.match($('#planStatus').textContent,/候補/);
$('#planTool').value='semantic';$('#planTool').onchange();assert.equal($('#planTool').value,'pan');assert.match($('#planStatus').textContent,/候補/);
console.log('PASS: dropdown polygon creation, room-bound rectangle input and no-candidate recovery');

// Preserve metres per pixel through repeated crops, including asymmetric extents.
currentDesign=null;$('#planReadLabels').checked=false;$('#planAutoPreview').checked=false;
const resetRaster=async()=>{await $('#planFile').onchange({target:{files:[file],value:'file'}});};
const cropMiddle=()=>{$('#planTool').value='crop';$('#planTool').onchange();click(24,18);click(216,162);};
await resetRaster();
$('#planExtentWidth').value='10.92';$('#planExtentDepth').value='7.28';$('#planExtent').onclick();click(20,20);click(220,160);
cropMiddle();assert.equal(+$('#planWidth').value,8.736,'Cropping a measured extent must preserve its scale');
assert.match($('#planDimensions').textContent,/5.824/);
cropMiddle();assert.equal(+$('#planWidth').value,6.989,'A second crop must retain calibration too');
assert.match($('#planDimensions').textContent,/4.628/); // 89 of the previous 112 vertical pixels survive flooring.
await resetRaster();$('#planWidth').value='12';$('#planWidth').handlers.input();
cropMiddle();assert.equal(+$('#planWidth').value,9.6,'Explicit manual width must survive cropping');
cropMiddle();assert.equal(+$('#planWidth').value,7.65); // 153 of 192 pixels.
await resetRaster();$('#planKnownLength').value='5';$('#planTool').value='scale';click(30,30);click(150,30);
cropMiddle();assert.equal(+$('#planWidth').value,8);
// Failed replacement must also restore whether the old drawing had physical scale.
await $('#planFile').onchange({target:{files:[invalid],value:'file'}});
cropMiddle();assert.equal(+$('#planWidth').value,6.375,'Failed imports must retain physical scale for later cropping');
// Wall undo/redo must leave the explicitly chosen dimensions intact.
$('#planTool').value='wall';click(40,40);click(200,40);const calibratedCount=$('#planCount').textContent;
$('#planUndo').onclick();assert.equal(+$('#planWidth').value,6.375);
$('#planRedo').onclick();assert.equal($('#planCount').textContent,calibratedCount);assert.equal(+$('#planWidth').value,6.375);
$('#planBuild').onclick();assert.equal(result.width,6.375);
await resetRaster();cropMiddle();assert.equal(+$('#planWidth').value,10,'Uncalibrated default width remains provisional after cropping');
console.log('PASS: explicit extent/manual/two-point scales, repeated crops, failed-import rollback, wall undo/redo and provisional scale');

// Original-only mode must hide opening suggestions as well as detected walls.
await resetRaster();$('#planTool').value='wall';click(40,90);click(100,90);click(124,90);click(200,90);
$('#topologyFindDoors').onclick();assert($('#topologyOpenings').children.length>0);
assert($('#planCanvas').strokes.includes('#793ca6'));
const originalCount=$('#planCount').textContent;
$('#planCanvas').strokes=[];$('#planShowOriginal').checked=true;$('#planShowOriginal').onchange();
assert.equal($('#planCanvas').strokes.length,0,'Original-only mode must not draw opening overlays');
click(80,90);assert.equal($('#planCount').textContent,originalCount,'Original-only taps cannot edit the walls');
$('#planShowOriginal').checked=false;$('#planShowOriginal').onchange();assert($('#planCanvas').strokes.includes('#793ca6'));
assert.equal($('#planCount').textContent,originalCount,'Hiding and restoring overlays must preserve geometry');
console.log('PASS: original-only view hides all line overlays, blocks edits and restores opening candidates');

// Split comparison is a view setting, not a second editable document.
await resetRaster();const comparisonCount=$('#planCount').textContent;
$('#planCompare').checked=true;$('#planCompare').onchange();
assert.equal($('#planOriginalPane').hidden,false);assert.equal($('#planResultLabel').hidden,false);
assert.equal($('#planShowOriginal').checked,false);
assert.deepEqual($('#planOriginalCanvas').data,imagePixels,'Reference must contain only the source pixels');
assert.equal($('#planOriginalCanvas').handlers.pointerdown,undefined,'Reference must not edit the plan');
$('#planZoomIn').onclick();assert.equal($('#planOriginalCanvas').style.width,$('#planCanvas').style.width);
const reference=$('#planOriginalViewport'),editor=$('#planViewport');
Object.assign(editor,{scrollWidth:600,clientWidth:300,scrollHeight:800,clientHeight:400,scrollLeft:150,scrollTop:100});
Object.assign(reference,{scrollWidth:400,clientWidth:200,scrollHeight:600,clientHeight:200,scrollLeft:0,scrollTop:0});
$('#planCompare').onchange();editor.handlers.scroll();assert.equal(reference.scrollLeft,100);assert.equal(reference.scrollTop,100);
reference.scrollLeft=200;reference.scrollTop=300;reference.handlers.scroll();assert.equal(editor.scrollLeft,300);assert.equal(editor.scrollTop,300);
editor.handlers.scroll();assert.equal(reference.scrollLeft,200);assert.equal(reference.scrollTop,300,'Reciprocal scroll events must converge');
$('#planCompare').checked=false;$('#planCompare').onchange();assert.equal($('#planOriginalPane').hidden,true);
reference.scrollTop=0;reference.handlers.scroll();assert.equal(editor.scrollTop,300,'Hidden reference must not change the editor');
$('#planCompare').checked=true;$('#planCompare').onchange();$('#planShowOriginal').checked=true;$('#planShowOriginal').onchange();assert.equal($('#planCompare').checked,false);assert.equal($('#planOriginalPane').hidden,true);
$('#planCompare').checked=true;$('#planCompare').onchange();assert.equal($('#planShowOriginal').checked,false);assert.equal($('#planCount').textContent,comparisonCount);
$('#planZoomFit').onclick();assert.equal(editor.scrollLeft,0);assert.equal(editor.scrollTop,0);assert.equal(reference.scrollLeft,0);assert.equal(reference.scrollTop,0);
$('#planBuild').onclick();currentDesign=result;$('#editCurrentPlan').onclick();assert.equal($('#planCompare').disabled,true);assert.equal($('#planCompare').checked,false);assert.match($('#planCompareHint').textContent,/原図画像がない/);assert.equal($('#planCompareHint').hidden,false);assert.equal($('#planOriginalPane').hidden,true,'A saved model has no original image to compare');
console.log('PASS: split reference pixels, read-only source, linked zoom and bidirectional scroll, hide/show, original-only switching and unavailable source');

// Selecting one candidate must retain the other still-valid openings.
await resetRaster();$('#planTool').value='wall';click(40,70);click(100,70);click(124,70);click(200,70);click(40,110);click(100,110);click(124,110);click(200,110);
$('#topologyFindDoors').onclick();assert.equal($('#topologyOpenings').children.length,2);
$('#topologyOpenings').children[0].children.find(b=>b.textContent==='出入口にする').onclick();
assert.equal($('#topologyOpenings').children.length,1,'Keep the unprocessed candidate after applying the first');
$('#topologyOpenings').children[0].children.find(b=>b.textContent==='窓にする').onclick();assert.equal($('#topologyOpenings').children.length,0);
$('#planBuild').onclick();assert(result.walls.some(w=>w.kind==='door'));assert(result.walls.some(w=>w.kind==='window'));
console.log('PASS: apply consecutive doorway/window candidates without searching again');
