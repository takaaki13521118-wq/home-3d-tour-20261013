import {trace,drawingBand} from './trace.mjs?v=studio1';
import {traceRooms,interiorPoint,polygonBounds,openingCandidates} from './plan-topology.mjs?v=20261213-rooms';
import {setupPlanComparison} from './plan-compare.mjs?v=20261207-fixes';
import {setupPlanGuide} from './plan-guide.mjs?v=20261207-fixes';
import {setupTopologyReview} from './plan-topology-ui.mjs?v=20261213-rooms';
import {setupSemanticReview} from './plan-semantic-ui.mjs?v=20261213-rooms';
import {pdfPlanTokens} from './plan-ocr.mjs?v=20261207-fixes';
import {cadVectors,cadPreview,clipCADLines} from './cad-core.mjs?v=20261207-fixes';
import {readCAD} from './cad-runtime.mjs?v=20261207-fixes';
import {chooseFloorPlanPage} from './plan-pages.mjs?v=20261207-fixes';
import {reviewRect,excludePlanRegions,cropReviewRegions} from './plan-review.mjs?v=20261207-fixes';
import {insertPlanDoor,detectLayoutWalls,detectWalls,makePlanDesign,closestLine,openParallelWalls,planEditorSnapshot,planSegmentMetres,rasterReviewNeeded} from './plan-core.mjs?v=studio1';
const PDF_BASE='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
let pdfModuleRetry=0;
export function setupPlanImport({onBuild,onOpen,onClose,getDesign=()=>null,loadCAD=readCAD,readOCR,loadPDF=()=>import(PDF_BASE+'build/pdf.mjs'+(pdfModuleRetry?'?retry='+pdfModuleRetry:''))}){
 const $=s=>document.querySelector(s),dialog=$('#planDialog'),canvas=$('#planCanvas'),ctx=canvas.getContext('2d');
 setupPlanGuide();
 const source=document.createElement('canvas'),sx=source.getContext('2d',{willReadFrequently:true});
 let lines=[],pending=null,pointer=null,pdf=null,pdfTask=null,renderTask=null,epoch=0,busy=false,undo=[],redo=[],hasSource=false,cad=null,cadAbort=null,cadDirty=false,zoom=1,loadingImage=null,imageURL=null,fromModel=false,sourceAspect=null,sourceWall='#e9e4d8',calibration=null,lastBuiltDesign=null,pendingSnapshot=null;
 let roomsReviewed=false,reviewedPolygons='',needsRoomRebuild=false,selectedPDFPage='',hasPhysicalScale=false;
 const outlineSignature=()=>JSON.stringify((semantic?.candidates()??[]).filter(c=>c.state!=='rejected'&&c.polygon).map(c=>c.polygon));
 let exclusions=[],exclusionPreview=null,semantic,topology;
 const comparison=setupPlanComparison({onChange:()=>{pending=null;pointer=null;if($('#planCompare').checked)$('#planShowOriginal').checked=false;canvas.style.touchAction=$('#planTool').value==='pan'?'pan-x pan-y':'none';draw();}});
 const status=t=>{$('#planStatus').textContent=t;};
 function buildIssue(wallsOnly=false,automatic=false){
  if(busy&&!automatic||semantic?.busy)return '図面を読み取り中です。完了するまでお待ちください。';
  if(needsRoomRebuild&&!wallsOnly)return '部屋の輪郭を変更しました。「確認した部屋の輪郭で壁を組み直す」で2Dを再確認・採用してください。部屋候補を使わず確認する場合は「部屋名なしで3Dを表示」を選べます。';
  if(semantic?.isDrawing)return '部屋の輪郭を指定中です。「輪郭を閉じる」か「輪郭の指定を取り消す」を選んでください。';
  if(topology?.pending)return '壁の組み直しが確認待ちです。「この2D間取りを採用」または「取り消す」を選んでください。';
  if(exclusionPreview)return '線の除外が確認待ちです。「この範囲を除外」または「キャンセル」を選んでください。';
  if(cadDirty)return 'CAD設定を変更しています。「CAD設定を反映」を押してください。';
  if(!lines.length)return '壁の線がありません。図面データを取り込み、壁線を確認してください。';
  const known=+$('#planKnownLength').value;
  if(calibration&&(!Number.isFinite(known)||known<.1||known>60||known/calibration.unitLength<1||known/calibration.unitLength>60))return '実寸の設定を確認してください。既知の長さは0.1〜60m、計算後の図面幅は1〜60mです。';
  if(!wallsOnly&&semantic?.pending)return '部屋候補に確認待ちがあります。候補を確認するか、「部屋名なしで3Dを表示」を選べます。';
  return '';
 }
 function controls(){
  const locked=busy||!!semantic?.busy||!!semantic?.isDrawing;
  const ready=source.width>=8;
  $('#planAutoPreview').disabled=locked||$('#planReadLabels').checked;
  $('#planQuick3D').hidden = !ready || !!cad || fromModel;
  $('#planQuick3D').disabled = !!buildIssue(!!semantic?.pending || needsRoomRebuild);
  const issue=buildIssue();$('#planBuild').disabled=!!issue;
  $('#planBuildReason').textContent=issue;$('#planBuildReason').hidden=!issue;
  $('#planReviewPending').hidden=!semantic?.pending;$('#planReviewPending').disabled=locked;
  $('#planBuildWalls').hidden=!(semantic?.pending||needsRoomRebuild);$('#planBuildWalls').disabled=!!buildIssue(true);
  $('#planBuildWallsNote').hidden=!(semantic?.pending||needsRoomRebuild);$('#planBuildWallsNote').textContent='現在の壁線だけで仮表示します。部屋の輪郭・名前は反映せず、床は四角形になります。候補の編集は保持し、後から続けられます。';
  for(const id of ['planExtent','planDoorSpan','planExclude','planShowOriginal','planQuickCrop','planStrongLines'])$('#'+id).disabled=locked||!ready;
  $('#planShowOriginal').disabled=locked||!ready||fromModel;
  $('#planCompare').disabled=locked||!ready||fromModel||!!cad;
  $('#planApplyExclusion').disabled=locked||!exclusionPreview?.removed.length;
  $('#planDetect').disabled=locked||!ready||fromModel;
  for(const id of ['planFile','planPage','cadApply','cadLayers','cadUnit','cadScale','planTool','planDoorWidth','planWindowWidth'])$('#'+id).disabled=locked;
  for(const id of ['planThreshold','planMinLength','planThinLines'])$('#'+id).disabled=locked||!!cad||fromModel;
  $('#planUndo').disabled=locked||!undo.length;$('#planRedo').disabled=locked||!redo.length;
  $('#planZoomIn').disabled=!ready||zoom>=4;$('#planZoomOut').disabled=!ready||zoom<=1;$('#planZoomFit').disabled=!ready;
 }
 const setBusy=v=>{busy=v;controls();semantic?.render();topology?.render();};
 function setZoom(value){
  const viewport=$('#planViewport'),old=zoom;zoom=Math.max(1,Math.min(4,value));
  const cx=(viewport.scrollLeft||0)+(viewport.clientWidth||0)/2,cy=(viewport.scrollTop||0)+(viewport.clientHeight||0)/2;
  canvas.style.width=`${zoom*100}%`;canvas.style.maxWidth='none';
  viewport.scrollLeft=Math.max(0,cx*zoom/old-(viewport.clientWidth||0)/2);viewport.scrollTop=Math.max(0,cy*zoom/old-(viewport.clientHeight||0)/2);
  if(zoom===1)viewport.scrollLeft=viewport.scrollTop=0;
  comparison.zoom(zoom);
  $('#planZoomValue').textContent=`${Math.round(zoom*100)}%`;controls();
 }
 const savedFields=['planName','planWidth','planHeight','planThickness','planRoof','planKnownLength','planThreshold','planMinLength','planThinLines','planExtentWidth','planExtentDepth','cadUnit','cadScale'];
 function snapshotEditor(){return {hasPhysicalScale,selectedPDFPage,roomsReviewed,needsRoomRebuild,semantic:semantic.snapshot(),width:source.width,height:source.height,pixels:source.width>=8?sx.getImageData(0,0,source.width,source.height):null,lines:structuredClone(lines),exclusions:structuredClone(exclusions),undo:[...undo],redo:[...redo],calibration:calibration&&{...calibration},hasSource,cad,cadDirty,fromModel,sourceAspect,sourceWall,pdf,pdfTask,zoom,fields:Object.fromEntries(savedFields.map(id=>[id,$('#'+id).type==='checkbox'?$('#'+id).checked:$('#'+id).value])),sourceInfo:$('#planSourceInfo').textContent,cadHidden:$('#cadOptions').hidden,pageHidden:$('#planPageRow').hidden,pageOptions:[...$('#planPage').children].map(o=>({value:o.value,text:o.textContent})),pageValue:$('#planPage').value};}
 function restoreEditor(s){if(!s)return;hasPhysicalScale=!!s.hasPhysicalScale;selectedPDFPage=s.selectedPDFPage||'';roomsReviewed=!!s.roomsReviewed;needsRoomRebuild=!!s.needsRoomRebuild;source.width=s.width;source.height=s.height;semantic.restore(s.semantic);reviewedPolygons=outlineSignature();if(s.pixels)sx.putImageData(s.pixels,0,0);lines=s.lines;exclusions=s.exclusions;exclusionPreview=null;undo=s.undo;redo=s.redo;calibration=s.calibration;hasSource=s.hasSource;cad=s.cad;cadDirty=s.cadDirty;fromModel=s.fromModel;sourceAspect=s.sourceAspect;sourceWall=s.sourceWall;pdf=s.pdf;pdfTask=s.pdfTask;for(const [id,value] of Object.entries(s.fields)){const el=$('#'+id);if(el.type==='checkbox')el.checked=value;else el.value=value;}$('#planSourceInfo').textContent=s.sourceInfo;$('#cadOptions').hidden=s.cadHidden;$('#planPageRow').hidden=s.pageHidden;$('#planPage').replaceChildren();for(const o of s.pageOptions){const option=document.createElement('option');option.value=o.value;option.textContent=o.text;$('#planPage').append(option);}$('#planPage').value=s.pageValue;setZoom(s.zoom);draw();}
 function cancelRead(){
  if(!busy)return;
  ++epoch;cadAbort?.abort();cadAbort=null;
  renderTask?.cancel();renderTask=null;const task=pdfTask;pdfTask=null;pdf=null;
  if(task&&task!==pendingSnapshot?.pdfTask)Promise.resolve(task.destroy()).catch(()=>{});
  if(loadingImage)loadingImage.src='';loadingImage=null;if(imageURL)URL.revokeObjectURL(imageURL);imageURL=null;
  if(pendingSnapshot){restoreEditor(pendingSnapshot);pendingSnapshot=null;}else{clearEdits();source.width=source.height=1;$('#planPageRow').hidden=true;draw();}setBusy(false);
  status('図面の読み取りを中止しました。もう一度ファイルを選べます。');
 }
 function exclude(candidate,regions){const scale=(+$('#planWidth').value||10)/source.width,vertical=(+$('#planWidth').value||10)*(sourceAspect??source.height/source.width)/source.height;return excludePlanRegions(candidate,regions,{minLength:.031/Math.min(scale,vertical)});}
 function editState(){return JSON.stringify({lines,exclusions,roomsReviewed,needsRoomRebuild,semantic:semantic.snapshot()});}
 function restoreEditState(state){const parsed=JSON.parse(state);({lines,exclusions}=parsed);roomsReviewed=!!parsed.roomsReviewed;semantic.restore(parsed.semantic);needsRoomRebuild=!!parsed.needsRoomRebuild;reviewedPolygons=outlineSignature();pending=null;exclusionPreview=null;}
 function history(){undo.push(editState());if(undo.length>30)undo.shift();redo=[];semantic.invalidate();}
 function inferredRooms(){
  if(cad||fromModel||roomsReviewed||lines.length<4||lines.length>100||semantic?.annotations().length)return [];
  try{
   const rooms=traceRooms(lines,source.width,source.height);
   if(rooms.length>60||rooms.some(r=>r.holes.length)||rooms.reduce((a,r)=>a+r.area,0)<source.width*source.height*.55)return [];
   return rooms.map((r,i)=>{
    const polygon=r.polygon.map(p=>({x:p.x/source.width,y:p.y/source.height}));
    return {polygon,kind:'room',name:'区画'+(i+1),...polygonBounds(polygon),...interiorPoint(polygon)}
   });
  }catch{return []}
 }
 function draw(){
  $('#fixBar').hidden=source.width<8||!!cad;
  const outlines=inferredRooms();
  $('#useShapes').hidden=!outlines.length;
  $('#useShapes').textContent=outlines.length+'区画の床で3Dへ';
  $('#fixBuild').textContent=outlines.length?'仮床で3D':'3Dで確認';
  $('#fixSummary').textContent=['壁','ドア候補','窓候補'].map((t,i)=>t+' '+lines.filter(l=>l.kind===['wall','door','window'][i]).length).join('　');
  if(document.activeElement!==$('#fixWidth'))$('#fixWidth').value=$('#planWidth').value;
  $('#bare').textContent=$('#planShowOriginal').checked?'線を表示':'原図';
  for(const b of dialog.querySelectorAll('[data-fix]'))b.setAttribute('aria-pressed',b.dataset.fix===$('#planTool').value);
  $('#fixHint').textContent=({wall:'壁の両端をタップ',doorSpan:'通り道の両端をタップ',erase:'消す線をタップ',pan:'赤は壁、橙はドア、青は窓。全幅を実寸に合わせてください。'})[$('#planTool').value]||'';

  if(roomsReviewed&&reviewedPolygons!==outlineSignature()){roomsReviewed=false;needsRoomRebuild=true;}
  topology?.render();
  canvas.hidden=source.width<8;canvas.width=source.width;canvas.height=source.height;ctx.drawImage(source,0,0);ctx.lineWidth=Math.max(2,source.width/400);
  if(!$('#planShowOriginal').checked){
  if(outlines.length){
   for(const [i,r] of outlines.entries()){
    ctx.fillStyle=['#21867d29','#bf843e32','#436ec233','#935fa830'][i%4];
    ctx.beginPath();for(const p of r.polygon)ctx.lineTo(p.x*source.width,p.y*source.height);ctx.closePath();ctx.fill();
   }
  }
  semantic?.draw(ctx);
  for(const l of topology?.preview??exclusionPreview?.lines??lines){ctx.strokeStyle=l.kind==='door'?'#d07a13':l.kind==='window'?'#2283b4':'#e13447';ctx.beginPath();ctx.moveTo(l.x1,l.y1);ctx.lineTo(l.x2,l.y2);ctx.stroke();}
  if(exclusionPreview){ctx.strokeStyle='#727b81';for(const l of exclusionPreview.removed){ctx.beginPath();ctx.moveTo(l.x1,l.y1);ctx.lineTo(l.x2,l.y2);ctx.stroke();}}
  for(const r of [...exclusions,...(exclusionPreview?[exclusionPreview.rect]:[])]){ctx.strokeStyle='#94631b';ctx.beginPath();ctx.moveTo(r.left,r.top);ctx.lineTo(r.right,r.top);ctx.lineTo(r.right,r.bottom);ctx.lineTo(r.left,r.bottom);ctx.lineTo(r.left,r.top);ctx.stroke();}
  topology?.draw(ctx);
  }
  if(pending){ctx.fillStyle='#305cda';ctx.beginPath();ctx.arc(pending.x,pending.y,6,0,Math.PI*2);ctx.fill();}
  $('#planCount').textContent=`検出・編集済み：${lines.length} 本（赤：壁／橙：出入口／青：窓）${pending?' ／ 1点目を選択しました。もう一方の点をタップしてください。':''}`;
  $('#planReviewTools').hidden=fromModel||!!cad||!rasterReviewNeeded(lines);
  $('#planExclusionReview').hidden=!exclusionPreview;
  $('#planExclusionSummary').textContent=exclusionPreview?`灰色の ${exclusionPreview.removed.length} 区間を壁から除外します。赤い線は残ります。実際の壁まで灰色になっていないか確認してください。除外で残る3cm未満の短い断片も除きます。`:'';
  $('#planExcludedCount').textContent=exclusions.length?`除外範囲：${exclusions.length} か所（再解析でも維持${undo.length?'・「戻す」で取り消せます':''}）`:'';
  const width=+$('#planWidth').value,depth=width*(sourceAspect??source.height/source.width);$('#planDimensions').textContent=source.width>=8&&Number.isFinite(width)&&Number.isFinite(depth)?`図面全体：幅 ${width.toFixed(3)} m × 奥行 ${depth.toFixed(3)} m`:'';
  comparison.render(source,{unavailableReason:fromModel||cad?'原図画像がないため比較できません。画像またはPDFの図面を取り込むと使えます。':'',available:source.width>=8&&!fromModel&&!cad,locked:busy||!!semantic?.busy||!!semantic?.isDrawing,zoom});
  controls();semantic?.render();
 }
 function clearEdits(){hasPhysicalScale=false;roomsReviewed=false;needsRoomRebuild=false;reviewedPolygons='';topology?.reset();semantic?.reset();lines=[];undo=[];redo=[];pending=null;pointer=null;calibration=null;exclusions=[];exclusionPreview=null;$('#planShowOriginal').checked=false;}
 function safeTool(){pending=null;pointer=null;exclusionPreview=null;$('#planTool').value='pan';canvas.style.touchAction='pan-x pan-y';canvas.style.cursor='grab';}
 function applyCalibration(){
  if(!calibration)return;
  const metres=+$('#planKnownLength').value,width=metres/calibration.unitLength;
  if(!Number.isFinite(metres)||metres<.1||metres>60||!Number.isFinite(width)||width<1||width>60){status('既知の長さは0.1〜60m、計算後の図面幅は1〜60mにしてください。');controls();return;}
  hasPhysicalScale=true;$('#planWidth').value=width.toFixed(3);draw();status(`選んだ2点の間を ${metres} m として、図面全体の幅を ${width.toFixed(3)} m に設定しました。`);
 }
 function detect(){
  if(fromModel){status('この編集は3Dの壁を直接扱います。再解析は不要です。');return;}
  if(cad){applyCAD();return;}
  const candidate=detectLayoutWalls(sx.getImageData(0,0,source.width,source.height),{threshold:+$('#planThreshold').value,minLength:+$('#planMinLength').value,merge:Math.max(2,Math.min(source.width,source.height)*.012),minStroke:$('#planThinLines').checked?1:2});
  history();roomsReviewed=false;lines=exclude(candidate,exclusions).lines;pending=null;exclusionPreview=null;draw();status(rasterReviewNeeded(lines)?`${lines.length}本の線を検出しました。寸法線や家具が混ざっている可能性があるため、自動3D化を止めました。「建物だけ切り抜く」で建物の対角2点を選び、不要な線を確認してください。`:(lines.length?'壁の候補を検出しました。ドアは未設定です。原図と見比べて壁の欠けを補い、寸法線・家具を除き、ドアと実寸を確認してください。':'壁の線が見つかりません。読み取り濃さを上げるか、「壁を追加」で補ってください。'));
 }
 function applyCAD(){
  try{
   const selected=[...$('#cadLayers').selectedOptions].map(o=>o.value),unit=$('#cadUnit').value;
   const preview=cadPreview(cad,selected,{metresPerUnit:unit==='manual'?null:+unit,paperScale:cad.format==='jww'?+$('#cadScale').value:1});
   source.width=preview.width;source.height=preview.height;sx.fillStyle='white';sx.fillRect(0,0,source.width,source.height);
   sx.lineWidth=1;sx.strokeStyle='#777';for(const l of preview.lines){sx.beginPath();sx.moveTo(l.x1,l.y1);sx.lineTo(l.x2,l.y2);sx.stroke();}
   clearEdits();lines=preview.lines;cadDirty=false;
   hasPhysicalScale=preview.worldWidth!==null;$('#planWidth').value=preview.worldWidth===null?'10':preview.worldWidth.toFixed(3);
   draw();status('CADの直線を取り込みました。赤い線・縮尺・横幅を確認し「修正を反映して3Dを表示」を押してください。'+(preview.worldWidth===null?'単位が不明のため横幅10mは仮の値です。2点で実寸を指定してください。':''));
  }catch(e){clearEdits();draw();status(e.message);}
 }
 function showCAD(result){
  cad=cadVectors(result.doc,result);$('#cadOptions').hidden=false;$('#cadLayers').replaceChildren();
  const preferred=cad.layers.filter(l=>l.visible&&/wall|壁|躯体/i.test(l.name));
  for(const layer of cad.layers){const o=document.createElement('option');o.value=layer.name;o.textContent=`${layer.name}（${layer.count}本）`;o.selected=preferred.length?preferred.includes(layer):layer.visible;$('#cadLayers').append(o);}
  $('#cadUnit').value=cad.format==='jww'?'0.001':cad.metresPerUnit===null?'manual':String(cad.metresPerUnit);
  $('#cadScale').value='100';$('#cadScaleRow').hidden=cad.format!=='jww';
  const excluded=Object.entries(cad.skipped).map(([type,n])=>`${type} ${n}個`).join('、');
  $('#cadNotice').textContent=[...cad.notices,'曲線・文字・寸法・外部参照・3Dソリッドは壁にしません。斜めの直線とブロック内の直線に対応します。',excluded?'除外した図形：'+excluded:'',cad.format==='jww'?'縮尺は仮に1/100です。原図の縮尺へ変更してください。':'CAD単位が正しいか原図の寸法と照合してください。'].filter(Boolean).join(' ');
  applyCAD();
 }
 function editCurrentModel(){
  try{
   const snapshot=planEditorSnapshot(getDesign());cancelRead();++epoch;
   const task=pdfTask;pdfTask=null;pdf=null;Promise.resolve(task?.destroy()).catch(()=>{});
   cad=null;cadDirty=false;cadAbort=null;fromModel=true;hasSource=true;sourceAspect=snapshot.design.depth/snapshot.design.width;sourceWall=snapshot.design.wall;
   $('#cadOptions').hidden=true;$('#planPageRow').hidden=true;clearEdits();hasPhysicalScale=true;safeTool();
   source.width=snapshot.pixelWidth;source.height=snapshot.pixelHeight;sx.fillStyle='white';sx.fillRect(0,0,source.width,source.height);lines=snapshot.lines;
   lastBuiltDesign=JSON.stringify(snapshot.design);selectedPDFPage='';semantic.loadAnnotations(snapshot.design.annotations);roomsReviewed=!!snapshot.design.roomsReviewed;needsRoomRebuild=false;reviewedPolygons=outlineSignature();
   for(const [id,key]of Object.entries({planName:'name',planWidth:'width',planHeight:'height',planThickness:'thickness',planRoof:'roof'}))$('#'+id).value=String(snapshot.design[key]);
   $('#planSourceInfo').textContent=`編集中：${snapshot.design.name||'名前なし'} の3Dの壁（原図の画像は含みません）`;
   setZoom(1);draw();status('表示中の3Dから壁・窓・出入口を読み込みました。修正後に「修正を反映して3Dを表示」を押してください。保存済みの案は上書きしません。');
   onOpen();dialog.showModal();
  }catch(e){status(e.message);if(!dialog.open){onOpen();dialog.showModal();}}
 }
 function buildPreview(automatic=false,wallsOnly=false,estimateOpenings=false,shapes=null){
  const issue=buildIssue(wallsOnly,automatic);if(issue){status(issue);return;}
  if(automatic&&($('#planReadLabels').checked||!dialog.open||!$('#planAutoPreview').checked||!lines.length||!cad&&!fromModel&&rasterReviewNeeded(lines)))return;
  try{
   let modelLines = lines;
   if (estimateOpenings && !roomsReviewed && !cad && !fromModel) {
    const width = +$('#planWidth').value;
    const scaleY = width * (sourceAspect ?? source.height/source.width) / source.height;
    const pixels = sx.getImageData(0,0,source.width,source.height);
    const guesses = openingCandidates(lines,width/source.width,scaleY,pixels)
     .filter(o => o.kind === 'window' || o.evidence.includes('開閉円弧'));
    if (guesses.length + lines.length <= 400) modelLines = lines.concat(guesses);
   }
   const d=makePlanDesign(modelLines,source.width,source.height,{name:$('#planName').value,width:+$('#planWidth').value,depth:sourceAspect===null?undefined:+$('#planWidth').value*sourceAspect,wall:sourceWall,height:+$('#planHeight').value,thickness:+$('#planThickness').value,roof:$('#planRoof').value,roomsReviewed:!!shapes||(!wallsOnly&&roomsReviewed),annotations:shapes??(wallsOnly?[]:semantic.annotations())});
   if(hasPhysicalScale&&d.name.startsWith('仮寸法・'))d.name=d.name.slice(4);
   onBuild(d,{automatic, inferredOpenings: modelLines.length-lines.length, floorPlan: cad || fromModel ? null : source});lastBuiltDesign=JSON.stringify(d);status('3Dを生成しました。ページ・壁線・実寸を確認し、必要に応じて修正して更新してください。');$('#openPlanImport').textContent='図面を選ぶ・読取結果を修正';setBusy(false);dialog.close();
  }catch(e){status('3D化できませんでした。壁線と寸法を修正してください。'+e.message);}
 }
 async function renderPage({auto=false,unconfirmed=false}={}){
  const pageNumber=+$('#planPage').value;if(!pdf||!Number.isInteger(pageNumber)||pageNumber<1||pageNumber>pdf.numPages)return;
  const id=++epoch;setBusy(true);status('PDFのページを読み込んでいます…');
  try{
   const page=await pdf.getPage(pageNumber);if(id!==epoch)return;
   const view=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(2,1200/Math.max(view.width,view.height))});
   // Render off-screen: a cancelled task must never overwrite a restored source.
   const pageCanvas=document.createElement('canvas');pageCanvas.width=Math.ceil(viewport.width);pageCanvas.height=Math.ceil(viewport.height);
   renderTask=page.render({canvasContext:pageCanvas.getContext('2d'),viewport,background:'#ffffff'});await renderTask.promise;if(id!==epoch)return;renderTask=null;
   let tokens=[];try{tokens=await pdfPlanTokens(page,viewport);}catch{}if(id!==epoch)return;
   clearEdits();source.width=pageCanvas.width;source.height=pageCanvas.height;sx.drawImage(pageCanvas,0,0);sourceAspect=null;$('#planWidth').value='10';safeTool();setZoom(1);detect();semantic.setPDF(tokens);selectedPDFPage=String(pageNumber);
   setBusy(false);if($('#planReadLabels').checked)await semantic.analyze();if(id!==epoch)return;
   if(auto)buildPreview(true);else status(unconfirmed?'平面図と判定できませんでした。赤い壁線と実寸を確認してから「修正を反映して3Dを表示」を押してください。':`${pageNumber}ページ目を表示しました。このページの実寸を設定し、赤い壁線を確認してから「修正を反映して3Dを表示」を押してください。`);
   return true;
  }catch(e){if(id===epoch){renderTask=null;status('PDFを表示できませんでした。通信を確認して再度選ぶか、ページを読み込み直してください。');return false;}}finally{if(id===epoch)setBusy(false);}
 }
 async function changePage(){
  const requested=$('#planPage').value;
  if(busy||semantic.busy||requested===selectedPDFPage){$('#planPage').value=selectedPDFPage;return;}
  if(source.width>=8&&!window.confirm('別のページに切り替えると、現在のページの壁・部屋・実寸の編集を置き換えます。続けますか？')){$('#planPage').value=selectedPDFPage;return;}
  const previous=snapshotEditor();previous.pageValue=selectedPDFPage;pendingSnapshot=previous;
  const ok=await renderPage();
  if(pendingSnapshot!==previous)return; // Closed or superseded while rendering.
  pendingSnapshot=null;
  if(ok!==true){restoreEditor(previous);status('ページを読み込めませんでした。元のページと壁・部屋・実寸の編集を保持しました。通信を確認して再度ページを選んでください。');}
 }
 async function load(file,instant=false){
  if(!file)return;if(file.size>25*1024*1024){status('25MB以下のPDF・画像・CADを選んでください。');return;}
  if(hasSource&&source.width>=8&&!window.confirm('現在の図面の編集を新しいファイルに置き換えます。続けますか？'))return;
  const previous=snapshotEditor();pendingSnapshot=previous;const previousTask=pdfTask;selectedPDFPage='';
  cadAbort?.abort();cadAbort=null;cad=null;cadDirty=false;fromModel=false;sourceAspect=null;sourceWall='#e9e4d8';$('#planSourceInfo').textContent='編集中の図面：'+file.name;$('#cadOptions').hidden=true;const id=++epoch;setBusy(true);if(hasSource)$('#planWidth').value='10';hasSource=true;clearEdits();safeTool();source.width=source.height=1;setZoom(1);sx.fillStyle='white';sx.fillRect(0,0,1,1);draw();$('#planName').value=file.name.replace(/\.[^.]+$/,'').slice(0,40);$('#planPageRow').hidden=true;status('図面を読み込んでいます…');
  try{
   renderTask?.cancel();renderTask=null;pdfTask=null;pdf=null;
   if(/\.(dxf|dwg|jww)$/i.test(file.name)){cadAbort=new AbortController();const result=await loadCAD(file,{signal:cadAbort.signal,onProgress:t=>{if(id===epoch)status(t);}});if(id!==epoch)return;showCAD(result);pendingSnapshot=null;Promise.resolve(previousTask?.destroy()).catch(()=>{});return;}
   if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
    status('PDF表示機能を準備しています（初回は通信が必要です）…');
    const lib=await loadPDF();if(id!==epoch)return;
    lib.GlobalWorkerOptions.workerSrc=PDF_BASE+'build/pdf.worker.mjs'+(pdfModuleRetry?'?retry='+pdfModuleRetry:'');
    const bytes=await file.arrayBuffer();if(id!==epoch)return;const task=lib.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,cMapUrl:PDF_BASE+'cmaps/',cMapPacked:true,standardFontDataUrl:PDF_BASE+'standard_fonts/'});
    pdfTask=task;task.onPassword=()=>{Promise.resolve(task.destroy()).catch(()=>{});};const loaded=await task.promise;if(id!==epoch)return;pdf=loaded;
    const chosen=await chooseFloorPlanPage(pdf,(n,total)=>status(`平面図のページを探しています… ${n}/${total}`),()=>id===epoch);if(id!==epoch)return;
    $('#planPage').replaceChildren();if(!chosen.matched&&pdf.numPages>1){const option=document.createElement('option');option.value='';option.textContent='平面図のページを選んでください';$('#planPage').append(option);}
    for(let i=1;i<=pdf.numPages;i++){const o=document.createElement('option');o.value=i;o.textContent=`${i} / ${pdf.numPages} ページ`;$('#planPage').append(o);}$('#planPageRow').hidden=false;
    if(!chosen.matched&&pdf.numPages>1){$('#planPage').value='';status('平面図のページを特定できませんでした。ページを選ぶと壁線を確認できます。');pendingSnapshot=null;Promise.resolve(previousTask?.destroy()).catch(()=>{});return;}
    $('#planPage').value=String(chosen.pageNumber);if(await renderPage({auto:chosen.matched,unconfirmed:!chosen.matched})===false)throw Error('PDFページを表示できませんでした。');pendingSnapshot=null;Promise.resolve(previousTask?.destroy()).catch(()=>{});return;
   }
   if(!/^image\/(png|jpeg|webp)$/.test(file.type)&&!(/\.(png|jpe?g|webp)$/i.test(file.name)))throw Error('PDF・JPG・PNG・WebP・DXF・DWG・JWWに対応しています。');
   const url=URL.createObjectURL(file);
   try{const img=new Image();loadingImage=img;imageURL=url;img.src=url;await img.decode();if(id!==epoch)return;if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>50000000)throw Error('画像が大きすぎます。縮小して読み込んでください。');const scale=Math.min(1,Math.min(1600/Math.max(img.naturalWidth,img.naturalHeight),Math.sqrt(1900000/(img.naturalWidth*img.naturalHeight))));source.width=Math.max(8,Math.round(img.naturalWidth*scale));source.height=Math.max(8,Math.round(img.naturalHeight*scale));sx.fillStyle='white';sx.fillRect(0,0,source.width,source.height);sx.drawImage(img,0,0,source.width,source.height);}finally{URL.revokeObjectURL(url);if(imageURL===url){imageURL=null;loadingImage=null;}}
   draw();
   let traced=false;
   if(instant||$('#inkTrace').checked){
    const raw=sx.getImageData(0,0,source.width,source.height),band=drawingBand(raw);
    const start=band?.top??0;
    let found=[];
    try{found=trace(band?sx.getImageData(0,start,source.width,band.height):raw)}catch(err){if(err.code!=='PLAN_LINE_LIMIT')throw err}
    if(found.length>=6&&found.length<=400){
     const xs=found.flatMap(l=>[l.x1,l.x2]),ys=found.flatMap(l=>[l.y1,l.y2]);
     const x=Math.floor(Math.min(...xs)),y=Math.floor(Math.min(...ys)),w=Math.ceil(Math.max(...xs))-x+1,h=Math.ceil(Math.max(...ys))-y+1;
     if(w>=40&&h>=40){
      const crop=sx.getImageData(x,y+start,w,h);
      source.width=w;source.height=h;sx.putImageData(crop,0,0);
      lines=found.map(l=>({...l,x1:l.x1-x,x2:l.x2-x,y1:l.y1-y,y2:l.y2-y}));
      traced=true;draw();status('外周候補で切り抜きました。欠けがあれば濃い壁の推定を外して再読込してください。全幅は仮の10mです。');
      $('#fixBar').scrollIntoView({block:'start'});
     }
    }
   }
   try{if(!traced)detect();}catch(error){
    if(error.code!=='PLAN_LINE_LIMIT')throw error;
    setBusy(false);pendingSnapshot=null;Promise.resolve(previousTask?.destroy()).catch(()=>{});
    $('#planQuickCrop').click();
    status('画像を読み込みました。線が多すぎるため、建物だけを左上・右下の2点で囲んでください。その後、再解析してください。');
    return;
   }
   setBusy(false);
   if(instant){
    const shapes=inferredRooms();
    if(shapes.length && lines.length<=100){
     const gaps=lines.filter(l=>l.kind==='door').map(l=>Math.hypot(l.x1-l.x2,l.y1-l.y2)).sort((a,b)=>a-b);
     const span=gaps.length ? 0.9*source.width/gaps[Math.floor(gaps.length/2)]:10;
     const width=span>=2&&span<=60&&span*source.height/source.width<=60?span:10;
     $('#planWidth').value=width.toFixed(2);hasPhysicalScale=false;
     $('#planName').value='仮寸法・'+$('#planName').value.slice(0,32);
     draw();buildPreview(false,false,false,shapes);
    }else{
     $('#fixHint').textContent='輪郭を確認してください。赤い線を補い、ドアと全幅を合わせてから3Dへ進めます。';
     $('#fixBar').scrollIntoView({block:'start'});
    }
    pendingSnapshot=null;Promise.resolve(previousTask?.destroy()).catch(()=>{});return;
   }
   if($('#planReadLabels').checked)await semantic.analyze();if(id!==epoch)return;buildPreview(true);pendingSnapshot=null;Promise.resolve(previousTask?.destroy()).catch(()=>{});
  }catch(e){if(id!==epoch&&!(id+1===epoch&&pendingSnapshot===previous))return;if(file.type==='application/pdf'||/\.pdf$/i.test(file.name))pdfModuleRetry++;if(pdfTask&&pdfTask!==previousTask)Promise.resolve(pdfTask.destroy()).catch(()=>{});restoreEditor(previous);pendingSnapshot=null;const hint=file.type==='application/pdf'||/\.pdf$/i.test(file.name)?'通信を確認して同じPDFを再選択してください。直らない場合はこのページを再読み込みしてください。':/\.(png|jpe?g|webp)$/i.test(file.name)?'画像の形式と破損の有無を確認してください。':/\.(dxf|dwg|jww)$/i.test(file.name)?'CADの形式と対応版を確認してください。':'対応形式はPDF・JPG・PNG・WebP・DXF・DWG・JWWです。';status('読み込めませんでした。元の図面と編集内容を保持しました。'+hint);}finally{if(id===epoch)setBusy(false);}
 }
 function point(e){const r=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(source.width-1,(e.clientX-r.left)*source.width/r.width)),y:Math.max(0,Math.min(source.height-1,(e.clientY-r.top)*source.height/r.height))};}
 function applyPoint(p){
  const tool=$('#planTool').value;if(tool==='pan'||$('#planShowOriginal').checked)return;
  if(topology?.pending){status('壁の組み直しを採用するか取り消してから編集してください。');return;}
  if(tool==='roomPolygon'){semantic.addPoint(p);return;}
  if(exclusionPreview){status('除外する線を確認し「この範囲を除外」か「キャンセル」を押してください。');return;}
  if(tool==='extent'||tool==='semantic'||tool==='doorSpan'||tool==='exclude'||tool==='crop'||tool==='wall'||tool==='scale'){
   if(!pending){pending=p;draw();return;}
   const a=pending;pending=null;
   if(tool==='semantic'){semantic.setRect(a,p);draw();return;}
   if(tool==='doorSpan'){
    const horizontal=Math.abs(p.x-a.x)>=Math.abs(p.y-a.y),end=(cad||fromModel)?p:{x:horizontal?p.x:a.x,y:horizontal?a.y:p.y};
    const width=+$('#planWidth').value,metres=planSegmentMetres(a,end,source.width,source.height,width,width*(sourceAspect??source.height/source.width));
    if(!Number.isFinite(metres)||metres<.3||metres>6)throw Error('ドア・通り道の幅は0.3〜6mにしてください。先に実寸を合わせてください。');
    const next=insertPlanDoor(lines,a,end,Math.max(3,(+$('#planThickness').value||.12)*source.width/width*1.5),.031*source.width/width);
    history();lines=next;draw();status(`幅 ${metres.toFixed(2)} m のドア・通り道を追加しました。3Dでは開いたドアとして表示します。開く向きは仮の表示です。「戻す」で取り消せます。`);return;
   }
   if(tool==='exclude'){const rect=reviewRect(a,p);exclusionPreview={rect,...exclude(lines,[rect])};$('#planShowOriginal').checked=false;draw();status(exclusionPreview.removed.length?'灰色の線が除外対象です。実際の壁は囲まないでください。確認後に反映できます。':'この範囲に除外する壁線はありません。窓と出入口は保持します。');$('#planExclusionReview').scrollIntoView?.({block:'nearest',behavior:'instant'});return;}
   if(tool==='crop'||tool==='extent'){
    const x=Math.floor(Math.min(a.x,p.x)),y=Math.floor(Math.min(a.y,p.y)),w=Math.floor(Math.abs(a.x-p.x)),h=Math.floor(Math.abs(a.y-p.y));if(w<30||h<30)throw Error('切り抜く範囲を広げてください。');
    const extentWidth=+$('#planExtentWidth').value,extentDepth=+$('#planExtentDepth').value;if(tool==='extent'&&(!Number.isFinite(extentWidth)||!Number.isFinite(extentDepth)||extentWidth<1||extentWidth>60||extentDepth<1||extentDepth>60))throw Error('建物の幅・奥行を1〜60mで入力してください。');
    const semantics=semantic.snapshot();const pixels=sx.getImageData(x,y,w,h);const previousWidth=source.width,previousHeight=source.height,keepScale=hasPhysicalScale;if(sourceAspect!==null)sourceAspect*=h/previousHeight*previousWidth/w;source.width=w;source.height=h;sx.putImageData(pixels,0,0);$('#planWidth').value=(+$('#planWidth').value*(keepScale?w/previousWidth:1)).toFixed(3);const cropped=clipCADLines(lines,x,y,w,h,{boundaryTolerance:cad||fromModel?0:1.5}),croppedExclusions=cropReviewRegions(exclusions,x,y,w,h);clearEdits();hasPhysicalScale=keepScale;semantic.restore(semantics);semantic.crop(x,y,w,h);if(tool==='extent'){hasPhysicalScale=true;$('#planWidth').value=String(extentWidth);sourceAspect=extentDepth/extentWidth;}lines=cropped;exclusions=croppedExclusions;safeTool();draw();
    if(!lines.length&&!cad&&!fromModel){status('切り抜きました。「'+$('#planDetect').textContent+'」で壁を検出し、出入口と実寸を確認してください。');return;}
    status('編集した壁・開口部・除外範囲を保持して切り抜きました。'+(rasterReviewNeeded(lines)&&!cad&&!fromModel?'まだ線が多いため「線幅で絞る」を試し、赤い線を確認してください。':'赤い壁線と図面の横幅を実寸に合わせてください。')+'元に戻すには元の図面か表示中の3Dから読み直してください。');return;
   }
   if(tool==='scale'){const length=Math.hypot(a.x-p.x,a.y-p.y),unitLength=planSegmentMetres(a,p,source.width,source.height,1,sourceAspect??source.height/source.width);if(length<10||!Number.isFinite(unitLength)||unitLength<=0)throw Error('既知の長さと2点を確認してください。');calibration={unitLength};applyCalibration();return;}
   if(Math.hypot(a.x-p.x,a.y-p.y)<6)throw Error('壁の線をもう少し長くしてください。');history();const horizontal=Math.abs(p.x-a.x)>=Math.abs(p.y-a.y);lines.push({x1:a.x,y1:a.y,x2:(cad||fromModel)?p.x:horizontal?p.x:a.x,y2:(cad||fromModel)?p.y:horizontal?a.y:p.y,kind:'wall'});
  }else{
   const hit=closestLine(lines,p.x,p.y,Math.max(8,source.width/canvas.getBoundingClientRect().width*15));if(!hit){status('編集する線をタップしてください。');return;}
   if(tool==='erase'){history();lines.splice(hit.index,1);}
   else if(tool==='solid'){if(lines[hit.index].kind==='wall'){status('この線はすでに壁です。');return;}history();lines[hit.index]={...lines[hit.index],kind:'wall'};}
   else if(tool==='door'||tool==='window'){const metres=+$(tool==='door'?'#planDoorWidth':'#planWindowWidth').value;if(!Number.isFinite(metres)||metres<.3||metres>6)throw Error('開口部の幅は0.3〜6mで指定してください。');const chosen=lines[hit.index],width=+$('#planWidth').value;if(!Number.isFinite(width)||width<=0)throw Error('図面の横幅を確認してください。');const physical=planSegmentMetres({x:chosen.x1,y:chosen.y1},{x:chosen.x2,y:chosen.y2},source.width,source.height,width,width*(sourceAspect??source.height/source.width));const span=metres*Math.hypot(chosen.x2-chosen.x1,chosen.y2-chosen.y1)/physical;const replacement=openParallelWalls(lines,hit,span,tool,(+$('#planThickness').value||.12)*1.5*source.width/(+$('#planWidth').value||10));history();lines=replacement;}
  }
  draw();status('編集しました。赤い線が実際の壁に合うように調整してください。');
 }
 semantic=setupSemanticReview({readOCR,getSource:()=>({canvas:source,width:source.width,height:source.height,canRead:source.width>=8&&!cad&&!fromModel&&!busy}),getLines:()=>lines,changed:()=>{draw();controls();},setTool:(tool,{scroll=true}={})=>{$('#planTool').value=tool;$('#planTool').onchange();if(scroll)$('#planViewport').scrollIntoView?.({block:'center',behavior:'instant'});},previewExclusion:rect=>{exclusionPreview={rect,...exclude(lines,[rect])};$('#planShowOriginal').checked=false;draw();$('#planExclusionReview').scrollIntoView?.({block:'nearest',behavior:'instant'});}});
 topology=setupTopologyReview({getImage:()=>fromModel||cad?null:sx.getImageData(0,0,source.width,source.height),getState:()=>({lines,candidates:semantic.candidates(),scale:(+$('#planWidth').value||10)/source.width,scaleY:(+$('#planWidth').value||10)*(sourceAspect??source.height/source.width)/source.height,thickness:+$('#planThickness').value,busy:busy||semantic.busy||semantic.isDrawing}),changed:draw,replaceLines:(next,{keepCandidates=false,reviewCandidates,opening}={})=>{if(busy||semantic.busy)return;const saved=semantic.snapshot();if(opening){const a={x:opening.x1,y:opening.y1},b={x:opening.x2,y:opening.y2};next=insertPlanDoor(lines,a,b,Math.max(3,(+$('#planThickness').value||.12)*source.width/(+$('#planWidth').value||10)*1.5));if(opening.kind==='window')next[next.length-1].kind='window';}history();lines=next;pending=null;exclusionPreview=null;if(keepCandidates){if(reviewCandidates)saved.candidates=reviewCandidates;semantic.restore(saved);roomsReviewed=true;needsRoomRebuild=false;reviewedPolygons=outlineSignature();}draw();}});
 $('#planExtent').onclick=()=>{if(!(+$('#planExtentWidth').value>=1&&+$('#planExtentWidth').value<=60&&+$('#planExtentDepth').value>=1&&+$('#planExtentDepth').value<=60)){status('先に建物の幅と奥行をm単位で入力してください。');return;}$('#planTool').value='extent';$('#planTool').onchange();status('入力した幅・奥行に対応する建物の左上と右下を選んでください。範囲外の寸法線・敷地線を除き、実寸を設定します。');$('#planViewport').scrollIntoView?.({block:'center',behavior:'instant'});};
 canvas.addEventListener('pointerdown',e=>{if(busy||semantic.busy||pointer!==null||$('#planTool').value==='pan'||$('#planShowOriginal').checked)return;e.preventDefault();pointer={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);});
 canvas.addEventListener('pointerup',e=>{if(e.pointerId!==pointer?.id)return;const start=pointer;pointer=null;if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>12)return;try{applyPoint(point(e));}catch(err){pending=null;draw();status(err.message);}});
 canvas.addEventListener('pointercancel',()=>{pointer=null;pending=null;draw();});
 canvas.addEventListener('lostpointercapture',()=>{pointer=null;});
 for(const b of dialog.querySelectorAll('[data-fix]'))b.onclick=()=>{
  if(busy||semantic.busy)return;
  $('#planShowOriginal').checked=false;$('#planTool').value=b.dataset.fix;$('#planTool').onchange();draw()
 };
 $('#fixWidth').oninput=e=>{$('#planWidth').value=e.target.value;$('#planWidth').dispatchEvent(new Event('input'))};
 $('#useShapes').onclick=()=>{
  const shapes=inferredRooms();
  if(!shapes.length||buildIssue()||!hasPhysicalScale){$('#fixHint').textContent=buildIssue()||'図の全幅を実寸で入力してください。';return}
  buildPreview(false,false,false,shapes);
 };
 $('#fixBuild').onclick=()=>{if(buildIssue()){status(buildIssue());$('#fixHint').textContent=buildIssue();return}buildPreview(false)};
 $('#undoFix').onclick=()=>$('#planUndo').click();
 $('#bare').onclick=()=>$('#planShowOriginal').click();
 $('#planFile').onchange=async e=>{const file=e.target.files[0];e.target.value='';await load(file);};$('#planPage').onchange=changePage;
 $('#planDetect').onclick=()=>{if(busy)return;try{detect();}catch(e){status(e.message);}};
 $('#planQuickCrop').onclick=()=>{$('#planTool').value='crop';$('#planTool').onchange();status('建物だけを囲むように、図面の左上と右下を順にタップしてください。');$('#planViewport').scrollIntoView?.({block:'center',behavior:'instant'});};
 $('#planStrongLines').onclick=()=>{if(busy||source.width<8)return;try{const candidate=detectWalls(sx.getImageData(0,0,source.width,source.height),{threshold:+$('#planThreshold').value,minLength:+$('#planMinLength').value,merge:Math.max(2,Math.min(source.width,source.height)*.012),minStroke:4});if(!candidate.length){status('太い線が見つかりません。元の赤い線を保持しました。');return;}history();roomsReviewed=false;lines=exclude(candidate,exclusions).lines;pending=null;exclusionPreview=null;draw();status(`線幅で ${lines.length} 本に絞りました。壁を認識した結果ではありません。家具が残ったり、必要な壁が消えたりするため、原図と照合してください。「戻す」で元に戻せます。`);}catch(e){status(e.message);}};
 $('#planDoorSpan').onclick=()=>{if(busy||source.width<8)return;$('#planTool').value='doorSpan';$('#planTool').onchange();status('原図の出入口の両端を2点で選んでください。既存の壁にも、線が途切れている隙間にも追加できます。実寸を先に合わせてください。');$('#planViewport').scrollIntoView?.({block:'center',behavior:'instant'});};
 $('#planExclude').onclick=()=>{if(busy||source.width<8)return;$('#planTool').value='exclude';$('#planTool').onchange();status('家具・畳・寸法線を囲む対角2点をタップしてください。壁と接する部分は小さく区切って選びます。すぐには削除されません。');$('#planViewport').scrollIntoView?.({block:'center',behavior:'instant'});};
 $('#planApplyExclusion').onclick=()=>{if(busy||!exclusionPreview?.removed.length)return;history();lines=exclusionPreview.lines;exclusions.push(exclusionPreview.rect);exclusionPreview=null;draw();status('選んだ範囲の線を除外しました。原図の画像・範囲外の線・窓・出入口は保持しています。続けて別の範囲を選ぶか「戻す」で取り消せます。');};
 $('#planCancelExclusion').onclick=()=>{exclusionPreview=null;pending=null;draw();status('除外を取り消しました。線は変更していません。');};
 $('#planShowOriginal').onchange=()=>{pending=null;pointer=null;if($('#planShowOriginal').checked)$('#planCompare').checked=false;canvas.style.touchAction=$('#planShowOriginal').checked||$('#planTool').value==='pan'?'pan-x pan-y':'none';draw();};
 $('#planTool').onchange=()=>{
  const requested=$('#planTool').value;
  if(requested==='roomPolygon'&&!semantic?.isDrawing){if(semantic?.startPolygon())return;safeTool();draw();status('先に「候補を手動追加」で部屋を作るか、編集する部屋候補を選んでください。');return;}
  if(requested==='semantic'&&!semantic?.hasSelection){safeTool();draw();status('先に「候補を手動追加」で部屋を作るか、編集する部屋候補を選んでください。');return;}
  pending=null;pointer=null;exclusionPreview=null;$('#planShowOriginal').checked=false;const pan=$('#planTool').value==='pan';canvas.style.touchAction=pan?'pan-x pan-y':'none';canvas.style.cursor=pan?'grab':'crosshair';draw();status(pan?'図面を指で動かして表示位置を変えられます。編集する時は操作を選び直してください。':'図面上をタップして編集します。拡大後は「図面を移動」で表示位置を変えられます。');};
 $('#planZoomIn').onclick=()=>setZoom(zoom+.5);$('#planZoomOut').onclick=()=>setZoom(zoom-.5);$('#planZoomFit').onclick=()=>setZoom(1);
 $('#planUndo').onclick=()=>{if(busy||!undo.length)return;redo.push(editState());restoreEditState(undo.pop());pending=null;draw();};
 $('#planRedo').onclick=()=>{if(busy||!redo.length)return;undo.push(editState());restoreEditState(redo.pop());pending=null;draw();};
 $('#cadApply').onclick=()=>{if(!busy&&cad)applyCAD();};
 for(const id of ['cadLayers','cadUnit','cadScale'])$('#'+id).onchange=()=>{cadDirty=true;controls();status('設定を変更しました。「CAD設定を反映」で線と実寸を更新してください。');};
 $('#editCurrentPlan').onclick=editCurrentModel;$('#planKnownLength').addEventListener('input',applyCalibration);$('#planWidth').addEventListener('input',()=>{calibration=null;const width=+$('#planWidth').value;if(Number.isFinite(width)&&width>=1&&width<=60)hasPhysicalScale=true;draw();});
 $('#planReadLabels').onchange=controls;$('#planBuild').onclick=()=>buildPreview(false);
 $('#planQuick3D').onclick=()=>buildPreview(false, !!semantic.pending || needsRoomRebuild, !lines.some(l=>l.kind!=='wall'));
 $('#planBuildWalls').onclick=()=>buildPreview(false,true);
 $('#planReviewPending').onclick=()=>semantic.reviewPending();
 dialog.addEventListener('instantplan',e=>{
  if(busy)return;
  safeTool();draw();onOpen();dialog.showModal();load(e.detail,true);
 });
 dialog.addEventListener('newdrawing',()=>{safeTool();draw();onOpen();dialog.showModal()});
 $('#openPlanImport').onclick=()=>{const current=getDesign();if(current?.version===2&&(lastBuiltDesign?JSON.stringify(current)!==lastBuiltDesign:!hasSource)){editCurrentModel();return;}safeTool();draw();onOpen();dialog.showModal();};$('#closePlanImport').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{semantic.cancel();cancelRead();pending=null;pointer=null;exclusionPreview=null;onClose();});
 source.width=source.height=1;sx.fillStyle='white';sx.fillRect(0,0,1,1);safeTool();draw();setZoom(1);
}
