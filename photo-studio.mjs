// Capture one frame at a higher pixel density, restoring the interactive
// renderer even if allocation, rendering or image encoding fails.
export function captureFrame(renderer,scene,camera,{width,height},maxEdge=2560){
 const ratio=renderer.getPixelRatio();
 const edge=Math.min(maxEdge,renderer.capabilities?.maxTextureSize??maxEdge,renderer.getContext()?.getParameter?.(0x84E8)??maxEdge);
 const scale=Math.min(edge/Math.max(width,height),Math.sqrt(5_000_000/(width*height)));
 try{
  renderer.setPixelRatio(scale);
  renderer.shadowMap.needsUpdate=true;
  renderer.render(scene,camera);
  const data=renderer.domElement.toDataURL('image/png');
  if(!data.startsWith('data:image/png'))throw Error('capture failed');
  return data;
 }finally{
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.needsUpdate=true;
 }
}
export function setupPhotoStudio({renderer,scene,camera,open,adjust,reset,notify}){
 const $=s=>document.querySelector(s),dialog=$('#photoDialog');
 let referenceURL=null;
 const status=$('#photoStatus'),preview=$('#photoPreview');
 const size=()=>({width:innerWidth,height:innerHeight});
 function renderPreview(){
  try{preview.src=captureFrame(renderer,scene,camera,size(),960);status.textContent='現在の視点の完成イメージ。仕上げ・家具・光は仮設定を含みます。';}
  catch{status.textContent='画像を作れませんでした。3D画面に戻って再度お試しください。';}
 }
 $('#openPhoto').onclick=()=>{
  open();dialog.showModal();renderPreview();
 };
 $('#closePhoto').onclick=()=>dialog.close();
 for(const name of ['photoExposure','photoLamp']){
  const input=$('#'+name);
  input.oninput=()=>{
   const n=Number(input.value);
   $('#'+name+'Value').textContent=n.toFixed(1)+'倍';
   adjust(Number($('#photoExposure').value),Number($('#photoLamp').value));
   renderPreview();
  };
 }
 $('#photoReset').onclick=()=>{
  $('#photoExposure').value=$('#photoLamp').value='1';
  $('#photoExposureValue').textContent=$('#photoLampValue').textContent='1.0倍';
  reset();renderPreview();
 };
 $('#photoOriginal').onerror=()=>{status.textContent='参考画像を表示できませんでした。JPEG・PNG・WebPの別の画像を選んでください。';};
 $('#photoReference').onchange=e=>{
  const f=e.target.files?.[0];if(!f)return;
  if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>10_000_000){
   status.textContent='参考画像は10MB以下のJPEG・PNG・WebPを選んでください。';e.target.value='';return;
  }
  if(referenceURL)URL.revokeObjectURL(referenceURL);
  referenceURL=URL.createObjectURL(f);
  $('#photoOriginal').src=referenceURL;$('#photoReferenceBox').hidden=false;
  status.textContent='参考画像と3Dの壁・窓・家具の位置や大きさを見比べてください。画像はこの端末内だけで表示します。';
 };
 $('#photoClear').onclick=()=>{
  if(referenceURL)URL.revokeObjectURL(referenceURL);
  referenceURL=null;$('#photoOriginal').removeAttribute('src');$('#photoReference').value='';$('#photoReferenceBox').hidden=true;renderPreview();
 };
 $('#photoSave').onclick=()=>{
  try{
   const data=captureFrame(renderer,scene,camera,size());
   preview.src=data;
   const a=document.createElement('a');a.href=data;a.download='住宅3D_完成イメージ.png';a.click();
   status.textContent='高解像度の画像を表示し、PNGの保存を開始しました（最長辺2560px）。携帯で保存されない場合は、上の画像を長押ししてください。';
  }catch{status.textContent='高解像度で保存できませんでした。標準画質をお試しください。';}
 };
 $('#photoSaveStandard').onclick=()=>{
  try{const a=document.createElement('a');a.href=captureFrame(renderer,scene,camera,size(),1280);a.download='住宅3D_完成イメージ_標準.png';a.click();notify('画像の保存を開始しました');}
  catch{status.textContent='保存できませんでした。3D画面に戻って再度お試しください。';}
 };
}
