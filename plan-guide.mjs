// Navigation does not claim that a step is complete or hide any editable data.
export function setupPlanGuide(){
 const $=s=>document.querySelector(s);
 const steps=[['guideExtent','planExtentStep'],['guideRooms','semanticReview'],['guideOpenings','planOpeningStep'],['guideReview','planFinalStep']];
 for(const [button,target]of steps){const b=$('#'+button);if(!b)continue;b.onclick=()=>{
  const destination=$('#'+target);if(!destination)return;
  for(const [id,section]of steps){$('#'+id)?.setAttribute?.('aria-pressed',String(id===button));$('#'+section)?.classList?.remove('guideTarget');}
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??true;
  destination.focus?.({preventScroll:true});destination.scrollIntoView?.({block:'start',behavior:reduced?'auto':'smooth'});
  if(!reduced)destination.classList?.add('guideTarget');
 };}
}
