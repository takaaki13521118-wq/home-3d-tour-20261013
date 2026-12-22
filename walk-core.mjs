// Relative coordinates only. SfM cameras use x right, y down, z forward.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>a.map(v=>v/(Math.hypot(...a)||1));
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const q=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.floor((a.length-1)*p)];
export const sector=deg=>Math.floor((((deg+15)%360)+360)%360/30);
export function heading({alpha,beta,gamma}){
  if(![alpha,beta,gamma].every(Number.isFinite))return null;
  const x=-Math.sin(gamma*Math.PI/180), y=Math.sin(beta*Math.PI/180)*Math.cos(gamma*Math.PI/180);
  return Math.hypot(x,y)<.35?null:Math.atan2(x,y)*180/Math.PI-alpha;
}
export function frameCount(duration){
  if(!Number.isFinite(duration)||duration<2||duration>180.05)throw Error('2秒〜3分の動画を選んでください。長い動画は重なる部分を残して分けてください。');
  return Math.min(180,Math.max(10,Math.ceil(duration*2.5)));
}
// Tiny luminance tiles: this reports usable detail in the image, not completed 3D geometry.
export function inspect(data,prev,w=96,h=72){
  const gray=new Uint8Array(w*h),tiles=new Array(12).fill(0);
  let light=0,change=0;
  for(let i=0;i<gray.length;i++){
    const k=i*4;
    gray[i]=(data[k]+2*data[k+1]+data[k+2])/4;
    light+=gray[i];if(prev)change+=Math.abs(gray[i]-prev[i]);
  }
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x;
    if(Math.abs(4*gray[i]-gray[i-1]-gray[i+1]-gray[i-w]-gray[i+w])>23)
      tiles[Math.floor(y*3/h)*4+Math.floor(x*4/w)]++;
  }
  const detail=tiles.map(v=>v>23),ok=detail.filter(Boolean).length,avg=light/gray.length,delta=change/gray.length;
  const hint=avg<40?'暗い場所です。照明をつけてください':avg>230?'明るすぎます。逆光を避けてください':
    ok<3?'模様のある物やドア枠を一緒に映してください':delta>53?'速すぎるかもしれません。少しゆっくり':
    prev&&delta<1.4?'向きを変えるだけでなく、少し横へ移動してください':
    ok<7?'オレンジの部分も角度を変えて撮りましょう':'前の景色を残しながらゆっくり進んでください';
  return {gray,detail,hint,usable:avg>=40&&avg<=230&&ok>=3&&delta<=53,delta};
}
export function mapScan({cams,points}){
  if(cams.length<3||points.length<32)throw Error('共通する特徴が少なすぎます。');
  const down=unit([3,4,5].map(i=>cams.reduce((v,c)=>v+c.R[i],0)));
  const right=unit(cross(down,cams[0].R.slice(6))),front=cross(right,down);
  if(Math.hypot(...front)<.98)throw Error('水平を判断できません。');
  const center=({R,t})=>[0,1,2].map(i=>-t[0]*R[i]-t[1]*R[i+3]-t[2]*R[i+6]);
  const origin=center(cams[0]);
  function transform(v){
    const a=sub(v,origin);
    return {x:dot(a,right),y:-dot(a,down),z:-dot(a,front)};
  }
  const poses=cams.map(c=>{
    const f=c.R.slice(6);
    return {...transform(center(c)),i:c.imgIdx,a:Math.atan2(dot(f,right),dot(f,front))};
  });
  const raw=points.map(p=>({...transform(p.X),rgb:p.rgb,n:p.nObs})).filter(p=>Number.isFinite(p.x+p.y+p.z));
  const d=q(raw.map(p=>Math.hypot(p.x,p.y,p.z)),.94);
  if(!(d>0))throw Error('奥行きが推定できません。');
  const cloud=raw.filter(p=>Math.hypot(p.x,p.y,p.z)<d*1.6);
  const lengths=poses.slice(1).map((p,i)=>Math.hypot(p.x-poses[i].x,p.z-poses[i].z));
  const step=q(lengths,.5);
  poses.forEach((p,i)=>{p.link=!!i&&p.i-poses[i-1].i<=2&&lengths[i-1]<Math.min(d*.46,Math.max(step*5,d*.04))});
  const cell=d/62, grid=new Map();
  function at(x,z){
    const u=Math.round(x/cell),v=Math.round(z/cell),key=u+','+v;
    if(!grid.has(key))grid.set(key,{u,v,x:u*cell,z:v*cell,hits:0,min:Infinity,max:-Infinity,free:0});
    return grid.get(key);
  }
  // Collapse horizontal strata. A tall stack of features is stronger boundary evidence
  // than a single isolated feature. Furniture can still produce such stacks.
  const floor=q(cloud.map(p=>p.y),.07),ceil=q(cloud.map(p=>p.y),.95);
  for(const p of cloud){
    if(p.y<=floor||p.y>=ceil)continue;
    const b=at(p.x,p.z); b.hits++; b.min=Math.min(b.min,p.y); b.max=Math.max(b.max,p.y);
  }
  const cells=[...grid.values()];
  for(const b of cells){
    let lo=b.min,hi=b.max,n=b.hits;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const other=grid.get((b.u+i)+','+(b.v+j));
      if(other&&other!==b){lo=Math.min(lo,other.min);hi=Math.max(hi,other.max);n+=other.hits}
    }
    b.wall=n>=3&&hi-lo>(ceil-floor)*.18;
  }
  // Nearest observed boundary per azimuth, restricted to each view's field of view.
  for(let i=0;i<poses.length;i++){
    const p=poses[i],cam=cams[i],rays=new Float32Array(72).fill(Infinity);
    const half=Math.atan(cam.cx/cam.f);
    for(const b of cells){
      if(!b.wall)continue;
      const dx=b.x-p.x,dz=b.z-p.z,a=Math.atan2(dx,-dz)-p.a;
      if(Math.cos(a)<Math.cos(half))continue;
      const k=Math.round((a/Math.PI*36+144)%72)%72;
      rays[k]=Math.min(rays[k],Math.hypot(dx,dz));
    }
    rays.forEach((len,k)=>{
      const a=p.a+k*Math.PI/36;
      if(Number.isFinite(len))for(let s=0;s<len-cell;s+=cell*.85)at(p.x+Math.sin(a)*s,p.z-Math.cos(a)*s).free++;
    });
  }
  const walls=cells.filter(b=>b.wall);
  const zones=detectPassages(poses,walls,cell);
  return {poses,cloud,cell,walls,free:[...grid.values()].filter(b=>b.free&&!b.wall),zones,d};
}
// A neck between two wider spaces, traversed continuously. No links across failed tracking.
export function detectPassages(poses,walls,cell){
  const zones=[];
  const clear=poses.map(p=>{
    let nearest=24;
    for(const b of walls)nearest=Math.min(nearest,Math.hypot(p.x-b.x,p.z-b.z)/cell);
    return nearest;
  });
  let start=0,last=-1;
  for(let i=0;i<poses.length;i++){
    if(!poses[i].link){start=i;last=-1;continue}
    const p=poses[i],r=clear[i];
    if(i-start<3||r<1||r>7||r>clear[i-1]||r>=clear[i+1]||i+3>=poses.length)continue;
    const before=poses.slice(start,i).findLastIndex((_,j)=>clear[j]>r*1.75+1);
    let after=i+1;
    while(after<poses.length&&poses[after].link&&clear[after]<=r*1.75+1)after++;
    if(before<0||!poses[after]?.link)continue;
    const a=poses[start+before],b=poses[after],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    if(len<cell*7||(a.x-p.x)*(b.x-p.x)+(a.z-p.z)*(b.z-p.z)>=0)continue;
    const sides=new Set();
    for(const w of walls){
      const x=(w.x-p.x)/cell,z=(w.z-p.z)/cell;
      if(Math.abs(x*dx+z*dz)<len*2.5&&Math.hypot(x,z)<r*2.3+1)sides.add(Math.sign(x*dz-z*dx));
    }
    if(!sides.has(1)||!sides.has(-1))continue;
    const from=last<0?a:zones[last].to;
    zones.push({from,via:p,to:b});last=zones.length-1; start=i;
  }
  return zones;
}

// No held-out camera. Splat.js treats every non-negative value as a view index.
export const trainingOptions={lowMem:true,fenceRing:2,gpuChunkMs:120,maxViewW:640,maxViewH:640,
  initTarget:16000,holdout:-1,maskTraining:false,trainer:{maxSplats:64000,entriesCap:1600000,shDeg:1}};
