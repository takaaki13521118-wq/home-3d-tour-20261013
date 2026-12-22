// Scale-free tests in the shared SfM frame. A height change alone is ambiguous.
const clamp=t=>Math.max(0,Math.min(1,t));
const quant=(a,f)=>a.slice().sort((a,b)=>a-b)[Math.floor(f*(a.length-1))];
const horizontal=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
function profile(poses,cloud){
  const ys=poses.map(p=>p.y),surface=cloud.map(p=>p.y);
  const low=quant(ys,.12),high=quant(ys,.88),rise=high-low;
  const spread=quant(surface,.97)-quant(surface,.03);
  if(!(rise>0&&spread>0&&rise>.39*spread&&rise<1.06*spread))return null;
  const band=poses.map(p=>{
    const y=(p.y-low)/rise;
    return Math.abs(y)<.105?0:Math.abs(1-y)<.105?1:-1;
  });
  const flights=[];
  let last;
  for(let i=0;i<poses.length;){
    if(!poses[i].link)last=null;
    if(band[i]<0){i++;continue}
    let j=i;
    while(poses[j+1]?.link&&band[j+1]===band[i])j++;
    if(j-i>=3){
      const landing={start:i,end:j,floor:band[i]};
      if(last&&last.floor!==landing.floor&&i-last.end>=5)flights.push([last,landing]);
      last=landing;
    }
    i=j+1;
  }
  return {low,high,rise,flights};
}

// Remove small systematic pitch only where both level approaches agree.
// Use a rigid rotation so that relative distances and export scale are preserved.
function tilt(poses,flight,rise){
  const [a,b]=flight,p=poses[a.end],q=poses[b.start],len=horizontal(p,q);
  if(len<.6*rise)return 0;
  const x=(q.x-p.x)/len,z=(q.z-p.z)/len;
  function slope({start,end}){
    const samples=[];
    for(let i=start;i<=end;i++)for(let j=i+2;j<=end;j++){
      const u=poses[i],v=poses[j],dx=(v.x-u.x)*x+(v.z-u.z)*z;
      if(Math.abs(dx)>.24*rise)samples.push((v.y-u.y)/dx);
    }
    return quant(samples,.5);
  }
  const l=slope(a),r=slope(b),m=(l+r)/2;
  if(!(Math.abs(l-r)<.08&&Math.abs(m)<.8&&Math.abs(m)>.012))return 0;
  const c=1/Math.hypot(1,m),s=m*c;
  return p=>{
    const u=p.x*x+p.z*z,delta=(c-1)*u+s*p.y;
    return {...p,x:p.x+delta*x,z:p.z+delta*z,y:c*p.y-s*u};
  };
}

// Look for a rising strip of reconstructed surfaces below the camera.
// Require observations across the flight, not a single cluster on a wall.
function support(path,cloud,rise){
  const bins=Array.from({length:8},()=>[]);
  for(const p of cloud){
    let best=.31*rise,offset,index;
    for(let j=1;j<path.length;j++){
      const a=path[j-1],b=path[j],dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1));
      const d=Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
      const h=(a.y+t*(b.y-a.y)-p.y)/rise;
      if(d<best&&h>.29&&h<.78){
        best=d;offset=h;index=Math.min(7,Math.floor((j-1+t)*8/(path.length-1)));
      }
    }
    if(index!=null)bins[index].push({p,offset});
  }
  const median=quant(bins.flat().map(v=>v.offset),.5);
  const hits=bins.map(bin=>bin.filter(v=>Math.abs(v.offset-median)<.105));
  if(hits.filter(b=>b.length>=3).length<5||hits.flat().length<32)return null;
  const surfaces=hits.filter(b=>b.length>=3).map(b=>quant(b.map(v=>v.p.y),.5));
  if(surfaces.at(-1)-surfaces[0]<.39*rise)return null;
  return {drop:median*rise,points:hits.flat().map(v=>v.p)};
}

// Estimate a plane through the middle of the observed surface. A smooth
// incline without repeated edges is insufficient evidence for stair treads.
// Test both height and horizontal progress: the camera may see mostly
// horizontal treads when going down, mostly vertical risers when going up.
function smoothIncline({points,drop},path,rise){
  const base=path[0].y-drop;
  const band=points.filter(p=>p.y>base+.1*rise&&p.y<base+.9*rise);
  if(band.length<36)return false;
  const stride=Math.ceil(band.length/1000);
  const sample=band.filter((_,i)=>i%stride===0);
  const mean=f=>sample.reduce((n,p)=>n+f(p),0)/sample.length;
  const x=mean(p=>p.x),y=mean(p=>p.y),z=mean(p=>p.z);
  const xx=mean(p=>(p.x-x)**2),zz=mean(p=>(p.z-z)**2),xz=mean(p=>(p.x-x)*(p.z-z));
  const xy=mean(p=>(p.x-x)*(p.y-y)),zy=mean(p=>(p.z-z)*(p.y-y));
  const det=xx*zz-xz*xz;
  if(det<=1e-6*xx*zz)return false;
  const a=(xy*zz-zy*xz)/det,b=(zy*xx-xy*xz)/det;
  const height=p=>((p.x-x)*a+(p.z-z)*b)/rise;
  const deviation=quant(sample.map(p=>Math.abs((p.y-y)/rise-height(p))),.65);
  if(deviation>.016)return false;
  if(deviation<.001)return true;
  const limit=Math.max(.21,2.1/Math.sqrt(sample.length));
  for(const coord of [height,p=>(p.y-y)/rise]){
    const values=sample.map(coord);
    for(let count=7;count<=28;count+=.25){
      let c=0,s=0;
      for(const v of values){
        const phase=2*Math.PI*count*v;
        c+=Math.cos(phase);s+=Math.sin(phase);
      }
      if(Math.hypot(c,s)>limit*values.length)return false;
    }
  }
  return true;
}

// Compare approach and exit in the horizontal plane, with the path always
// ordered low to high. A mid-flight flat run locates a possible landing.
function turning(path,rise){
  const at=t=>path.find(p=>p.y>=path[0].y+t*rise)||path.at(-1);
  const a=at(.06),b=at(.36),c=at(.64),d=at(.94);
  const ab=horizontal(a,b),cd=horizontal(c,d);
  if(Math.min(ab,cd)<rise*.18)return {};
  const cos=((b.x-a.x)*(d.x-c.x)+(b.z-a.z)*(d.z-c.z))/(ab*cd);
  if(cos>.48)return {};
  let landing,best=.22*rise;
  for(let i=1;i<path.length-3;i++){
    const p=path[i],h=(p.y-path[0].y)/rise;
    if(h<.28||h>.72)continue;
    let len=0;
    for(let j=i+1;j<path.length-1&&Math.abs(path[j].y-p.y)<.052*rise;j++){
      len+=horizontal(path[j-1],path[j]);
      if(j-i>=3&&len>best){best=len;landing=path[Math.floor((i+j)/2)]}
    }
  }
  return {turn:cos<-.72?'折り返し':'曲がり',landing};
}

export function detectLevels(input,data){
  if(input.length<13||data.length<80)return null;
  let poses=input,cloud=data,fit=profile(poses,cloud);
  // Looking down a flight can almost cancel the measured descent. Estimate
  // pitch from the two end approaches, but never across a recording break.
  const last=poses.length-1,n=Math.max(3,Math.floor(last*.18));
  if(!fit?.flights.length&&poses.slice(1).some(p=>!p.link))return fit?{uncertain:true,reason:'gap'}:null;
  const anchors=fit?.flights[0]??[{start:0,end:n},{start:last-n,end:last}];
  const rotate=tilt(poses,anchors,fit?.rise??horizontal(poses[0],poses[last])*.2);
  if(rotate){
    poses=input.map(rotate);cloud=data.map(rotate);
    fit=profile(poses,cloud);
    if(!fit?.flights.length)return null;
  }
  if(!fit?.flights.length)return null;
  const {low,high,rise,flights}=fit,stairs=[];
  let reason='';
  for(const [a,b] of flights){
    let start=a.end,end=b.start;
    while(start>a.start&&Math.abs(poses[start].y-(a.floor?high:low))>.045*rise)start--;
    while(end<b.end&&Math.abs(poses[end].y-(b.floor?high:low))>.045*rise)end++;
    const path=poses.slice(start,end+1);
    if(a.floor===1)path.reverse();
    let length=0,backtrack=0,jump=0;
    for(let j=1;j<path.length;j++){
      const dy=path[j].y-path[j-1].y;
      backtrack+=Math.max(0,-dy);jump=Math.max(jump,dy);
      length+=horizontal(path[j-1],path[j]);
    }
    if(length<.79*rise||length>3.65*rise||backtrack>.19*rise||jump>.32*rise)continue;
    reason='support';
    const evidence=support(path,cloud,rise);
    if(!evidence)continue;
    const bend=turning(path,rise);
    if(smoothIncline(evidence,path,rise)){reason='slope';continue}
    stairs.push({path,start,end,ascending:a.floor===0,...bend,...evidence});
  }
  if(!stairs.length)return {uncertain:true,reason:reason||'tracking'};
  const divide=(low+high)/2;
  const layers=[[],[]],indices=[[],[]];
  const onStairs=new Set(stairs.flatMap(s=>s.points));
  for(const p of cloud){
    if(!onStairs.has(p))layers[+(p.y>divide)].push(p);
  }
  poses.forEach((p,i)=>{
    if(!stairs.some(s=>i>s.start&&i<s.end)&&Math.min(Math.abs(p.y-low),Math.abs(p.y-high))<.25*rise)
      indices[+(p.y>divide)].push(i);
  });
  if(layers.some(c=>c.length<32)||indices.some(ids=>ids.length<4))return null;
  return {poses,cloud,layers,indices,stairs,rise,low,high};
}
