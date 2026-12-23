import {surfaces as M,shadow} from './atmosphere.mjs?v=interior2';

import {cloth,stoneMap,plaster} from './interior-detail.mjs?v=interior2';
import {inPolygon} from './plan-topology.mjs?v=20261213-rooms';

// Decorative, removable furnishing suggestions. The plan and routes stay editable.
export function stage(model,F,box,mat,T){
 const {d,owned,root,space}=model, furniture=new T.Group();
 root.add(furniture);
 if(!d.roomsReviewed)return furniture;
 const fabric=(color,extra)=>{const m=mat(color,extra);owned.add(m);return m};
 const oak=M.cedar,walnut=fabric('#482b20'),stone=fabric('#eee8dc',{roughness:.3,bumpMap:stoneMap,bumpScale:.0006}),teal=fabric('#647168',{roughness:.88,bumpMap:cloth,bumpScale:.0008}),linen=fabric('#d9cdbc',{roughness:.94,bumpMap:cloth,bumpScale:.0006}),clay=fabric('#bf663e'),metal=fabric('#292c30'),leaf=fabric('#54744c'),leaf2=fabric('#84955f'),shade=fabric('#ffdd9f',{emissive:0xffb361,emissiveIntensity:.48});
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
  if(!r){if(Math.min(w,h,d)<.04||w*h*d<.004)return mesh;r=Math.min(.008,w*.16,h*.16,d*.16);}
  r=Math.min(r,w*.48,h*.48,d*.48);
  mesh.geometry.dispose();
  const g=mesh.geometry=new T.BoxGeometry(w,h,d,r>.03?6:2,r>.03?6:2,r>.03?6:2);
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
  bulb.userData.roomShadow=power>=2.6;bulb.position.set(x,y,z);group.add(bulb);
 }
 function round(r,h,x,y,z,m,top=r){
  const mesh=new T.Mesh(new T.CylinderGeometry(top,r,h,40),m);
  mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);return mesh;
 }
 function plant(x,z){
  round(.19,.36,x,.18,z,stone,.23);
  const rim=new T.Mesh(new T.TorusGeometry(.226,.012,8,40),stone);
  rim.rotation.x=Math.PI/2;rim.position.set(x,.36,z);group.add(rim);
  round(.212,.016,x,.354,z,walnut);
  for(let i=0;i<15;i++){
   const a=i*2.399,h=.43+(i%5)*.09;
   const top=new T.Vector3(x+.22*Math.sin(a),h+.26,z+.22*Math.cos(a));
   pipe([new T.Vector3(x,.35,z),new T.Vector3(x+.06*Math.sin(a),h,z+.06*Math.cos(a)),top],.004,leaf,9);
   const geometry=new T.PlaneGeometry(.15,.32,6,12);
   const pos=geometry.attributes.position;
   for(let k=0;k<pos.count;k++){
    const u=pos.getX(k),v=pos.getY(k),t=(v+.16)/.32;
    pos.setXYZ(k,u*Math.sin(Math.PI*t)**.6,v,.055*Math.sin(Math.PI*t)+.025*Math.abs(u/.075));
   }
   geometry.computeVertexNormals();
   const material=(i%2?leaf:leaf2).clone();material.side=T.DoubleSide;owned.add(material);
   const mesh=new T.Mesh(geometry,material);mesh.position.copy(top);mesh.rotation.set(-.6,a,Math.sin(a)*.25);
   mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
 }
 function pipe(points,r,material,segments=20){
  const mesh=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),segments,r,8,false),material);
  mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);return mesh;
 }
 function cup(x,y,z,material){
  const profile=[[.047,0],[.058,.006],[.061,.10],[.064,.123],[.060,.127],[.055,.122],[.052,.016],[0,.016]].map(([r,h])=>new T.Vector2(r,h));
  const mesh=new T.Mesh(new T.LatheGeometry(profile,40),material);
  mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  const handle=new T.Mesh(new T.TorusGeometry(.033,.008,8,24,Math.PI*1.7),material);
  handle.position.set(x+.067,y+.066,z);handle.rotation.z=-Math.PI*.85;group.add(handle);
  round(.052,.002,x,y+.103,z,walnut);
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
  light(.22,1.925,.22,6);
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
  b(.30,.018,.22,-.19,.46,.46,teal,.003);b(.28,.022,.21,-.19,.48,.46,stone);b(.30,.007,.22,-.19,.495,.46,teal,.003);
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
  b(.59,.07,.292,.08,.896,z,steel,.06);b(.48,.012,.20,.08,.906,z,metal,.035);
  pipe([new T.Vector3(.08,.93,z-.22),new T.Vector3(.08,1.22,z-.22),new T.Vector3(.08,1.29,z-.12),new T.Vector3(.08,1.24,z+.01)],.016,steel,28);
  round(.026,.045,.08,.95,z-.22,steel);b(.012,.055,.05,.13,.99,z-.22,steel,.005);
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
   round(.222,.04,x,.635,v,walnut);b(.43,.092,.39,x,.69,v,linen,.044);
   pipe([new T.Vector3(x-.20,.65,v+.14),new T.Vector3(x-.19,.84,v+.22),new T.Vector3(x,.88,v+.25),new T.Vector3(x+.19,.84,v+.22),new T.Vector3(x+.20,.65,v+.14)],.013,M.brass);
   b(.36,.15,.06,x,.83,v+.22,linen,.028);
  }
  round(.132,.099,-.55,1.01,.533,metal,.248);
  const fruit=fabric('#d6ae41',{roughness:.58,bumpMap:plaster,bumpScale:.0005});
  for(let j=0;j<7;j++){
   const ball=new T.Mesh(new T.SphereGeometry(.075,28,20),j%3===1?leaf2:fruit);
   ball.scale.set(1.3,.82,.88);ball.rotation.z=j*.7;ball.position.set(-.55+Math.cos(j*2.45)*.134,1.071+j*.011,.533+Math.sin(j*2.45)*.134);group.add(ball);
  }
  b(.53,.03,.315,.56,.973,.547,oak,.014);
  for(const x of [.453,.655]){
   cup(x,.988,.552,stone);
  }
  for(const x of [-.723,.723])pendant(x,.42,1.842);
  light(0,1.735,.413,9.5);
  shadow(group,0,.019,1.01,3.55,1.46);
  model.island=group;
 }
 function dining(){
  b(1.52,.07,.83,0,.74,0,oak,.026);
  pendant(0,0,1.76);light(0,1.64,0,7);
  for(const x of [-.48,.48])for(const z of [-.28,.28]){
   b(.06,.72,.06,x,.36,z,walnut);
   const sign=Math.sign(z);
   b(.43,.089,.44,x,.45,sign*.65,linen,.04);b(.43,.345,.084,x,.692,sign*.86,teal,.04).rotation.x=sign*.12;
   round(.147,.019,x,.79,z,stone);round(.102,.012,x,.805,z,linen);
   cup(x+.19,.79,z,stone);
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
 for(const [i,a] of rooms.slice(0,12).entries()){
  if(['stairs','hall','storage'].includes(a.kind))continue;
  if(a.kind==='wet'||(a.area<6&&a.area>3.5&&/^区画/.test(a.name)))place(a,1.5,.73,bath,1);
  else if(a.kind==='kitchen')place(a,2.66,3.29,kitchen)||place(a,2.95,.7,compact);
  else if((!i&&a.area>14&&!/寝室/.test(a.name))||/居間|LDK/.test(a.name)){
   if(!place(a,2.66,3.29,kitchen,1,.5))place(a,2.95,.7,compact,0,.37);
   place(a,2.6,2.48,lounge,2,.367);
   place(a,1.58,1.88,dining,0,.79);
   place(a,.55,.55,lamp,2,.25);place(a,.6,.6,()=>plant(0,0),2,.01);
  }else if(a.area>7&&!/書斎|Study/i.test(a.name))place(a,1.68,2.18,bed,3,0)||place(a,1.45,.6,desk);
  else place(a,1.45,.6,desk,1);
  if(a.area>7)place(a,.6,.6,()=>plant(0,0),0,.96);
 }
 return furniture;
}
