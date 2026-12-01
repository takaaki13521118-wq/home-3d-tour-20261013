// The reference is read-only: all edit coordinates still belong to planCanvas.
export function setupPlanComparison({onChange}){
 const $=s=>document.querySelector(s),toggle=$('#planCompare'),layout=$('#planCompareLayout'),reference=$('#planOriginalViewport'),editor=$('#planViewport'),canvas=$('#planOriginalCanvas'),ctx=canvas.getContext('2d');
 let active=false;
 function sync(from,to){
  if(!active)return;
  for(const [position,size,client] of [['scrollLeft','scrollWidth','clientWidth'],['scrollTop','scrollHeight','clientHeight']]){
   const range=Math.max(0,(from[size]||0)-(from[client]||0)),target=Math.max(0,(to[size]||0)-(to[client]||0));
   const next=range?Math.max(0,Math.min(1,(from[position]||0)/range))*target:0;
   if(Math.abs((to[position]||0)-next)>.5)to[position]=next;
  }
 }
 reference.addEventListener('scroll',()=>sync(reference,editor),{passive:true});
 editor.addEventListener('scroll',()=>sync(editor,reference),{passive:true});
 toggle.onchange=()=>onChange();
 return {
  render(source,{available,locked,zoom}){
   toggle.disabled=locked||!available;active=toggle.checked&&available;
   layout.classList?.toggle('comparing',active);$('#planOriginalPane').hidden=!active;$('#planResultLabel').hidden=!active;$('#planCompareHint').hidden=!active;
   if(!active)return;
   canvas.width=source.width;canvas.height=source.height;ctx.drawImage(source,0,0);canvas.style.width=`${zoom*100}%`;sync(editor,reference);
  },
  zoom(value){canvas.style.width=`${value*100}%`;sync(editor,reference);}
 };
}
