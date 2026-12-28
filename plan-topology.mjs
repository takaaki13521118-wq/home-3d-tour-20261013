// Room topology in source-image coordinates. Suggestions never silently alter walls.
export const polygonArea=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-b.x*a.y;},0)/2;
export function inPolygon(p,x,y){let inside=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;}return inside;}
export const polygonBounds=p=>({left:Math.min(...p.map(a=>a.x)),right:Math.max(...p.map(a=>a.x)),top:Math.min(...p.map(a=>a.y)),bottom:Math.max(...p.map(a=>a.y))});
export function checkPolygon(p){
 if(!Array.isArray(p)||p.length<3||p.length>160||p.some(a=>!Number.isFinite(a.x)||!Number.isFinite(a.y)))throw Error('部屋の輪郭は3〜160点で指定してください。');
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const between=(a,b,c)=>Math.abs(cross(a,b,c))<1e-9&&c.x>=Math.min(a.x,b.x)-1e-9&&c.x<=Math.max(a.x,b.x)+1e-9&&c.y>=Math.min(a.y,b.y)-1e-9&&c.y<=Math.max(a.y,b.y)+1e-9;
 for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];if(Math.hypot(a.x-b.x,a.y-b.y)<1e-7)throw Error('輪郭の同じ点を重ねないでください。');for(let j=i+1;j<p.length;j++){if(j===i+1||i===0&&j===p.length-1)continue;const c=p[j],d=p[(j+1)%p.length];if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0||between(a,b,c)||between(a,b,d)||between(c,d,a)||between(c,d,b))throw Error('部屋の輪郭が交差しています。順に角を選び直してください。');}}
 if(Math.abs(polygonArea(p))<1e-8)throw Error('部屋の面積がありません。');return p;
}
export function interiorPoint(p){const r=polygonBounds(p);let best=null,clearance=-1;for(let j=0;j<25;j++)for(let i=0;i<25;i++){const x=r.left+(i+.5)/25*(r.right-r.left),y=r.top+(j+.5)/25*(r.bottom-r.top);if(!inPolygon(p,x,y))continue;let d=Infinity;for(let k=0;k<p.length;k++){const a=p[k],b=p[(k+1)%p.length],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));d=Math.min(d,Math.hypot(x-a.x-t*dx,y-a.y-t*dy));}if(d>clearance){best={x,y};clearance=d;}}return best;}

// Exact axis-aligned cell arrangement, rather than rays from a label to furniture.
// Doors/windows close a region only for identifying rooms, not for navigation.
export function traceRooms(lines,width,height){
 // Close explicitly marked openings at nearby wall endpoints for tracing only.
 // Walking geometry remains unchanged; do not bridge unmarked gaps.
 const walls=lines.filter(l=>l.kind==='wall'),gap=5;
 lines=lines.map(l=>{
  if(l.kind==='wall')return l;const horizontal=Math.abs(l.y1-l.y2)<.5,vertical=Math.abs(l.x1-l.x2)<.5;if(!horizontal&&!vertical)return l;
  const axis=horizontal?'x':'y',normal=horizontal?'y':'x',lo=Math.min(l[axis+'1'],l[axis+'2']),hi=Math.max(l[axis+'1'],l[axis+'2']);let at=(l[normal+'1']+l[normal+'2'])/2;
  const support=walls.filter(w=>Math.abs(w[normal+'1']-w[normal+'2'])<.5&&Math.abs(w[normal+'1']-at)<=gap&&Math.min(Math.abs(w[axis+'1']-lo),Math.abs(w[axis+'1']-hi),Math.abs(w[axis+'2']-lo),Math.abs(w[axis+'2']-hi))<=gap).sort((a,b)=>Math.abs(a[normal+'1']-at)-Math.abs(b[normal+'1']-at))[0];if(support)at=support[normal+'1'];
  const snap=value=>{const hits=[];for(const w of walls){const dn=w[normal+'2']-w[normal+'1'];if(Math.abs(dn)<.5){if(Math.abs(w[normal+'1']-at)<.01)hits.push(w[axis+'1'],w[axis+'2']);}else{const t=(at-w[normal+'1'])/dn;if(t>=0&&t<=1)hits.push(w[axis+'1']+t*(w[axis+'2']-w[axis+'1']));}}return hits.filter(v=>Math.abs(v-value)<=gap).sort((a,b)=>Math.abs(a-value)-Math.abs(b-value))[0]??value;};
  return {...l,[normal+'1']:at,[normal+'2']:at,[axis+'1']:snap(l[axis+'1']),[axis+'2']:snap(l[axis+'2'])};
 });
 const orth=lines.filter(l=>Math.abs(l.x1-l.x2)<.5||Math.abs(l.y1-l.y2)<.5);
 const unique=a=>[...new Set(a.map(v=>Math.round(v*100)/100))].sort((a,b)=>a-b);
 const xs=unique([-2,0,width,width+2,...orth.flatMap(l=>[l.x1,l.x2])]),ys=unique([-2,0,height,height+2,...orth.flatMap(l=>[l.y1,l.y2])]);
 if(xs.length>350||ys.length>350)return [];
 const nx=xs.length-1,ny=ys.length-1,h=new Set(),v=new Set();
 for(const l of orth){if(Math.abs(l.y2-l.y1)<.5){const j=ys.indexOf(Math.round(l.y1*100)/100);for(let i=0;i<nx;i++)if((xs[i]+xs[i+1])/2>Math.min(l.x1,l.x2)&&(xs[i]+xs[i+1])/2<Math.max(l.x1,l.x2))h.add(j*nx+i);}else{const i=xs.indexOf(Math.round(l.x1*100)/100);for(let j=0;j<ny;j++)if((ys[j]+ys[j+1])/2>Math.min(l.y1,l.y2)&&(ys[j]+ys[j+1])/2<Math.max(l.y1,l.y2))v.add(j*(nx+1)+i);}}
 const seen=new Uint8Array(nx*ny),rooms=[];
 for(let start=0;start<seen.length;start++){if(seen[start])continue;const cells=[start];seen[start]=1;let outside=false,area=0;
  for(let q=0;q<cells.length;q++){const n=cells[q],i=n%nx,j=Math.floor(n/nx);area+=(xs[i+1]-xs[i])*(ys[j+1]-ys[j]);if(!i||!j||i===nx-1||j===ny-1)outside=true;
   const near=[[i>0&&!v.has(j*(nx+1)+i),n-1],[i<nx-1&&!v.has(j*(nx+1)+i+1),n+1],[j>0&&!h.has(j*nx+i),n-nx],[j<ny-1&&!h.has((j+1)*nx+i),n+nx]];
   for(const [ok,m]of near)if(ok&&!seen[m]){seen[m]=1;cells.push(m);}}
  if(outside||area<width*height*.0003)continue;
  const members=new Set(cells),edges=new Map(),key=(x,y)=>x+','+y,add=(a,b)=>{const k=key(...a);if(!edges.has(k))edges.set(k,[]);edges.get(k).push(b);};
  for(const n of cells){const i=n%nx,j=Math.floor(n/nx);if(!members.has(n-nx))add([i,j],[i+1,j]);if(i===nx-1||!members.has(n+1))add([i+1,j],[i+1,j+1]);if(!members.has(n+nx))add([i+1,j+1],[i,j+1]);if(i===0||!members.has(n-1))add([i,j+1],[i,j]);}
  const loops=[];while(edges.size){const first=edges.keys().next().value;let k=first,loop=[],guard=0;do{const [i,j]=k.split(',').map(Number);loop.push({x:xs[i],y:ys[j]});const list=edges.get(k);if(!list?.length)break;const b=list.pop();if(!list.length)edges.delete(k);k=key(...b);}while(k!==first&&++guard<20000);
   loop=loop.filter((b,i,p)=>{const a=p[(i+p.length-1)%p.length],c=p[(i+1)%p.length];return Math.abs((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x))>.001;});if(loop.length>=3)loops.push(loop);}
  loops.sort((a,b)=>Math.abs(polygonArea(b))-Math.abs(polygonArea(a)));if(!loops[0]||loops[0].length>160)continue;
  rooms.push({polygon:loops[0],holes:loops.slice(1),area});
 }return rooms;
}

// Small alignment changes are previewed together with the corrected room outlines.
// Tolerance is physical when scale/scaleY are provided; callers without scale use pixels.
export function prepareRoomRebuild(candidates,openings=[],{scale=1,scaleY=scale,tolerance=1}={}){
 if(![scale,scaleY,tolerance].every(Number.isFinite)||scale<=0||scaleY<=0||tolerance<0)throw Error('実寸と壁厚を確認してください。');
 const next=structuredClone(candidates),polys=next.filter(c=>c.state==='accepted'&&c.polygon);
 for(const c of polys)checkPolygon(c.polygon);
 // Align shared edges only. Small independent hand-picked tilts may otherwise
 // leave two almost coincident walls, one of them sealing the reviewed door.
 // Never straighten a lone edge or a clearly diagonal wall. Every changed
 // coordinate stays within the physical tolerance; groups cannot drift by chaining.
 for(const [axis,other,unit]of [['x','y',scale],['y','x',scaleY]]){
  const edges=[];
  for(const [owner,c]of polys.entries())for(let i=0;i<c.polygon.length;i++){
   const a=c.polygon[i],b=c.polygon[(i+1)%c.polygon.length];
   const normal=Math.abs(a[axis]-b[axis])*unit,along=Math.abs(a[other]-b[other])*(axis==='x'?scaleY:scale);
   if(normal<1e-8||normal<=tolerance&&normal<=along*.02)edges.push({owner,a,b,at:(a[axis]+b[axis])/2,min:Math.min(a[axis],b[axis]),max:Math.max(a[axis],b[axis]),lo:Math.min(a[other],b[other]),hi:Math.max(a[other],b[other])});
  }
  const groups=[];for(const e of edges.sort((a,b)=>a.at-b.at)){
   const g=groups.find(g=>(Math.max(e.max,...g.map(o=>o.max))-Math.min(e.min,...g.map(o=>o.min)))*unit<=tolerance+1e-9&&g.some(o=>o.owner!==e.owner&&Math.min(e.hi,o.hi)>Math.max(e.lo,o.lo)+1e-8)&&!g.some(o=>o.owner===e.owner&&Math.abs(o.at-e.at)>1e-8));
   if(g)g.push(e);else groups.push([e]);
  }
  for(const g of groups)if(g.length>1){const at=Math.min(...g.map(o=>o.min));for(const e of g)e.a[axis]=e.b[axis]=at;}
 }
 const originals=candidates.filter(c=>c.state==='accepted'&&c.polygon);
 for(const [i,c]of polys.entries()){
  checkPolygon(c.polygon);
  if(c.polygon.some((p,j)=>Math.hypot((p.x-originals[i].polygon[j].x)*scale,(p.y-originals[i].polygon[j].y)*scaleY)>tolerance+1e-9))throw Error('共有する壁のずれが補正範囲を超えています。原図を見比べて部屋の角を合わせてください。');
  c.rect=polygonBounds(c.polygon);if(!inPolygon(c.polygon,c.x,c.y))Object.assign(c,interiorPoint(c.polygon));
 }
 const edges=polys.flatMap(c=>c.polygon.map((a,i)=>({a,b:c.polygon[(i+1)%c.polygon.length]})));
 const projected=openings.map(o=>{
  if(o.kind==='wall')return {...o};
  const hits=[];
  for(const {a,b}of edges){
   const dx=(b.x-a.x)*scale,dy=(b.y-a.y)*scaleY,len2=dx*dx+dy*dy;
   const project=(x,y)=>{const t=((x-a.x)*scale*dx+(y-a.y)*scaleY*dy)/len2;return {x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),t};};
   const p=project(o.x1,o.y1),q=project(o.x2,o.y2),distance=Math.max(Math.hypot((p.x-o.x1)*scale,(p.y-o.y1)*scaleY),Math.hypot((q.x-o.x2)*scale,(q.y-o.y2)*scaleY));
   if(distance>tolerance+1e-9||Math.min(p.t,q.t)>=1||Math.max(p.t,q.t)<=0)continue;
   const original=Math.hypot((o.x2-o.x1)*scale,(o.y2-o.y1)*scaleY),length=Math.hypot((q.x-p.x)*scale,(q.y-p.y)*scaleY);
   if(original-length>tolerance||length<original*.99)continue;
   hits.push({distance,line:{...o,x1:p.x,y1:p.y,x2:q.x,y2:q.y}});
  }
  hits.sort((a,b)=>a.distance-b.distance);return hits[0]?.line??{...o};
 });
 const lines=exactWallsFromRooms(next,projected);
 return {lines,candidates:next,adjusted:JSON.stringify(candidates.filter(c=>c.polygon).map(c=>c.polygon))!==JSON.stringify(next.filter(c=>c.polygon).map(c=>c.polygon))||JSON.stringify(projected)!==JSON.stringify(openings)};
}
export function wallsFromRooms(candidates,openings=[],options){return prepareRoomRebuild(candidates,openings,options).lines;}

// Rebuild only explicitly reviewed complete room outlines. Unreviewed linework is
// replaced only after the user has seen and accepted the full 2D preview.
function exactWallsFromRooms(candidates,openings=[]){
 const polygons=candidates.filter(c=>c.state==='accepted'&&c.polygon).map(c=>checkPolygon(c.polygon));
 if(!polygons.length)throw Error('輪郭を確認・採用した部屋がありません。');
 const segments=polygons.flatMap(p=>p.map((a,i)=>({x1:a.x,y1:a.y,x2:p[(i+1)%p.length].x,y2:p[(i+1)%p.length].y,kind:'wall'})));
 // Conflicting opening types must be resolved explicitly, not by array order.
 for(let i=0;i<openings.length;i++)for(let j=i+1;j<openings.length;j++){
  const a=openings[i],b=openings[j];if(a.kind===b.kind)continue;
  const dx=a.x2-a.x1,dy=a.y2-a.y1,len=Math.hypot(dx,dy);if(!len)continue;
  const project=(x,y)=>((x-a.x1)*dx+(y-a.y1)*dy)/len;
  const on=(x,y)=>Math.abs((x-a.x1)*dy-(y-a.y1)*dx)/len<.1;
  if(on(b.x1,b.y1)&&on(b.x2,b.y2)&&Math.min(len,Math.max(project(b.x1,b.y1),project(b.x2,b.y2)))-Math.max(0,Math.min(project(b.x1,b.y1),project(b.x2,b.y2)))>.1)throw Error('出入口と窓が重なっています。種類と範囲を修正してください。');
 }
 const out=[],keys=new Set();
 for(const l of segments){const dx=l.x2-l.x1,dy=l.y2-l.y1,len=Math.hypot(dx,dy),point=t=>({x:l.x1+t*dx,y:l.y1+t*dy});
  const projection=a=>((a.x-l.x1)*dx+(a.y-l.y1)*dy)/(len*len),on=a=>Math.abs((a.x-l.x1)*dy-(a.y-l.y1)*dx)/len<.1;
  const cuts=[0,1],spans=[];
  for(const s of [...segments,...openings]){const a={x:s.x1,y:s.y1},b={x:s.x2,y:s.y2};if(!on(a)||!on(b))continue;const lo=Math.max(0,Math.min(projection(a),projection(b))),hi=Math.min(1,Math.max(projection(a),projection(b)));if(hi<=lo)continue;cuts.push(lo,hi);if(s.kind!=='wall')spans.push({lo,hi,kind:s.kind});}
  const ts=[...new Set(cuts)].sort((a,b)=>a-b);for(let i=0;i<ts.length-1;i++){const a=point(ts[i]),b=point(ts[i+1]);if(Math.hypot(a.x-b.x,a.y-b.y)<.1)continue;const mid=(ts[i]+ts[i+1])/2,kind=spans.find(s=>s.lo<=mid&&s.hi>=mid)?.kind??'wall';const key=[a,b].map(p=>p.x.toFixed(3)+','+p.y.toFixed(3)).sort().join('|');if(keys.has(key))continue;keys.add(key);out.push({x1:a.x,y1:a.y,x2:b.x,y2:b.y,kind});}
 }
 // A doorway may be split by another room edge. Compare the union of all
 // matching intervals, so neither a valid split nor a clipped opening is missed.
 for(const o of openings){if(o.kind==='wall')continue;
  const dx=o.x2-o.x1,dy=o.y2-o.y1,len=Math.hypot(dx,dy),spans=[];
  if(!Number.isFinite(len)||len<.1)throw Error('出入口・窓の幅を確認してください。');
  const project=(x,y)=>((x-o.x1)*dx+(y-o.y1)*dy)/len;
  const on=(x,y)=>Math.abs((x-o.x1)*dy-(y-o.y1)*dx)/len<.1;
  for(const l of out){if(l.kind!==o.kind||!on(l.x1,l.y1)||!on(l.x2,l.y2))continue;const a=project(l.x1,l.y1),b=project(l.x2,l.y2);spans.push([Math.max(0,Math.min(a,b)),Math.min(len,Math.max(a,b))]);}
  spans.sort((a,b)=>a[0]-b[0]);let covered=0;for(const [lo,hi]of spans){if(lo>covered+.1)break;covered=Math.max(covered,hi);}
  if(covered<len-.1)throw Error('指定済みの出入口・窓が部屋の輪郭から外れています。輪郭または開口位置を修正してください。');
 }
 if(out.length>400)throw Error('輪郭が細かすぎます。部屋の角を減らしてください。');return out;
}

export function openingSymbolEvidence(image,o){
 if(!image?.data)return '壁の切れ目';
 const {width,height,data}=image,dx=o.x2-o.x1,dy=o.y2-o.y1,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
 const ink=(x,y)=>{for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const px=Math.round(x)+i,py=Math.round(y)+j;if(px<0||py<0||px>=width||py>=height)continue;const n=(py*width+px)*4;if(data[n+3]>128&&(data[n]+data[n+1]+data[n+2])/3<130)return true;}return false;};
 let best=0;for(const reverse of [false,true])for(const side of [-1,1]){const x=reverse?o.x2:o.x1,y=reverse?o.y2:o.y1,sign=reverse?-1:1;let hits=0;for(let k=1;k<=18;k++){const a=k/19*Math.PI/2;hits+=ink(x+sign*ux*len*Math.cos(a)-side*uy*len*Math.sin(a),y+sign*uy*len*Math.cos(a)+side*ux*len*Math.sin(a))?1:0;}best=Math.max(best,hits/18);}
 return best>=.83?'開閉円弧らしい線と壁の切れ目（要確認）':'壁の切れ目';
}
// Twin pale rails often survive in the original raster even when the dark-wall
// pass omits an entire window. Compare each rail with the valley between them.
function hasRasterRails(image, segment) {
 if (!image?.data) return false;
 const horizontal = segment.y1 === segment.y2;
 const start = horizontal ? segment.x1 : segment.y1;
 const end = horizontal ? segment.x2 : segment.y2;
 const at = Math.round(horizontal ? segment.y1 : segment.x1);
 const radius = Math.min(8, Math.max(3, Math.round((end - start) * .12)));
 const profiles = [];
 for (let offset = -radius; offset <= radius; offset++) {
  const values = [];
  for (let sample = 1; sample <= 24; sample++) {
   const along = Math.round(start + (end - start) * (.1 + .8 * sample / 25));
   const x = horizontal ? along : at + offset, y = horizontal ? at + offset : along;
   if (x < 0 || y < 0 || x >= image.width || y >= image.height) return false;
   const index = (y * image.width + x) * 4, pixels = image.data;
   const grey = (pixels[index] + pixels[index+1] + pixels[index+2]) / 3;
   values.push(255 - (255-grey) * pixels[index+3] / 255);
  }
  profiles.push(values);
 }
 for (let left = 0; left < profiles.length - 2; left++) {
  for (let right = left + 2; right < profiles.length; right++) {
   if (left > radius || right < radius) continue;
   const middle = profiles[Math.floor((left + right) / 2)];
   const hits = middle.filter((v,i) => {
    const rail = Math.max(profiles[left][i], profiles[right][i]);
    return rail < 222 && v - rail > 15;
   });
   if (hits.length >= 20) return true;
  }
 }
 return false;
}
export function openingCandidates(lines,metresPerPixel,scaleY=metresPerPixel,image=null){
 if(!Number.isFinite(metresPerPixel)||metresPerPixel<=0)return [];
 const result=[];for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){
  const a=lines[i],b=lines[j];if(a.kind!=='wall'||b.kind!=='wall')continue;
  const horiz=Math.abs(a.y1-a.y2)<.5&&Math.abs(b.y1-b.y2)<.5&&Math.abs(a.y1-b.y1)<2,vert=Math.abs(a.x1-a.x2)<.5&&Math.abs(b.x1-b.x2)<.5&&Math.abs(a.x1-b.x1)<2;if(!horiz&&!vert)continue;
  const aa=[horiz?a.x1:a.y1,horiz?a.x2:a.y2].sort((a,b)=>a-b),bb=[horiz?b.x1:b.y1,horiz?b.x2:b.y2].sort((a,b)=>a-b);let lo,hi;if(aa[1]<bb[0]){lo=aa[1];hi=bb[0];}else if(bb[1]<aa[0]){lo=bb[1];hi=aa[0];}else continue;
  const width=(hi-lo)*(horiz?metresPerPixel:scaleY);if(width<.35||width>3.2)continue;
  const at=horiz?(a.y1+b.y1)/2:(a.x1+b.x1)/2,l=horiz?{x1:lo,y1:at,x2:hi,y2:at}:{x1:at,y1:lo,x2:at,y2:hi};
  // Only consider adjacent runs, even where the midpoint happens to be clear.
  const obstructed = lines.some(s => {
   if (s === a || s === b) return false;
   const [n1,n2,u1,u2] = horiz ? [s.y1,s.y2,s.x1,s.x2] : [s.x1,s.x2,s.y1,s.y2];
   return Math.abs(n1-at)<2 && Math.abs(n2-at)<2 &&
    Math.min(hi, Math.max(u1,u2)) - Math.max(lo, Math.min(u1,u2)) > 2;
  });
  if (obstructed) continue;
  const rails = hasRasterRails(image,l);
  if (!rails && (width<.55 || width>1.8)) continue;
  const mx=(l.x1+l.x2)/2,my=(l.y1+l.y2)/2;
  if(lines.some(s=>{const dx=s.x2-s.x1,dy=s.y2-s.y1,t=((mx-s.x1)*dx+(my-s.y1)*dy)/(dx*dx+dy*dy);return t>0&&t<1&&Math.hypot(mx-s.x1-t*dx,my-s.y1-t*dy)<2;}))continue;
  if(result.some(s=>Math.hypot(s.x1-l.x1,s.y1-l.y1)+Math.hypot(s.x2-l.x2,s.y2-l.y2)<6))continue;
  const nearbyParallel=lines.filter(s=>{const dx=s.x2-s.x1,dy=s.y2-s.y1;if(horiz?Math.abs(dy)>.5:Math.abs(dx)>.5)return false;const distance=Math.abs((horiz?s.y1:s.x1)-at),lo2=Math.min(horiz?s.x1:s.y1,horiz?s.x2:s.y2),hi2=Math.max(horiz?s.x1:s.y1,horiz?s.x2:s.y2);return distance>2&&distance<.2/metresPerPixel&&Math.min(hi,hi2)-Math.max(lo,lo2)>(hi-lo)*.65;}).length;
  const evidence=(rails?'原図の二重線（窓・引戸を要確認）':openingSymbolEvidence(image,l))+(nearbyParallel>=2?'／引き戸・窓に似た平行線（種類は要確認）':'');
  result.push({...l,kind:rails?'window':'door',width,evidence,state:'pending'});
 }return result.slice(0,60);
}

export function roomConnections(candidates,lines,metresPerPixel,scaleY=metresPerPixel){
 const rooms=candidates.filter(c=>c.state!=='rejected'&&c.polygon),links=[],issues=[];
 const groups=[];for(const c of rooms){let g=groups.find(g=>inPolygon(g[0].polygon,c.x,c.y)&&inPolygon(c.polygon,g[0].x,g[0].y));if(!g){g=[];groups.push(g);}g.push(c);}
 const names=i=>groups[i].map(c=>c.name).join('・');
 for(const l of lines.filter(l=>l.kind==='door')){const dx=l.x2-l.x1,dy=l.y2-l.y1,len=Math.hypot(dx,dy),x=(l.x1+l.x2)/2,y=(l.y1+l.y2)/2,pad=Math.max(2,.2/metresPerPixel);const side=sign=>groups.findIndex(g=>g.some(c=>inPolygon(c.polygon,x-sign*dy/len*pad,y+sign*dx/len*pad)));const a=side(1),b=side(-1);
  if(a!==b&&(a>=0||b>=0)){links.push({a,b,text:`${a<0?'屋外／未確認の空間':names(a)} ↔ ${b<0?'屋外／未確認の空間':names(b)}`,width:Math.hypot(dx*metresPerPixel,dy*scaleY)});if(Math.hypot(dx*metresPerPixel,dy*scaleY)<.45)issues.push('通り道が狭すぎる候補があります。実寸と幅を確認してください。');}else issues.push('どの部屋につながるか確認できない出入口があります。');}
 for(let i=0;i<groups.length;i++)if(!links.some(l=>l.a===i||l.b===i))issues.push(names(i)+'：出入口が未確認です。');
 const seen=new Set();let components=0;for(let i=0;i<groups.length;i++){if(seen.has(i))continue;components++;const queue=[i];seen.add(i);for(let k=0;k<queue.length;k++)for(const l of links){const n=l.a===queue[k]?l.b:l.b===queue[k]?l.a:-1;if(n>=0&&!seen.has(n)){seen.add(n);queue.push(n);}}}
 if(components>1)issues.push(`室内の通り道が ${components} グループに分かれています。部屋同士の出入口を確認してください。`);
 return {links,issues:[...new Set(issues)],groups:groups.length};
}
