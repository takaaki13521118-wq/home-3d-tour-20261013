
import {inPolygon} from './plan-topology.mjs?v=20261213-rooms';

// Decorative, removable furnishing suggestions. The plan and routes stay editable.
export function stage(model,F,box,mat,T){
 const {d,owned,root,space}=model, furniture=new T.Group();
 root.add(furniture);
 if(!d.roomsReviewed)return furniture;
 const fabric=(color,extra)=>{const m=mat(color,extra);owned.add(m);return m};
 const oak=fabric('#935d3c'),walnut=fabric('#51332b'),stone=fabric('#f6ecda'),teal=fabric('#40625a'),linen=fabric('#e4cfb5'),clay=fabric('#bf663e'),metal=fabric('#292c30'),leaf=fabric('#54744c'),leaf2=fabric('#84955f'),shade=fabric('#ffdd9f',{emissive:0xffb361,emissiveIntensity:.48});
 const occupied=[];
 const rooms=d.annotations.filter(a=>a.polygon).map(a=>{
  const p=a.polygon;
  const area=Math.abs(p.reduce((s,v,i)=>{const b=p[(i+1)%p.length];return s+v.x*b.y-b.x*v.y},0))*d.width*d.depth/2;
  return {...a,area}
 }).sort((a,b)=>b.area-a.area);
 const keep=d.walls.filter(w=>w.kind==='door').map(w=>({x:(w.x1+w.x2)/2,z:(w.z1+w.z2)/2,r:.65+Math.hypot(w.x2-w.x1,w.z2-w.z1)/2}));
 for(const room of space.rooms)keep.push({...room.point,r:.35});
 let group;
 const b=(w,h,dep,x,y,z,m)=>box(w,h,dep,x,y,z,m,group);
 function round(r,h,x,y,z,m,top=r){
  const mesh=new T.Mesh(new T.CylinderGeometry(top,r,h,20),m);
  mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);return mesh;
 }
 function plant(x,z){
  round(.18,.39,x,.2,z,stone,.24);
  for(let i=0;i<8;i++){
   const a=i*2.4;
   const stem=new T.Mesh(new T.SphereGeometry(1,8,6),i%2?leaf:leaf2);
   stem.scale.set(.085,.28+.04*(i%4),.055);
   stem.position.set(x+.12*Math.sin(a),.58+.04*(i%4),z+.12*Math.cos(a));
   stem.rotation.order='YXZ';stem.rotation.y=a;stem.rotation.x=.4+(i%3)*.25;
   group.add(stem);
  }
 }
 function place(room,w,h,make,preferred=0,side=.5){
  const l=(room.left-.5)*d.width,r=(room.right-.5)*d.width,n=(room.top-.5)*d.depth,s=(room.bottom-.5)*d.depth;
  const valid=(x,z)=>inPolygon(room.polygon,x/d.width+.5,z/d.depth+.5);
  for(let step=0;step<4;step++){
   const i=(preferred+step)%4,dx=(i%2?h:w)/2,dz=(i%2?w:h)/2;
   if(2*dx+.25>r-l||2*dz+.25>s-n)continue;
   for(const offset of [side,.5,.25,.75,.05,.95]){
    const x=i===1?r-dx-.14:i===3?l+dx+.14:l+dx+.14+(r-l-2*dx-.28)*offset;
    const z=i===0?n+dz+.14:i===2?s-dz-.14:n+dz+.14+(s-n-2*dz-.28)*offset;
    if(keep.some(p=>Math.hypot(Math.max(0,Math.abs(x-p.x)-dx),Math.max(0,Math.abs(z-p.z)-dz))<p.r))continue;
    if(occupied.some(p=>Math.abs(x-p.x)<dx+p.dx+.15&&Math.abs(z-p.z)<dz+p.dz+.15))continue;
    if(d.walls.some(t=>Math.max(t.x1,t.x2)>=x-dx-.08&&Math.min(t.x1,t.x2)<=x+dx+.08&&Math.max(t.z1,t.z2)>=z-dz-.08&&Math.min(t.z1,t.z2)<=z+dz+.08))continue;
    if(![-1,0,1].every(a=>[-1,0,1].every(b=>valid(x+a*dx,z+b*dz))))continue;
    occupied.push({x,z,dx,dz});group=new T.Group();group.position.set(x,F,z);group.rotation.y=-i*Math.PI/2;furniture.add(group);make();return true;
   }
  }
  return false;
 }
 function lounge(){
  model.seating=group.position.clone();
  b(2.56,.025,1.6,0,.018,.34,linen);
  b(2.34,.28,.86,0,.22,-.79,teal);
  b(2.34,.64,.18,0,.56,-1.12,teal);
  for(const sign of [-1,1]){
   b(.15,.48,.89,sign*1.09,.41,-.79,teal);
   b(.98,.16,.66,sign*.5,.42,-.7,teal);
   b(.98,.42,.17,sign*.5,.67,-.98,teal).rotation.x=-.12;
   b(.38,.37,.17,sign*.76,.67,-.8,sign<0?clay:linen).rotation.z=.13*sign;
  }
  round(.56,.075,0,.41,.51,oak);
  round(.23,.36,0,.21,.51,walnut,.17);
  b(.26,.045,.21,-.19,.475,.46,stone);
  round(.07,.15,.2,.53,.5,teal,.05);
 }
 function bed(){
  b(1.66,.85,.1,0,.49,-1.02,walnut);
  b(1.64,.26,2,0,.2,0,oak);
  b(1.6,.26,1.98,0,.44,0,stone);
  b(1.64,.13,1.48,0,.585,.26,linen);
  b(1.65,.05,.4,0,.68,.7,teal);
  for(const sign of [-1,1])b(.67,.17,.4,.38*sign,.62,-.71,stone);
 }
 function kitchen(){
  b(2.85,.84,.6,0,.44,0,oak);b(2.93,.065,.68,0,.9,0,stone);
  for(let i=-2;i<=2;i++){
   b(.55,.72,.04,i*.566,.48,.304,walnut);b(.18,.019,.03,i*.566,.75,.34,stone);
  }
  b(.66,.02,.4,-.63,.946,0,metal);
  for(const x of [.64,.94])round(.125,.025,x,.95,0,metal);
  round(.022,.32,-.6,1.09,-.24,metal);b(.04,.04,.23,-.6,1.25,-.14,metal);
 }
 function dining(){
  b(1.52,.07,.83,0,.74,0,oak);
  for(const x of [-.48,.48])for(const z of [-.28,.28]){
   b(.06,.72,.06,x,.36,z,walnut);
   const sign=Math.sign(z);
   b(.43,.07,.44,x,.45,sign*.65,linen);b(.43,.45,.065,x,.64,sign*.86,oak);
   for(const a of [-.15,.15])b(.045,.45,.34,x+a,.22,sign*.65,walnut);
  }
  round(.12,.25,0,.91,0,teal,.065);
 }
 function desk(){
  b(1.42,.07,.56,0,.72,0,oak);
  for(const x of [-.6,.6])b(.06,.7,.5,x,.35,0,metal);
  b(.64,.38,.045,0,1.03,-.16,metal);b(.05,.18,.07,0,.82,-.16,metal);
  b(.15,.22,.21,.53,.86,0,stone);
 }
 function lamp(){
  round(.17,.04,0,.02,0,metal);round(.018,1.38,0,.7,0,metal);
  round(.24,.34,0,1.42,0,shade,.17);
 }
 function bath(){
  b(1.48,.5,.71,0,.26,0,stone);b(1.32,.03,.55,0,.522,0,teal);round(.035,.24,.61,.6,-.22,metal);
 }
 for(const [i,a] of rooms.slice(0,12).entries()){
  if(['stairs','hall','storage'].includes(a.kind))continue;
  if(a.kind==='wet'||(a.area<6&&a.area>3.5&&/^区画/.test(a.name)))place(a,1.5,.73,bath,1);
  else if(a.kind==='kitchen')place(a,2.95,.7,kitchen);
  else if((!i&&a.area>14&&!/寝室/.test(a.name))||/居間|LDK/.test(a.name)){
   place(a,2.6,2.48,lounge,2,.45);
   place(a,2.95,.7,kitchen,0,.37);
   place(a,1.58,1.88,dining,0,.79);
   place(a,.55,.55,lamp,2,.25);
  }else if(a.area>7&&!/書斎|Study/i.test(a.name))place(a,1.68,2.18,bed,1)||place(a,1.45,.6,desk);
  else place(a,1.45,.6,desk,1);
  if(a.area>7)place(a,.6,.6,()=>plant(0,0),0,.96);
 }
 return furniture;
}
