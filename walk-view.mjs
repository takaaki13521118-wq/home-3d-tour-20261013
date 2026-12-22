import {irisPanel} from './walk-iris.mjs?v=iris1';
import {panels} from './walk-surfaces.mjs?v=plus1';
import * as T from 'three';
import {encodeCloud} from './scan-core.mjs?v=scan1';

export function download(blob,name){
  if(!blob)return;
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
export function drawPlan(canvas,{poses,cloud,cell,walls,free,zones,rooms,level,surface},chosen=null,building=null,showGaps=false){
  const g=canvas.getContext('2d'),all=building?.levels?building.cloud.concat(building.poses):cloud.concat(poses);
  const bounds=k=>all.reduce(([l,h],v)=>[Math.min(l,v[k]),Math.max(h,v[k])],[Infinity,-Infinity]);
  const [x1,x2]=bounds('x'),[z1,z2]=bounds('z'),s=Math.min(900/(x2-x1),670/(z2-z1));
  const x=p=>500+s*(p.x-(x1+x2)/2),z=p=>409+s*(p.z-(z1+z2)/2);
  g.fillStyle='#f6f8f3';g.fillRect(0,0,1000,860);
  g.fillStyle='#284f44';g.font='bold 32px sans-serif';g.fillText((level?level+'階  /  ':'')+'推定平面図   /   相対縮尺',32,50);
  for(const [items,color,size] of [[free,'#d5eade',s*cell+1],[cloud,'#98afa4',3],[walls,'#215447',Math.max(4,s*cell*1.2)]]){
    g.fillStyle=color;
    for(const p of items)g.fillRect(x(p)-size/2,z(p)-size/2,size,size);
  }
  if(showGaps&&surface){
    const size=Math.max(5,s*cell);
    g.fillStyle='#dc3246c9';
    for(const p of surface.weak)g.fillRect(x(p)-size/2,z(p)-size/2,size,size);
    g.fillStyle='#b11c2b';g.fillText('赤   追加撮影の目安',640,50);
  }
  g.beginPath();
  for(const p of poses)p.link?g.lineTo(x(p),z(p)):g.moveTo(x(p),z(p));
  g.strokeStyle='#fff';g.lineWidth=11;g.stroke();g.strokeStyle='#d2702f';g.lineWidth=6;g.stroke();
  function dot(p,color,r,label){
    g.beginPath();g.arc(x(p),z(p),r,0,Math.PI*2);g.fillStyle=color;g.fill();
    if(label){g.fillStyle='white';g.textAlign='center';g.font='bold 21px sans-serif';g.fillText(label,x(p),z(p)+7)}
  }
  for(const p of poses)dot(p,'#d2702f',5);
  for(const {path,landing} of building?.stairs||[]){
    g.beginPath();
    path.forEach((p,i)=>i?g.lineTo(x(p),z(p)):g.moveTo(x(p),z(p)));
    g.strokeStyle='#834492';g.lineWidth=8;g.setLineDash([13,7]);g.stroke();g.setLineDash([]);
    dot(landing||path[Math.floor(path.length/2)],'#723881',26,level===1?'上り':'下り');
    if(landing){
      g.textAlign='center';g.font='bold 23px sans-serif';g.fillStyle='#723881';
      g.fillText('踊り場',x(landing),z(landing)+(z(landing)>675?-36:49));
    }
  }
  dot(poses[0],'#b2501f',17,'始');dot(poses.at(-1),'#b2501f',17,'終');
  zones.filter(z=>!z.repeat).forEach(({via},i)=>dot(via,'#4160ac',19,''+(i+1)));
  rooms.filter(r=>r.neighbours.length).forEach((room,i)=>{
    const p=room.focus,active=room===chosen;
    g.fillStyle=active?'#d87c2a':'#164f43';
    g.fillRect(x(p)-45,z(p)-19,90,38);
    g.textAlign='center';g.fillStyle='white';g.font='bold 22px sans-serif';g.fillText('部屋 '+(i+1),x(p),z(p)+8);
  });
  g.textAlign='left';g.fillStyle='#284f44';g.font='26px sans-serif';
  if(level)g.fillText('紫の破線   階段候補（上下階をつなぐ経路）',32,780);
  g.fillText('緑   境界候補      橙   移動経路      青   部屋の接続候補      上   撮影開始方向',32,824);
}

export function drawCloud(canvas,map,OrbitControls){
  const {cloud,poses,d,levels,stairs=[]}=map;
  const floors=levels||[map],cell=floors[0].cell;
  let mode='all',showShell=false;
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
  const vec=p=>new T.Vector3(p.x/d,p.y/d,p.z/d);
  const path=poses.map(vec),parts=[],layers=[];
  function track(list,id,color){
    const pts=list.map(vec),segments=pts.flatMap((p,i)=>list[i].link&&i?[pts[i-1],p]:[]);
    const line=new T.LineSegments(new T.BufferGeometry().setFromPoints(segments),new T.LineBasicMaterial({color}));
    const nodes=new T.Points(new T.BufferGeometry().setFromPoints(pts),new T.PointsMaterial({color,size:id==='stairs'?7:5,sizeAttenuation:false}));
    for(const obj of [line,nodes]){scene.add(obj);parts.push({obj,id})}
  }
  // Keep actual tread observations distinct from the inferred flight.
  for(const stair of stairs){
    const route=poses.slice(stair.start,stair.end+1);
    track(route,'stairs',0xffb2ff);
    const strip=new T.BufferGeometry().setFromPoints(stair.points.map(vec));
    const obj=new T.Points(strip,new T.PointsMaterial({color:0xdca0ed,size:3.5,sizeAttenuation:false}));
    scene.add(obj);parts.push({obj,id:'stairs'});
  }
  let showGaps=false;
  const lights=new T.HemisphereLight(0xfff5ec,0xabbec8,1.75);
  const sun=new T.DirectionalLight(0xfff7e8,1.85);sun.position.set(2,5,3);
  scene.add(lights,sun);
  for(const floor of floors){
    const {cell,free,walls,level:id,surface}=floor;
    track(floor.poses,id,0xffa156);
    if(!surface)continue;
    const {low,high,weak}=surface;
    const markers=new T.BufferGeometry().setFromPoints(weak.map(b=>vec({...b,y:low+cell*.3})));
    const dots=new T.Points(markers,new T.PointsMaterial({color:0xff3651,size:5,sizeAttenuation:false,depthTest:false}));
    dots.renderOrder=10;dots.visible=false;layers.push({mesh:dots,id,gap:true});scene.add(dots);
    if(!(high>low))continue;
    function layer(vertices,color,side=T.DoubleSide){
      if(!vertices.length)return;
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();
      const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color,side,roughness:.94}));
      mesh.scale.setScalar(1/d);
      mesh.visible=false;layers.push({mesh,id});scene.add(mesh);
    }
    const slabs=panels(free,cell,low,high),shell=panels(walls,cell,low,high,true);
    layer(slabs.base,0xcba779);
    layer(slabs.lid,0xfff5e8,T.FrontSide); // open cutaway from above
    layer(shell.vertical,0xe5e3d8);layer(shell.lid,0x6a9787);
  }
  function visibility(){
    for(const {mesh,id,gap} of layers)mesh.visible=(gap?showGaps:showShell)&&(mode==='all'||mode===id);
    for(const {obj,id} of parts)obj.visible=mode==='all'||mode===id;
  }
  const bounds=geo.boundingBox.clone();
  for(const v of path)bounds.expandByPoint(v);
  const center=bounds.getCenter(new T.Vector3());
  const radius=bounds.getSize(new T.Vector3()).length()/2;
  const whole=cloud.map(vec).concat(path);
  let selected=null,first=true,frame=center,reach=radius,visible=whole;
  function select(key){
    if(!levels||mode===key)return;
    mode=key;visibility();
    const floor=levels.find(l=>l.level===key);
    const points=floor?.cloud||stairs.flatMap(s=>s.points);
    const route=floor?.poses||stairs.flatMap(s=>s.path);
    const ids=new Set(points);
    geo.setIndex(mode==='all'?null:cloud.flatMap((p,i)=>ids.has(p)?[i]:[]));
    visible=mode==='all'?whole:[...points,...route].map(vec);
    const box=mode==='all'?bounds:new T.Box3().setFromPoints(visible);
    frame=box.getCenter(new T.Vector3());reach=box.getSize(new T.Vector3()).length()/2;
    focus(null);
  }
  function focus(room){
    selected=room;
    const p=room?.focus;
    controls.target.copy(p?new T.Vector3(p.x/d,p.y/d,p.z/d):frame);
    const distance=p?Math.max(cell/d*20,.13):reach;
    const fov=cam.fov*Math.PI/360;
    let fit=1.065*distance/Math.sin(fov)/Math.min(1,cam.aspect);
    const dir=(levels?new T.Vector3(1,.36,.22):new T.Vector3(.22,1.3,1)).normalize();
    if(levels&&!p){
      const right=new T.Vector3().crossVectors(cam.up,dir).normalize();
      const up=new T.Vector3().crossVectors(dir,right),v=new T.Vector3();
      fit=.04;
      for(const point of visible){
        v.subVectors(point,frame);
        const size=Math.max(Math.abs(v.dot(right))/cam.aspect,Math.abs(v.dot(up)));
        fit=Math.max(fit,v.dot(dir)+size*1.13/Math.tan(fov));
      }
    }
    cam.position.copy(controls.target).addScaledVector(dir,fit);
    controls.update();paint();
  }
  const paint=()=>renderer.render(scene,cam),resize=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    cam.aspect=w/h;cam.updateProjectionMatrix();renderer.setSize(w,h,false);if(first){focus(selected);first=false}else paint();
  };
  const observer=new ResizeObserver(resize);observer.observe(canvas);controls.addEventListener('change',paint);resize();
  return {focus,select,gaps(on){showGaps=on;visibility();paint()},shell(on){showShell=on;visibility();paint()},save:()=>download(new Blob([encodeCloud({xyz,rgb})]),'walk-cloud.ply'),
    dispose(){observer.disconnect();controls.dispose();scene.children.forEach(o=>{o.geometry?.dispose();o.material?.dispose();o.dispose?.()});renderer.dispose()}};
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

// View the same equirectangular projection used for export. Keep unsupported
// directions visible as a grid and preserve the original shots for comparison.
export function photoViewer(el,pano,files,signal){
  const {pixels,width,height,directions,anchor}=pano;
  const sheet=el('Overview');sheet.width=width;sheet.height=height;
  sheet.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
  const canvas=el('Look'),src=el('Source'),strip=el('Shots');
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(48,1,.01,10);
  const texture=new T.CanvasTexture(sheet);texture.colorSpace=T.SRGBColorSpace;
  const mesh=new T.Mesh(new T.SphereGeometry(1,96,48).scale(-1,1,1),new T.MeshBasicMaterial({map:texture}));
  scene.add(mesh);
  let yaw=0,pitch=0,drag=null;
  const render=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const scale=Math.min(2,devicePixelRatio);
    if(canvas.width!==Math.floor(w*scale)||canvas.height!==Math.floor(h*scale))renderer.setSize(w*scale,h*scale,false);
    cam.aspect=w/h;cam.updateProjectionMatrix();
    cam.lookAt(-Math.cos(yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.sin(yaw)*Math.cos(pitch));
    renderer.render(scene,cam);
    const degrees=Math.round(yaw*180/Math.PI);
    el('Angle').textContent=((degrees%360+360)%360)+'°';
  };
  const observer=new ResizeObserver(render);observer.observe(canvas);
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,yaw,pitch};
  };
  canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=()=>drag=null;
  canvas.onpointermove=e=>{
    if(!drag||!e.isPrimary)return;
    const factor=cam.fov*Math.PI/180/canvas.clientHeight;
    yaw=drag.yaw+(drag.x-e.clientX)*factor;
    pitch=T.MathUtils.clamp(drag.pitch+(drag.y-e.clientY)*factor,-1.5,1.5);
    render();
  };
  canvas.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();yaw+=e.key==='ArrowLeft'?-.14:e.key==='ArrowRight'?.14:0;
    pitch=T.MathUtils.clamp(pitch+(e.key==='ArrowUp'?-.14:e.key==='ArrowDown'?.14:0),-1.5,1.5);render();
  };
  sheet.onclick=e=>{
    const b=sheet.getBoundingClientRect();
    yaw=((e.clientX-b.left)/b.width-.5)*2*Math.PI;
    pitch=T.MathUtils.clamp(((e.clientY-b.top)/b.height-.5)*Math.PI,-1.5,1.5);render();
  };
  const urls=files.map(f=>URL.createObjectURL(f));
  function select(d){
    yaw=d.yaw;pitch=d.pitch;src.src=urls[d.index];src.alt='元の写真 '+(d.index+1);
    for(const b of strip.children)b.setAttribute('aria-pressed',String(+b.dataset.shot===d.index));
    render();
  }
  for(const d of directions){
    const b=document.createElement('button'),img=document.createElement('img');
    b.dataset.shot=d.index;img.alt='';img.src=urls[d.index];img.loading='lazy';
    b.append(img,'写真 '+(d.index+1));b.onclick=()=>select(d);strip.append(b);
  }
  el('Center').onclick=()=>select(directions[anchor]);
  el('PanoSave').onclick=()=>{
    const original=document.createElement('canvas');original.width=width;original.height=height;
    original.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
    original.toBlob(b=>download(b,'room-panorama.jpg'),'image/jpeg',.95);
  };
  irisPanel(el,pano,files,urls,signal,data=>{
    sheet.getContext('2d').putImageData(new ImageData(data,width,height),0,0);
    texture.needsUpdate=true;render();
  },download);
  select(directions[anchor]);
  signal.addEventListener('abort',()=>{
    observer.disconnect();mesh.geometry.dispose();mesh.material.dispose();texture.dispose();renderer.dispose();
    canvas.onpointerdown=canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=canvas.onpointermove=canvas.onkeydown=null;
    el('Center').onclick=el('PanoSave').onclick=sheet.onclick=null;
    src.removeAttribute('src');strip.replaceChildren();sheet.width=sheet.height=1;
    for(const u of urls)URL.revokeObjectURL(u);
  },{once:true});
}
