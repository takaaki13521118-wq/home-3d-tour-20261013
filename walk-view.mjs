import * as T from 'three';
import {encodeCloud} from './scan-core.mjs?v=scan1';

export function download(blob,name){
  if(!blob)return;
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
export function drawPlan(canvas,{poses,cloud,cell,walls,free,zones,rooms},chosen=null){
  const g=canvas.getContext('2d'),all=cloud.concat(poses);
  const bounds=k=>all.reduce(([l,h],v)=>[Math.min(l,v[k]),Math.max(h,v[k])],[Infinity,-Infinity]);
  const [x1,x2]=bounds('x'),[z1,z2]=bounds('z'),s=Math.min(900/(x2-x1),670/(z2-z1));
  const x=p=>500+s*(p.x-(x1+x2)/2),z=p=>409+s*(p.z-(z1+z2)/2);
  g.fillStyle='#f6f8f3';g.fillRect(0,0,1000,860);
  g.fillStyle='#284f44';g.font='bold 32px sans-serif';g.fillText('推定平面図   /   相対縮尺',32,50);
  for(const [items,color,size] of [[free,'#d5eade',s*cell+1],[cloud,'#98afa4',3],[walls,'#215447',Math.max(4,s*cell*1.2)]]){
    g.fillStyle=color;
    for(const p of items)g.fillRect(x(p)-size/2,z(p)-size/2,size,size);
  }
  g.beginPath();
  for(const p of poses)p.link?g.lineTo(x(p),z(p)):g.moveTo(x(p),z(p));
  g.strokeStyle='#fff';g.lineWidth=11;g.stroke();g.strokeStyle='#d2702f';g.lineWidth=6;g.stroke();
  function dot(p,color,r,label){
    g.beginPath();g.arc(x(p),z(p),r,0,Math.PI*2);g.fillStyle=color;g.fill();
    if(label){g.fillStyle='white';g.textAlign='center';g.font='bold 21px sans-serif';g.fillText(label,x(p),z(p)+7)}
  }
  for(const p of poses)dot(p,'#d2702f',5);
  dot(poses[0],'#b2501f',17,'始');dot(poses.at(-1),'#b2501f',17,'終');
  zones.filter(z=>!z.repeat).forEach(({via},i)=>dot(via,'#4160ac',19,''+(i+1)));
  rooms.filter(r=>r.neighbours.length).forEach((room,i)=>{
    const p=room.focus,active=room===chosen;
    g.fillStyle=active?'#d87c2a':'#164f43';
    g.fillRect(x(p)-45,z(p)-19,90,38);
    g.textAlign='center';g.fillStyle='white';g.font='bold 22px sans-serif';g.fillText('部屋 '+(i+1),x(p),z(p)+8);
  });
  g.textAlign='left';g.fillStyle='#284f44';g.font='26px sans-serif';
  g.fillText('緑   境界候補      橙   移動経路      青   部屋の接続候補      上   撮影開始方向',32,824);
}

export function drawCloud(canvas,{cloud,poses,d,cell,walls,free},OrbitControls){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(2,devicePixelRatio));renderer.setClearColor(0x102629);
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(53,1,.005,50);
  const controls=new OrbitControls(cam,canvas);controls.minDistance=.02;controls.maxDistance=10;
  const xyz=new Float32Array(cloud.length*3),rgb=new Uint8Array(xyz.length),color=new Float32Array(xyz.length);
  const c=new T.Color();
  cloud.forEach((p,i)=>{
    xyz.set([p.x/d,p.y/d,p.z/d],3*i);
    rgb.set(p.rgb.map(t=>Math.round(255*Math.min(1,Math.max(0,t)))),3*i);
    c.setRGB(...p.rgb,T.SRGBColorSpace).toArray(color,3*i);
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(xyz,3));geo.setAttribute('color',new T.BufferAttribute(color,3));
  geo.computeBoundingBox();
  scene.add(new T.Points(geo,new T.PointsMaterial({vertexColors:true,size:cloud.length<4500?3.6:2.4,sizeAttenuation:false})));
  const path=poses.map(p=>new T.Vector3(p.x/d,p.y/d,p.z/d));
  const segments=path.flatMap((p,i)=>poses[i].link?[path[i-1],p]:[]);
  scene.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(segments),new T.LineBasicMaterial({color:0xffa156})));
  scene.add(new T.Points(new T.BufferGeometry().setFromPoints(path),new T.PointsMaterial({color:0xffb061,size:5,sizeAttenuation:false})));
  // A reversible visual aid only: blank or unobserved cells stay blank.
  // Use the local height range of each wall and never export inferred geometry as measured points.
  const level=cloud.map(p=>p.y/d).sort((a,b)=>a-b);
  const low=level[Math.floor(level.length*.07)],high=level[Math.floor(level.length*.95)];
  const layers=[];
  function layer(cells,color,opacity,isWall){
    if(!cells.length)return;
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false}),cells.length);
    cells.forEach((b,i)=>{
      const bottom=isWall?Math.max(low,b.lo/d):low,top=isWall?Math.min(high,b.hi/d):low+.003;
      mesh.setMatrixAt(i,new T.Matrix4().makeScale(cell/d,Math.max(.001,top-bottom),cell/d).setPosition(b.x/d,(bottom+top)/2,b.z/d));
    });
    mesh.visible=false;layers.push(mesh);scene.add(mesh);
  }
  layer(free,0x62af92,.24,false);layer(walls,0xc0eadc,.46,true);
  const bounds=geo.boundingBox.clone();
  for(const v of path)bounds.expandByPoint(v);
  const center=bounds.getCenter(new T.Vector3());
  const radius=bounds.getSize(new T.Vector3()).length()/2;
  let selected=null,first=true;
  function focus(room){
    selected=room;
    const p=room?.focus;
    controls.target.copy(p?new T.Vector3(p.x/d,p.y/d,p.z/d):center);
    const distance=p?Math.max(cell/d*20,.13):radius;
    const fit=1.065*distance/Math.sin(cam.fov*Math.PI/360)/Math.min(1,cam.aspect);
    cam.position.copy(controls.target).addScaledVector(new T.Vector3(.22,1.3,1).normalize(),fit);
    controls.update();paint();
  }
  const paint=()=>renderer.render(scene,cam),resize=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    cam.aspect=w/h;cam.updateProjectionMatrix();renderer.setSize(w,h,false);if(first){focus(selected);first=false}else paint();
  };
  const observer=new ResizeObserver(resize);observer.observe(canvas);controls.addEventListener('change',paint);resize();
  return {focus,shell(on){layers.forEach(layer=>layer.visible=on);paint()},save:()=>download(new Blob([encodeCloud({xyz,rgb})]),'walk-cloud.ply'),
    dispose(){observer.disconnect();controls.dispose();scene.children.forEach(o=>{o.geometry.dispose();o.material.dispose();o.dispose?.()});renderer.dispose()}};
}

// Interpolate camera centres and rotation, never across an untracked passage.
export function moveView(session,poses,index){
  const cameras=session.trainer.camMeta,i=Math.floor(index),t=index-i;
  const a=cameras[i],b=cameras[i+1];
  if(!t||!b||!poses[i+1]?.link){session.view.lookThrough(Math.round(index));return}
  const rot=r=>new T.Matrix4().set(r[0],r[1],r[2],0,r[3],r[4],r[5],0,r[6],r[7],r[8],0,0,0,0,1);
  const qa=new T.Quaternion().setFromRotationMatrix(rot(a.R));
  const qb=new T.Quaternion().setFromRotationMatrix(rot(b.R));
  const center=c=>new T.Vector3(...c.t).negate().applyMatrix4(rot(c.R).transpose());
  const q=qa.slerp(qb,t);
  const R=new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(q)).transpose().toArray();
  const tr=center(a).lerp(center(b),t).applyQuaternion(q).negate().toArray();
  session.view.setCamera({...a,R,t:tr});
}
