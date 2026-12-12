import {inPolygon,openingCandidates} from './plan-topology.mjs?v=20261213-rooms';
// Derived navigation spaces. Openings are temporarily closed only for room
// separation; walking continues to use the actual door-aware colliders.
const cache=new WeakMap();
const distance=(w,x,z)=>{const dx=w.x2-w.x1,dz=w.z2-w.z1,t=Math.max(0,Math.min(1,((x-w.x1)*dx+(z-w.z1)*dz)/(dx*dx+dz*dz)));return Math.hypot(x-w.x1-t*dx,z-w.z1-t*dz);};
export function planSpaces(d){
 if(cache.has(d))return cache.get(d);
 let result=mapSpaces(d,d.walls);
 if(!result.rooms.length && !d.roomsReviewed){
  // Use a 4 cm grid to apply the same gap and alignment tolerances as the editor.
  const unit=.04;
  const edges=d.walls.map(w=>({kind:w.kind,x1:w.x1/unit,y1:w.z1/unit,x2:w.x2/unit,y2:w.z2/unit}));
  const gaps=openingCandidates(edges,unit).map(o=>({x1:o.x1*unit,z1:o.y1*unit,x2:o.x2*unit,z2:o.y2*unit}));
  if(gaps.length){
   const candidate=mapSpaces(d,d.walls.concat(gaps));
   if(candidate.rooms.length){candidate.provisional=true;result=candidate;}
  }
 }
 cache.set(d,result);
 return result;
}
function mapSpaces(d,boundaries){
 const xs=d.walls.flatMap(w=>[w.x1,w.x2]),zs=d.walls.flatMap(w=>[w.z1,w.z2]);
 const bounds={minX:Math.min(...xs)-d.thickness/2,maxX:Math.max(...xs)+d.thickness/2,minZ:Math.min(...zs)-d.thickness/2,maxZ:Math.max(...zs)+d.thickness/2};
 const step=Math.max(.08,Math.max(bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ)/150),ox=bounds.minX-step*2,oz=bounds.minZ-step*2;
 const nx=Math.ceil((bounds.maxX-ox)/step)+2,nz=Math.ceil((bounds.maxZ-oz)/step)+2,blocked=new Uint8Array(nx*nz),seen=new Uint8Array(nx*nz);
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const x=ox+(i+.5)*step,z=oz+(j+.5)*step;blocked[j*nx+i]=boundaries.some(w=>distance(w,x,z)<d.thickness/2+step*.55)?1:0;}
 const rooms=[];
 for(let start=0;start<blocked.length;start++){
  if(blocked[start]||seen[start])continue;const cells=[start];seen[start]=1;let outside=false;
  for(let q=0;q<cells.length;q++){const n=cells[q],i=n%nx,j=Math.floor(n/nx);if(!i||!j||i===nx-1||j===nz-1)outside=true;
   for(const m of [i?n-1:-1,i<nx-1?n+1:-1,j?n-nx:-1,j<nz-1?n+nx:-1])if(m>=0&&!blocked[m]&&!seen[m]){seen[m]=1;cells.push(m);}}
  if(outside||cells.length*step*step<.6)continue;
  const cx=cells.reduce((a,n)=>a+ox+(n%nx+.5)*step,0)/cells.length,cz=cells.reduce((a,n)=>a+oz+(Math.floor(n/nx)+.5)*step,0)/cells.length;
  let best=null,score=-1,rank=-Infinity;for(const n of cells){const x=ox+(n%nx+.5)*step,z=oz+(Math.floor(n/nx)+.5)*step;if(d.roomsReviewed&&!d.annotations.some(a=>inPolygon(a.polygon,x/d.width+.5,z/d.depth+.5)))continue;let c=Infinity;for(const w of d.walls)c=Math.min(c,distance(w,x,z)-d.thickness/2);const weighted=c-.025*Math.hypot(x-cx,z-cz);if(weighted>rank){rank=weighted;score=c;best={x,z};}}
  if(score<.16)continue;
  const member=new Set(cells);let yaw=0,range=-1;for(let k=0;k<16;k++){const a=k*Math.PI/8;let r=step;for(;r<Math.max(nx,nz)*step;r+=step){const i=Math.floor((best.x-Math.sin(a)*r-ox)/step),j=Math.floor((best.z-Math.cos(a)*r-oz)/step);if(i<0||j<0||i>=nx||j>=nz||!member.has(j*nx+i))break;}if(r>range){range=r;yaw=a;}}
  rooms.push({point:best,yaw,area:cells.length*step*step,cells,clearance:score});
 }
 rooms.sort((a,b)=>b.area-a.area);
 return {bounds,rooms,step,nx,nz,ox,oz};
}
export function spaceAt(space,x,z){const i=Math.floor((x-space.ox)/space.step),j=Math.floor((z-space.oz)/space.step);if(i<0||j<0||i>=space.nx||j>=space.nz)return -1;return space.rooms.findIndex(r=>r.cells.includes(j*space.nx+i));}
