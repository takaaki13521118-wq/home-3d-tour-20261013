const key=(u,v)=>u+','+v;
const percentile=(sorted,f)=>sorted[Math.floor((sorted.length-1)*f)];
const order=(a,b)=>a-b;
const sides=[[0,-1],[1,0],[0,1],[-1,0]];

// Infer horizontal bounds only when enough samples span a two-dimensional patch.
export function analyzeFloor({poses,cloud,cell,free,walls,uncertain}){
  if(uncertain||!cloud.length||!free.length||!(cell>0))return null;
  const eye=percentile(poses.map(p=>p.y).sort(order),.5);
  const ys=cloud.map(p=>p.y).sort(order);
  function plane(side){
    const end=percentile(ys,side<0?.02:.98);
    const patch=cloud.filter(p=>Math.abs(p.y-end)<cell*.85);
    const mean=f=>patch.reduce((s,p)=>s+f(p),0)/patch.length;
    const x=mean(p=>p.x),z=mean(p=>p.z);
    const spread=mean(p=>(p.x-x)**2)*mean(p=>(p.z-z)**2)-mean(p=>(p.x-x)*(p.z-z))**2;
    const height=patch.length?percentile(patch.map(p=>p.y).sort(order),.5):end;
    return {height,ok:patch.length>=Math.max(16,cloud.length*.03)&&spread>16*cell**4&&(height-eye)*side>cell*3};
  }
  const bottom=plane(-1),top=plane(1),low=bottom.height,high=top.height;
  const footprint=new Map(free.map(b=>[key(b.u,b.v),b])),blocked=new Set(walls.map(b=>key(b.u,b.v)));
  // A single sightline or a blind spot just beyond the observed edge warrants another pass.
  const weak=new Map(),frontier=new Map();
  for(const b of free){
    if((b.views||0)<2)weak.set(key(b.u,b.v),b);
    for(const [a,c] of sides){
      const u=b.u+a,v=b.v+c,k=key(u,v);
      if(footprint.has(k)||blocked.has(k))continue;
      const n=(frontier.get(k)||0)+1;
      frontier.set(k,n);
      if(n>=2||b.path)weak.set(k,{x:u*cell,z:v*cell,u,v});
    }
  }
  // Multi-source flood fill along observed floor cells. Do not count unseen cells or walls.
  const owners=new Map(),queue=[],areas=new Map();
  const visit=(u,v,id)=>{
    const k=key(u,v);
    if(!footprint.has(k)||owners.has(k))return;
    owners.set(k,id);queue.push([u,v,id]);
    areas.set(id,(areas.get(id)||0)+cell*cell);
  };
  for(const p of poses)visit(Math.round(p.x/cell),Math.round(p.z/cell),p.room);
  for(const [u,v,id] of queue)for(const [a,b] of sides)visit(u+a,v+b,id);
  return {low,high,weak:[...weak.values()],areas,depth:bottom.ok?eye-low:null,ceiling:top.ok&&bottom.ok?high-low:null};
}

export function estimate(surface,height,id){
  if(!surface?.depth||!(height>=.5&&height<=2.4))return null;
  const scale=height/surface.depth;
  const area=id==null?[...surface.areas.values()].reduce((a,b)=>a+b,0):surface.areas.get(id);
  const ceiling=surface.ceiling*scale;
  return {area:area?area*scale**2:null,ceiling:ceiling>height+.15&&ceiling<6?ceiling:null};
}

// Extract the shared boundary, then relax only its corners. Keep all openings and holes.
export function panels(cells,cell,low,high,walls=false){
  const points=new Map(),edges=new Map(),polys=[];
  function corner(x,z){
    const k=key(x,z);
    if(!points.has(k))points.set(k,{k,x:x*cell,z:z*cell,next:[]});
    return points.get(k);
  }
  for(const {u,v} of cells){
    const ring=[corner(u-.5,v-.5),corner(u+.5,v-.5),corner(u+.5,v+.5),corner(u-.5,v+.5)];
    polys.push(ring);
    for(let i=0;i<4;i++){
      const a=ring[i],b=ring[(i+1)%4];
      if(!edges.delete(b.k+':'+a.k))edges.set(a.k+':'+b.k,[a,b]);
    }
  }
  for(const [a,b] of edges.values()){a.next.push(b);b.next.push(a)}
  for(let pass=0;pass<2;pass++){
    for(const p of points.values())if(p.next.length===2){
      const [a,b]=p.next;
      p.dx=(a.x+b.x-2*p.x)*.145;p.dz=(a.z+b.z-2*p.z)*.145;
    }
    for(const p of points.values())if(p.next.length===2){p.x+=p.dx;p.z+=p.dz}
  }
  const base=[],lid=[],vertical=[];
  for(const [a,b,c,d] of polys){
    for(const p of [a,d,c,a,c,b])base.push(p.x,low,p.z);
    for(const p of [a,b,c,a,c,d])lid.push(p.x,high,p.z);
  }
  if(walls)for(const [a,b] of edges.values()){
    vertical.push(a.x,low,a.z,a.x,high,a.z,b.x,high,b.z,a.x,low,a.z,b.x,high,b.z,b.x,low,b.z);
  }
  return {base,lid,vertical};
}
