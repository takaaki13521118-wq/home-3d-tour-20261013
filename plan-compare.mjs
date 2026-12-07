// The reference is read-only: all edit coordinates still belong to planCanvas.
export function setupPlanComparison({onChange}){
 const $=s=>document.querySelector(s),toggle=$('#planCompare'),layout=$('#planCompareLayout'),reference=$('#planOriginalViewport'),editor=$('#planViewport'),canvas=$('#planOriginalCanvas'),ctx=canvas.getContext('2d');
 let active=false,center=null,dimensions=null;
 const size=()=>[editor.clientWidth||0,editor.clientHeight||0,editor.scrollWidth||0,editor.scrollHeight||0];
 const sameSize=()=>dimensions&&size().every((v,i)=>Math.abs(v-dimensions[i])<.5);
 function remember(){dimensions=size();if(dimensions[2]>0&&dimensions[3]>0)center=[((editor.scrollLeft||0)+dimensions[0]/2)/dimensions[2],((editor.scrollTop||0)+dimensions[1]/2)/dimensions[3]];}
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{
  if(!active||!center||sameSize())return;
  for(const [i,pos,extent,client]of [[0,'scrollLeft','scrollWidth','clientWidth'],[1,'scrollTop','scrollHeight','clientHeight']])editor[pos]=Math.max(0,Math.min(Math.max(0,editor[extent]-editor[client]),center[i]*editor[extent]-editor[client]/2));
  sync(editor,reference);remember();
 }):null;
 observer?.observe(editor);

 function sync(from,to){
  if(!active)return;
  for(const [position,size,client] of [['scrollLeft','scrollWidth','clientWidth'],['scrollTop','scrollHeight','clientHeight']]){
   const range=Math.max(0,(from[size]||0)-(from[client]||0)),target=Math.max(0,(to[size]||0)-(to[client]||0));
   const next=range?Math.max(0,Math.min(1,(from[position]||0)/range))*target:0;
   if(Math.abs((to[position]||0)-next)>.5)to[position]=next;
  }
 }
 reference.addEventListener('scroll',()=>{if(observer&&!sameSize())return;sync(reference,editor);remember();},{passive:true});
 editor.addEventListener('scroll',()=>{if(observer&&!sameSize())return;sync(editor,reference);remember();},{passive:true});
 toggle.onchange=()=>onChange();
 return {
  render(source,{available,locked,zoom,unavailableReason}){
   if(!available&&!locked)toggle.checked=false;
   toggle.disabled=locked||!available;active=toggle.checked&&available;
   layout.classList?.toggle('comparing',active);$('#planOriginalPane').hidden=!active;$('#planResultLabel').hidden=!active;$('#planCompareHint').hidden=!active&&!unavailableReason;$('#planCompareHint').textContent=active?'原図は確認用です。「検出結果・編集」の図面で修正できます。拡大とスクロールは連動します。':unavailableReason||'';
   if(!active)return;
   canvas.width=source.width;canvas.height=source.height;ctx.drawImage(source,0,0);canvas.style.width=`${zoom*100}%`;sync(editor,reference);remember();
  },
  zoom(value){canvas.style.width=`${value*100}%`;sync(editor,reference);remember();}
 };
}
