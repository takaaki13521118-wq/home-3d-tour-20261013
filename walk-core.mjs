import {detectLevels} from './walk-levels.mjs?v=turn1';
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
  let light=0,change=0,sharpness=0;
  for(let i=0;i<gray.length;i++){
    const k=i*4;
    gray[i]=(data[k]+2*data[k+1]+data[k+2])/4;
    light+=gray[i];if(prev)change+=Math.abs(gray[i]-prev[i]);
  }
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x;
    const lap=4*gray[i]-gray[i-1]-gray[i+1]-gray[i-w]-gray[i+w];sharpness+=lap*lap;
    if(Math.abs(lap)>23)
      tiles[Math.floor(y*3/h)*4+Math.floor(x*4/w)]++;
  }
  const detail=tiles.map(v=>v>23),ok=detail.filter(Boolean).length,avg=light/gray.length,delta=change/gray.length;
  const hint=avg<40?'暗い場所です。照明をつけてください':avg>230?'明るすぎます。逆光を避けてください':
    ok<3?'模様のある物やドア枠を一緒に映してください':delta>53?'速すぎるかもしれません。少しゆっくり':
    prev&&delta<1.4?'向きを変えるだけでなく、少し横へ移動してください':
    ok<7?'赤い部分も角度を変えて撮りましょう':'前の景色を残しながらゆっくり進んでください';
  return {gray,detail,hint,usable:avg>=40&&avg<=230&&ok>=3&&delta<=53,delta,sharpness:sharpness/((w-2)*(h-2))};
}
export function mapScan({cams,points,breaks=[],photos=false}){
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
  if(photos){
    for(const p of poses)p.link=false;
    return {photos,poses,cloud,d,cell:d/80,rooms:[],zones:[],free:[],walls:[]};
  }
  const lengths=poses.slice(1).map((p,i)=>Math.hypot(p.x-poses[i].x,p.z-poses[i].z));
  const step=q(lengths,.5);
  poses.forEach((p,i)=>{p.link=!!i&&!breaks.some(k=>k>poses[i-1].i&&k<=p.i)&&p.i-poses[i-1].i<=2&&lengths[i-1]<Math.min(d*.46,Math.max(step*5,d*.04))});
  const split=detectLevels(poses,cloud);
  if(!split?.stairs){
    const floor=projectFloor(poses,cloud,cams,d,!!split?.uncertain);
    if(split?.reason)floor.reason=split.reason;
    return floor;
  }
  const levels=split.indices.map((ids,k)=>{
    const local=ids.map((n,j)=>({...split.poses[n],link:split.poses[n].link&&ids[j-1]===n-1}));
    const layer=projectFloor(local,split.layers[k],ids.map(n=>cams[n]),d,false,split.rise);
    layer.level=k+1;
    return layer;
  });
  const stairs=split.stairs.map(({path,start,end,ascending,turn,landing,drop,points})=>({
    path,start,end,ascending,turn,landing,drop,points,
    rooms:levels.map((l,i)=>l.poses.find(p=>p.i===path.at(i?-1:0).i)?.room)
  }));
  return {poses:split.poses,cloud:split.cloud,levels,stairs,d,rise:split.rise,
    zones:levels.flatMap(l=>l.zones),rooms:levels.flatMap(l=>l.rooms)};
}
function projectFloor(poses,cloud,cams,d,uncertain=false,rise=0){
  const floor=q(cloud.map(p=>p.y),.07),ceil=q(cloud.map(p=>p.y),.95);
  // Camera height range stays local even when the overall route gets longer.
  const cell=Math.max(d/160,Math.min(d/40,(ceil-floor)/17)),grid=new Map();
  function at(x,z){
    const u=Math.round(x/cell),v=Math.round(z/cell),key=u+','+v;
    if(!grid.has(key))grid.set(key,{u,v,x:u*cell,z:v*cell,hits:0,min:Infinity,max:-Infinity,free:0});
    return grid.get(key);
  }
  // Collapse horizontal strata. A tall stack of features is stronger boundary evidence
  // than a single isolated feature. Furniture can still produce such stacks.
  const qEye=q(poses.map(p=>p.y),.5);
  for(const p of cloud){
    if(p.y<=floor||p.y>=ceil)continue;
    const b=at(p.x,p.z); b.hits++; if(Math.abs(p.y-qEye)<(ceil-floor)*.29)b.mid=true; b.min=Math.min(b.min,p.y); b.max=Math.max(b.max,p.y);
  }
  // A lintel can make a doorway look like a solid wall when projected down.
  // Reserve a narrow corridor around actually tracked steps only.
  for(let i=0;i<poses.length;i++){
    const p=poses[i],a=p.link?poses[i-1]:p;
    const steps=Math.ceil(Math.hypot(a.x-p.x,a.z-p.z)/cell*2)||1;
    for(let k=0;k<=steps;k++){
      const b=at(a.x+(p.x-a.x)*k/steps,a.z+(p.z-a.z)*k/steps);
      b.path=true;b.free++;
    }
  }
  const cells=[...grid.values()].filter(b=>b.hits);
  for(const b of cells){
    let lo=b.min,hi=b.max,n=b.hits,mid=b.mid;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const other=grid.get((b.u+i)+','+(b.v+j));
      if(other&&other!==b){lo=Math.min(lo,other.min);hi=Math.max(hi,other.max);n+=other.hits;mid||=other.mid}
    }
    b.lo=lo;b.hi=hi;
    b.wall=!!mid&&!b.path&&n>=3&&hi-lo>(ceil-floor)*.18;
    b.vertical=lo<ceil-(ceil-floor)*.23&&hi>floor+(ceil-floor)*.27;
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
      if(Number.isFinite(len))for(let s=0;s<len-cell;s+=cell*.85){
        const b=at(p.x+Math.sin(a)*s,p.z-Math.cos(a)*s);
        b.free++;
        if(b.lastView!==i){b.views=(b.views||0)+1;b.lastView=i}
      }
    });
  }
  const walls=cells.filter(b=>b.wall);
  // Require actual wall returns near camera height. Distant side walls and
  // stair edges below the viewer must not form a doorway at the landing.
  const jambs=walls.filter(b=>b.vertical&&(!rise||b.hi>qEye-.12*rise&&b.lo<qEye+.12*rise));
  const zones=uncertain?[]:detectPassages(poses,jambs,cell,rise);
  const rooms=roomGraph(poses,zones,cell);
  return {poses,cloud,cell,walls,uncertain,free:[...grid.values()].filter(b=>b.free&&!b.wall),zones,rooms,d};
}
// Look for a transverse partition with returns on BOTH sides of the path.
// Sweep the normal to allow oblique entries. Score whole wall spans rather
// than requiring the camera to be centred between the two jambs.
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function detectPassages(poses,walls,cell,rise=0){
  const ranked=[];
  const sparse=walls.length<3&&walls.every(w=>w.hits==null);
  for(let i=2;i+2<poses.length;i++){
    const p=poses[i];
    function anchor(dir){
      let j=i;
      while(Math.abs(i-j)<2||dist(poses[j],p)<6*cell){
        if(!poses[j+dir]||!poses[dir===1?j+1:j].link)return null;
        j+=dir;
      }
      return poses[j];
    }
    const a=anchor(-1),b=anchor(1);
    if(!a||!b||dist(a,b)<8*cell)continue;
    if([a,b].some(v=>Math.abs(v.y-p.y)>.17*dist(v,p)))continue;
    const tangent=Math.atan2(b.z-a.z,b.x-a.x);
    const nearby=walls.filter(w=>dist(p,w)<15*cell);
    let best=0,candidate;
    for(let angle=-48;angle<=48;angle+=6){
      const theta=tangent+angle*Math.PI/180,dx=Math.cos(theta),dz=Math.sin(theta);
      const along=w=>((w.x-p.x)*dx+(w.z-p.z)*dz)/cell;
      if(along(a)>-3||along(b)<3)continue;
      const bins=[new Set(),new Set()];
      let support=0;
      for(const w of nearby){
        const depth=Math.abs(along(w)),r=((w.x-p.x)*dz-(w.z-p.z)*dx)/cell;
        if(depth>1.35||Math.abs(r)<.9)continue;
        bins[+(r>0)].add(Math.round(Math.abs(r)));
        support+=1-depth*.58;
      }
      const [l,r]=bins.map(side=>Math.min(...side));
      if(rise&&(l+r)*cell>.52*rise)continue;
      if(rise){
        // Long parallel returns at the same width on both sides normally
        // indicate the sides of a corridor continuing through this slice.
        const alongSides=[new Set(),new Set()];
        for(const w of nearby){
          const u=along(w),v=((w.x-p.x)*dz-(w.z-p.z)*dx)/cell;
          if(Math.abs(u)>2&&Math.abs(u)<9&&Math.abs(Math.abs(v)-(v>0?r:l))<2.6)
            alongSides[+(v>0)].add(Math.round(u));
        }
        if(alongSides.every(set=>set.size>=6))continue;
      }
      if(l+r>11||!sparse&&bins.some(side=>side.size<3))continue;
      // A continuous narrow corridor is not a succession of doors.
      const clear=w=>nearby.every(t=>dist(w,t)>cell*Math.max(2,Math.min(4,(l+r)*.48)));
      if(!clear(a)||!clear(b))continue;
      const score=support+2*Math.min(bins[0].size,bins[1].size)-Math.abs(angle)/90;
      if(score>best){best=score;candidate={from:a,via:p,to:b,normal:[dx,dz],score,index:i}}
    }
    if(candidate)ranked.push(candidate);
  }
  const chosen=[];
  for(const c of ranked.sort((a,b)=>b.score-a.score)){
    if(chosen.some(w=>Math.abs(w.index-c.index)<4&&dist(w.via,c.via)<cell*7))continue;
    chosen.push(c);
  }
  return chosen.sort((a,b)=>a.index-b.index);
}

// Reuse both sides when walking through the same opening in reverse.
// Different recordings never get a fabricated connecting camera segment.
export function roomGraph(poses,zones,cell){
  const nodes=[],portals=[];
  const make=()=>{const n={id:nodes.length,poses:[],neighbours:new Set()};nodes.push(n);return n};
  let current;
  for(let i=0;i<poses.length;i++){
    const p=poses[i],crossing=zones.find(z=>z.via===p);
    if(!p.link){
      const near=poses.slice(0,i).find(q=>dist(q,p)<1.6*cell&&Math.cos(q.a-p.a)>.6);
      current=near?nodes[near.room]:make();
    }
    if(crossing){
      const [x,z]=crossing.normal;
      const same=portals.find(t=>dist(t.via,p)<cell*4&&Math.abs(x*t.normal[0]+z*t.normal[1])>.72);
      if(same){
        const forward=x*same.normal[0]+z*same.normal[1]>0;
        current=nodes[forward?same.end:same.start];crossing.repeat=true;
      }else{
        const next=make();
        crossing.start=current.id;crossing.end=next.id;portals.push(crossing);
        current.neighbours.add(next.id);next.neighbours.add(current.id);current=next;
      }
    }
    current.poses.push(p);p.room=current.id;
  }
  return nodes.map(n=>({...n,neighbours:[...n.neighbours],focus:n.poses[Math.floor(n.poses.length/2)]}));
}

// No held-out camera. Splat.js treats every non-negative value as a view index.
export const trainingOptions={lowMem:true,fenceRing:2,gpuChunkMs:120,maxViewW:640,maxViewH:640,
  initTarget:16000,holdout:-1,maskTraining:false,trainer:{maxSplats:64000,entriesCap:1600000,shDeg:1}};

// All files share the camera calibration and one global solve, never concatenate
// independently scaled point clouds. Reserve enough observations per short clip.
export function clipBudget(durations){
  if(!durations.length||durations.length>4)throw Error('動画は一度に1〜4本を選んでください。');
  const counts=durations.map(frameCount),total=counts.reduce((s,n)=>s+n,0);
  if(durations.reduce((s,d)=>s+d,0)>180.05)throw Error('動画は合計3分以内で選んでください。');
  if(total<=180)return counts;
  const scale=(180-10*counts.length)/(total-10*counts.length);
  return counts.map(n=>10+Math.floor((n-10)*scale));
}

// Accept a clip only when several different frames see common, spatially
// distributed, triangulated features. Allow transitive joins A–B–C.
export function clipLinks({cams,points},breaks){
  const clip=i=>breaks.reduce((n,b)=>n+Number(i>=b),0);
  const groups=Array.from({length:breaks.length+1},()=>[]),edges=[];
  for(const c of cams)groups[clip(c.imgIdx)].push(c.imgIdx);
  const seen=new Set([0]);
  for(let a=0;a<groups.length;a++)for(let b=a+1;b<groups.length;b++){
    const freq=new Map(),spread=[new Set(),new Set()],camById=new Map(cams.map(c=>[c.imgIdx,c]));
    let shared=0;
    for(const p of points){
      const l=p.views.filter(i=>clip(i)===a),r=p.views.filter(i=>clip(i)===b);
      if(!l.length||!r.length||l.length+r.length<3)continue;
      shared++;
      for(const i of [...l,...r]){
        const cam=camById.get(i);
        if(!cam)continue;
        const {R,t}=cam,v=row=>dot(R.slice(3*row,3*row+3),p.X)+t[row],depth=v(2);
        if(depth<=0)continue;
        const k=cam.f/(Math.max(cam.cx,cam.cy)*2*depth);
        const f=freq.get(i)||{n:0,bins:new Set()};
        f.n++;f.bins.add(Math.round(8*v(0)*k)+','+Math.round(8*v(1)*k));freq.set(i,f);
      }
    }
    for(const [i,f] of freq)if(f.n>=5&&f.bins.size>=3)spread[clip(i)===a?0:1].add(i);
    if(shared>=24&&spread.every(s=>s.size>=3))edges.push({a,b,shared});
  }
  for(let pass=0;pass<groups.length;pass++)for(const {a,b} of edges){
    if(seen.has(a)||seen.has(b)){seen.add(a);seen.add(b)}
  }
  const missing=[];
  groups.forEach((g,i)=>{
    if(!seen.has(i)||g.length<4)missing.push(i+1);
  });
  return {edges,missing};
}

// A spurious initial pose can rotate the entire plan and stretch the point cloud.
// Drop isolated jumps only against a locally stable baseline in the SAME recording.
// Never trim a whole remote cluster simply because another clip starts elsewhere.
export function prunePoseSpikes(recon,breaks=[]){
  const centers=recon.cams.map(({R,t})=>[0,1,2].map(i=>-t[0]*R[i]-t[1]*R[i+3]-t[2]*R[i+6]));
  const steps=centers.map((v,i)=>i?Math.hypot(...sub(v,centers[i-1])):0);
  const removed=new Set();
  const stops=[0,...breaks,Infinity];
  for(let seg=1;seg<stops.length;seg++){
    const ix=Array.from(recon.cams.keys()).filter(i=>recon.cams[i].imgIdx>=stops[seg-1]&&recon.cams[i].imgIdx<stops[seg]);
    if(ix.length<9)continue;
    const lo=ix[0],hi=ix.at(-1);
    for(const i of ix){
      const local=[];
      for(let j=Math.max(lo+1,i-5);j<=Math.min(hi,i+5);j++){
        if(j!==i&&j!==i+1&&recon.cams[j].imgIdx-recon.cams[j-1].imgIdx===1)local.push(steps[j]);
      }
      if(local.length<4)continue;
      const scale=q(local,.75);
      if(!(scale>0))continue;
      const jump=j=>steps[j]>scale*8&&recon.cams[j].imgIdx-recon.cams[j-1].imgIdx===1;
      if(i!==lo&&!jump(i)||i!==hi&&!jump(i+1))continue;
      if(i!==lo&&i!==hi&&Math.hypot(...sub(centers[i-1],centers[i+1]))>scale*4)continue;
      removed.add(recon.cams[i].imgIdx);
    }
  }
  if(removed.size){
    recon.cams=recon.cams.filter(c=>!removed.has(c.imgIdx));
    recon.points=recon.points.filter(p=>{
      if(!p.views)return true;
      p.views=p.views.filter(i=>!removed.has(i));p.nObs=p.views.length;
      return p.nObs>=2;
    });
    recon.rejected=removed.size;
  }
}

// A replay covers exactly one tracked run. Restarting at its end is an
// explicit action, so the viewer never flies across a missing passage.
export function replaySpan(poses,cursor){
  const last=poses.length-1;
  if(last<1)return null;
  const start=cursor>=last?0:Math.max(0,cursor);
  let end=Math.floor(start);
  while(end<last&&poses[end+1].link)end++;
  return end>start?{start,end}:null;
}
