import {surfaces as M,shadow} from './tour-atmosphere.mjs';

import {inPolygon} from './plan-topology.mjs?v=20261213-rooms';

// Decorative, removable furnishing suggestions. The plan and routes stay editable.
export function stage(model,F,box,mat,T){
 const {d,owned,root,space}=model, furniture=new T.Group();
 root.add(furniture);
 // Private manual furnishing profile; no auto-recognition claim.
 const fabric=(color,extra)=>{const m=mat(color,extra);owned.add(m);return m};
 const oak=M.cedar,walnut=fabric('#482b20'),stone=fabric('#f6ecda'),teal=fabric('#647168'),linen=fabric('#e4cfb5'),clay=fabric('#bf663e'),metal=fabric('#292c30'),leaf=fabric('#54744c'),leaf2=fabric('#84955f'),shade=fabric('#ffdd9f',{emissive:0xffb361,emissiveIntensity:.48});
 const occupied=[];
 const rooms=d.annotations.filter(a=>a.polygon).map(a=>{
  const p=a.polygon;
  const area=Math.abs(p.reduce((s,v,i)=>{const b=p[(i+1)%p.length];return s+v.x*b.y-b.x*v.y},0))*d.width*d.depth/2;
  return {...a,area}
 }).sort((a,b)=>b.area-a.area);
 const keep=d.walls.filter(w=>w.kind==='door').map(w=>({x:(w.x1+w.x2)/2,z:(w.z1+w.z2)/2,r:.55+Math.hypot(w.x2-w.x1,w.z2-w.z1)/2}));
 for(const room of space.rooms)keep.push({...room.point,r:.3,spawn:true});
 let group;
 function b(w,h,d,x,y,z,m,r=0){
  const mesh=box(w,h,d,x,y,z,m,group);
  if(!r)return mesh;
  r=Math.min(r,w*.48,h*.48,d*.48);
  mesh.geometry.dispose();
  const g=mesh.geometry=new T.BoxGeometry(w,h,d,8,8,8);
  const half=new T.Vector3(w/2-r,h/2-r,d/2-r),lo=half.clone().negate();
  const {position:p,normal:n}=g.attributes;
  for(let i=0;i<p.count;i++){
   const pt=new T.Vector3().fromBufferAttribute(p,i),core=pt.clone().clamp(lo,half);
   const dir=pt.sub(core).normalize();
   const v=core.addScaledVector(dir,r);
   p.setXYZ(i,v.x,v.y,v.z);n.setXYZ(i,dir.x,dir.y,dir.z);
  }
  return mesh;
 }
 function pendant(x,z,base=1.85){
  const h=d.height-base;
  if(h<.22)return;
  round(.013,h,x,base+h/2,z,metal);
  round(.071,.05,x,d.height-.03,z,metal);
  round(.062,.12,x,base+.18,z,M.brass);
  round(.21,.16,x,base+.08,z,metal,.07);
  round(.205,.015,x,base,z,M.lamp);
 }
 function light(x,y,z,power){
  const bulb=new T.PointLight(0xffcf91,power,4.7,2);
  bulb.position.set(x,y,z);group.add(bulb);
 }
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
    if(keep.some(p=>!(make===bed&&p.spawn)&&Math.hypot(Math.max(0,Math.abs(x-p.x)-dx),Math.max(0,Math.abs(z-p.z)-dz))<p.r))continue;
    if(occupied.some(p=>Math.abs(x-p.x)<dx+p.dx+.15&&Math.abs(z-p.z)<dz+p.dz+.15))continue;
    if(d.walls.some(t=>Math.max(t.x1,t.x2)>=x-dx-.08&&Math.min(t.x1,t.x2)<=x+dx+.08&&Math.max(t.z1,t.z2)>=z-dz-.08&&Math.min(t.z1,t.z2)<=z+dz+.08))continue;
    if(![-1,0,1].every(a=>[-1,0,1].every(b=>valid(x+a*dx,z+b*dz))))continue;
    occupied.push({x,z,dx,dz});group=new T.Group();group.position.set(x,F,z);group.rotation.y=-i*Math.PI/2;furniture.add(group);shadow(group,0,.014,0,2*w,1.85*h);make();return true;
   }
  }
  return false;
 }
 function lounge(){
  model.seating=group.position.clone();
  light(.22,1.925,.22,3.75);
  round(.058,.05,.204,.609,.5,leaf,.026);
  for(let i=0;i<8;i++){
   const twig=round(.008,.22,.2+.056*Math.cos(2.4*i),.69,.5+.056*Math.sin(2.4*i),leaf,.024);
   twig.rotation.z=-.46*Math.cos(2.4*i);twig.rotation.x=.46*Math.sin(2.4*i);
  }
  b(2.56,.025,1.6,0,.018,.34,linen);
  shadow(group,0,.034,.51,1.46,1.14);
  shadow(group,0,.033,-.32,3.03,.94);
  b(2.34,.28,.86,0,.22,-.79,teal,.078);
  b(2.34,.64,.18,0,.56,-1.12,teal,.078);
  for(const sign of [-1,1]){
   b(.15,.48,.89,sign*1.09,.41,-.79,teal,.078);
   b(.98,.16,.66,sign*.5,.42,-.7,teal,.078);
   b(.98,.42,.17,sign*.5,.67,-.98,teal,.078).rotation.x=-.12;
   b(.42,.412,.23,sign*.755,.699,-.773,sign<0?clay:linen,.109).rotation.z=.13*sign;
  }
  round(.56,.075,0,.41,.51,oak);
  round(.23,.36,0,.21,.51,walnut,.17);
  b(.26,.045,.21,-.19,.475,.46,stone,.07);
  round(.07,.15,.2,.53,.5,teal,.05);
 }
 function bed(){
  b(1.66,.85,.1,0,.49,-1.02,walnut);
  b(1.64,.26,2,0,.2,0,oak);
  b(1.6,.26,1.98,0,.44,0,stone,.07);
  b(1.64,.13,1.48,0,.585,.26,linen,.081);
  b(1.65,.05,.4,0,.68,.7,teal,.078);
  for(const sign of [-1,1])b(.67,.17,.4,.38*sign,.62,-.71,stone,.07);
 }
 function compact(){
  b(2.85,.84,.6,0,.44,0,oak);b(2.93,.065,.68,0,.9,0,stone);
  for(let i=-2;i<=2;i++){
   b(.55,.72,.04,i*.566,.48,.304,walnut);b(.18,.019,.03,i*.566,.75,.34,stone);
  }
  b(.66,.02,.4,-.63,.946,0,metal);
  for(const x of [.64,.94])round(.125,.025,x,.95,0,metal);
  round(.022,.32,-.6,1.09,-.24,metal);b(.04,.04,.23,-.6,1.25,-.14,metal);
 }
 function kitchen(){
  // Local +Z faces the living space, the back counter goes against the wall.
  const z=-1.28;
  const front=fabric('#966548',{roughness:.52}),steel=fabric('#9b988c',{metalness:.66,roughness:.3});
  b(2.6,.11,.52,0,.055,z,metal);
  b(2.6,.77,.59,0,.475,z,walnut);
  for(let i=-2;i<=2;i++){
   b(.503,.732,.035,i*.516,.487,z+.308,oak,.01);
   b(.14,.012,.032,i*.516,.774,z+.34,M.brass);
  }
  b(2.66,.057,.698,0,.885,z,stone,.014);
  b(.72,.014,.39,.08,.918,z,steel,.006);
  b(.65,.017,.335,.08,.921,z,metal,.007);
  round(.03,.34,.08,1.09,z-.22,steel);
  b(.045,.048,.237,.08,1.25,z-.117,steel,.017);
  round(.024,.075,.08,1.22,z-.013,steel);
  b(.58,.015,.49,-.91,.922,z,metal);
  for(const x of [-1.05,-.78])for(const v of [-.12,.12])round(.102,.007,x,.934,z+v,steel);
  for(let j=0;j<3;j++){
   round(.075,.19+.044*j,.76+j*.18,1.01+.022*j,z-.09,j===1?teal:linen);
   round(.078,.027,.76+j*.18,1.116+.044*j,z-.09,oak);
  }
  for(const sign of [-1,1]){
   const x=sign*1.058;
   const P=new T.Vector3(x,0,-1.736).applyAxisAngle(new T.Vector3(0,1,0),group.rotation.y).add(group.position);
   if(d.walls.some(w=>w.kind==='window'&&Math.max(w.x1,w.x2)>=P.x-.225&&Math.min(w.x1,w.x2)<=P.x+.225&&Math.max(w.z1,w.z2)>=P.z-.225&&Math.min(w.z1,w.z2)<=P.z+.225))continue;
   b(.478,.76,.4,x,1.965,-1.497,oak,.012);
   b(.015,.18,.032,x-sign*.158,1.731,-1.284,M.brass);
   b(.434,.025,.22,x,1.58,-1.45,M.lamp);
  }
  const island=.452;
  b(2.16,.12,.63,0,.06,island,walnut);
  b(2.26,.771,.664,0,.5,island,walnut);
  for(let i=-19;i<=19;i++)b(.041,.749,.04,i*.056,.5,island+.343,front);
  for(const sign of [-1,1])b(.074,.897,.912,sign*1.154,.45,island+.084,stone,.01);
  b(2.39,.068,.928,0,.921,island+.084,stone,.017);
  for(const x of [-.772,0,.772]){
   const v=1.238;
   shadow(group,x,.017,v,.83,.81);
   for(const a of [-.14,.14])for(const e of [-.14,.14]){
    const leg=round(.019,.62,x+a,.31,v+e,metal,.014);
    leg.rotation.z=a*.38;leg.rotation.x=-e*.38;
   }
   const ring=new T.Mesh(new T.TorusGeometry(.219,.012,6,24),M.brass);
   ring.position.set(x,.235,v);ring.rotation.x=Math.PI/2;group.add(ring);
   round(.232,.068,x,.614,v,oak);round(.212,.082,x,.685,v,linen,.203);
  }
  round(.132,.099,-.55,1.01,.533,metal,.248);
  const fruit=fabric('#e9b542');
  for(let j=0;j<7;j++){
   const ball=new T.Mesh(new T.SphereGeometry(.075,14,10),j%3===1?leaf2:fruit);
   ball.position.set(-.55+Math.cos(j*2.45)*.134,1.071+j*.011,.533+Math.sin(j*2.45)*.134);group.add(ball);
  }
  b(.53,.03,.315,.56,.973,.547,oak,.014);
  for(const x of [.453,.655]){
   round(.068,.127,x,1.052,.552,stone,.081);round(.065,.008,x,1.115,.552,walnut);
  }
  for(const x of [-.723,.723])pendant(x,.42,1.842);
  light(0,1.735,.413,3.3);
  shadow(group,0,.019,1.01,3.55,1.46);
  model.island=group;
 }
 function dining(){
  b(1.52,.07,.83,0,.74,0,oak,.026);
  pendant(0,0,1.76);light(0,1.64,0,2.6);
  for(const x of [-.48,.48])for(const z of [-.28,.28]){
   b(.06,.72,.06,x,.36,z,walnut);
   const sign=Math.sign(z);
   b(.43,.089,.44,x,.45,sign*.65,linen,.04);b(.43,.345,.084,x,.692,sign*.86,teal,.04).rotation.x=sign*.12;
   round(.147,.019,x,.79,z,stone);round(.102,.012,x,.805,z,linen);
   round(.042,.108,x+.19,.835,z,teal,.046);
   for(const a of [-.15,.15])for(const e of [-.15,.15])round(.024,.45,x+a,.22,sign*.65+e,walnut);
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
  round(.24,.34,0,1.42,0,shade,.17);light(0,1.19,0,1.8);
 }
 function bath(){
  b(1.48,.5,.71,0,.26,0,stone,.17);b(1.32,.03,.55,0,.522,0,teal,.013);round(.035,.24,.61,.6,-.22,metal);
 }
 // Manual, plan-led placements using the published app's rounded furniture.
 const add=(name,x,z,angle,sx,sz,make)=>{
  group=new T.Group();group.name=name;group.position.set(x,F,z);group.rotation.y=angle;
  group.scale.set(sx,1,sz);furniture.add(group);make();return group;
 };
 add('ソファ・仮家具',-2.6,.58,0,.73,.76,lounge);
 add('ベッド・仮家具',-2.65,-1.72,Math.PI/2,.69,1,bed);
 add('ダイニング・仮家具',.13,1.68,0,.79,.72,()=>{
  b(1.52,.07,.83,0,.74,0,oak,.026);
  for(const x of [-.58,.58])for(const z of [-.28,.28])b(.06,.7,.06,x,.35,z,walnut);
  for(const sign of [-1,1]){
   const x=sign*1.05;
   b(.43,.089,.44,x,.45,0,linen,.04);b(.084,.345,.43,x+sign*.19,.69,0,teal,.04);
   for(const a of [-.15,.15])for(const e of [-.15,.15])round(.024,.45,x+a,.22,e,walnut);
   round(.147,.019,sign*.42,.79,0,stone);round(.102,.012,sign*.42,.805,0,linen);
  }
  round(.075,.16,0,.86,0,teal,.05);
 });
 add('対面キッチン1800・仮仕上げ',.25,.47,0,1,1,()=>{
  const steel=fabric('#a9b3b2',{metalness:.72,roughness:.24});
  b(1.8,.10,.55,0,.05,0,walnut);b(1.8,.78,.60,0,.49,0,oak,.01);
  b(1.86,.055,.65,0,.91,0,stone,.012);
  for(const x of [-.60,0,.60]){b(.579,.72,.03,x,.48,.312,oak,.007);b(.18,.012,.035,x,.77,.339,M.brass);}
  b(.56,.019,.41,-.47,.946,0,steel,.015);b(.46,.016,.32,-.47,.956,0,metal,.014);
  round(.023,.28,-.47,1.1,-.22,steel);b(.044,.043,.22,-.47,1.24,-.12,steel,.014);
  b(.52,.012,.44,.45,.947,0,metal,.01);
  for(const [x,z] of [[.32,-.10],[.60,-.10],[.46,.12]])round(.085,.008,x,.961,z,steel);
  b(.66,.09,.45,.45,1.91,0,steel,.015);b(.27,.20,.25,.45,2.04,0,steel);
  b(.30,.02,.23,-.05,.954,0,oak,.012);round(.05,.12,-.04,1.02,.01,linen);
 });
 add('冷蔵庫・仮設備',1.68,.43,0,1,1,()=>{
  const fridge=fabric('#deded7',{metalness:.27,roughness:.4});
  b(.66,1.88,.65,0,.94,0,fridge,.022);
  for(const y of [.50,.98])b(.63,.01,.007,0,y,.331,metal);
  b(.018,.34,.035,-.24,1.49,.346,M.brass);
 });
 add('食器棚・仮仕上げ',.38,-.91,0,1,1,()=>{
  b(1.65,1.84,.36,0,.92,0,oak,.012);
  for(const x of [-.55,0,.55]){b(.532,1.70,.024,x,.96,.188,linen,.006);b(.02,.20,.03,x+.18,1,.212,M.brass);}
 });
 add('読書灯',-3.54,1.53,0,1,1,lamp);
 add('観葉植物',1.78,2.17,0,.85,.85,()=>plant(0,0));
 // Lower kitchen ceiling at CH2100, as printed on the source plan.
 group=furniture;b(2.9,.10,1.5,.6,F+2.15,-.04,stone);

 return furniture;
}
