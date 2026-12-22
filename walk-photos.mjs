// Unordered photographs have no measured travel between exposures.
export const photoLimit=30;
export function photoBatch(base,incoming,aspect){
  if(base&&!base.photos)throw Error('写真と動画は別々に解析してください。');
  const old=base?.files||[];
  if(old.length+incoming.length<3||old.length+incoming.length>photoLimit)
    throw Error('同じ部屋の写真を合計3〜30枚選んでください。');
  if(!(aspect>0)||base&&Math.abs(base.aspect/aspect-1)>.01)throw Error('同じ縦横比の写真を選んでください。');
  return {photos:true,aspect,files:old.concat(incoming),seconds:0,breaks:[]};
}
export function checkSelection(cams,previous=[]){
  const ids=new Set(cams.map(c=>c.imgIdx));
  if(ids.size<3)throw Error('位置を合わせられた写真が3枚未満です。隣同士が半分以上重なるよう、少し横に移動して撮ってください。');
  if(previous.length&&(previous.some(i=>!ids.has(i))||cams.every(c=>previous.includes(c.imgIdx))))
    throw Error('元の写真と追加写真を一緒に配置できません。間の景色を撮り足してください。');
}

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>a.map(v=>v/(Math.hypot(...a)||1));
const center=({R,t})=>[0,1,2].map(i=>-R[i]*t[0]-R[3+i]*t[1]-R[6+i]*t[2]);
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];

// Project a common viewing sphere into calibrated pinhole cameras. Different depths
// cannot all align. Prefer central views and let image borders lose to stronger shots.
// Unknown directions remain dark. Never synthesize rooms or fill holes by mirroring.
export function panorama({cams,points,k1=0,k2=0},frames,width=2048){
  const height=width/2,pixels=new Uint8ClampedArray(width*height*4),score=new Float32Array(width*height);
  const centers=cams.map(center);
  const middle=[0,1,2].map(j=>median(centers.map(p=>p[j])));
  const offset=centers.map(p=>Math.hypot(...sub(p,middle)));
  const anchor=offset.indexOf(Math.min(...offset)),eye=centers[anchor];
  const typical=median(points.map(p=>Math.hypot(...sub(p.X,eye))).filter(n=>n>0&&Number.isFinite(n)));
  // Keep the virtual sphere outside every camera, even along long baselines.
  const depth=Math.max(typical,...centers.map(p=>Math.hypot(...sub(p,eye))*1.25));
  if(!(depth>0))throw Error('奥行きを推定できません。');
  const down=unit(cams.reduce((v,c)=>add(v,c.R.slice(3,6)),[0,0,0]));
  const right=unit(cross(down,cams[anchor].R.slice(6)));
  const front=cross(right,down);
  if(Math.hypot(...front)<.98)throw Error('写真の水平を確認してください。');
  const sin=new Float32Array(width),cos=new Float32Array(width);
  for(let i=0;i<width;i++){
    const a=((i+.5)/width-.5)*Math.PI*2;
    sin[i]=Math.sin(a);cos[i]=Math.cos(a);
  }
  const directions=[];
  for(let k=0;k<cams.length;k++){
    const {R,imgIdx,cx,cy,f,fy=f}=cams[k],{tw,th,rgb,fw,fh}=frames[imgIdx];
    const delta=sub(eye,centers[k]).map(v=>v/depth);
    const rows=[0,3,6].map(i=>R.slice(i,i+3));
    const [a,b,c]=rows.map(r=>[dot(r,right),dot(r,down),dot(r,front),dot(r,delta)]);
    const weight=1/(1+dot(delta,delta)*2);
    // Where the principal ray actually hits the virtual sphere, including translation.
    const along=c[3]+Math.sqrt(Math.max(0,c[3]**2+1-dot(delta,delta)));
    const ray=sub(Array.from(rows[2],v=>v*along),delta);
    directions.push({index:imgIdx,yaw:Math.atan2(dot(ray,right),dot(ray,front)),pitch:Math.asin(Math.max(-1,Math.min(1,dot(ray,down))))});
    for(let y=0;y<height;y++){
      const lat=((y+.5)/height-.5)*Math.PI,dy=Math.sin(lat),scale=Math.cos(lat);
      const x0=a[1]*dy+a[3],y0=b[1]*dy+b[3],z0=c[1]*dy+c[3];
      for(let x=0;x<width;x++){
        const dx=sin[x]*scale,dz=cos[x]*scale,Z=c[0]*dx+c[2]*dz+z0;
        if(Z<=0)continue;
        const u=(a[0]*dx+a[2]*dz+x0)/Z,v=(b[0]*dx+b[2]*dz+y0)/Z;
        const r=u*u+v*v;
        if(r>4)continue;
        const dist=1+r*(k1+r*k2);
        if(dist<.5)continue;
        const U=(cx+f*u*dist)/fw,V=(cy+fy*v*dist)/fh;
        if(U<=0||U>=1||V<=0||V>=1)continue;
        const index=y*width+x;
        const w=weight*Math.min(1,8*Math.min(U,1-U,V,1-V))/(1+r);
        if(w<=score[index])continue;
        score[index]=w;
        const src=3*(Math.floor(V*th)*tw+Math.floor(U*tw)),dst=index*4;
        for(let j=0;j<3;j++)pixels[dst+j]=255*rgb[src+j];
        pixels[dst+3]=255;
      }
    }
  }
  // Capture provenance before drawing the empty grid. Pixel colour cannot identify an unseen direction.
  const observed=Uint8Array.from(score,w=>Number(w>0));
  for(let i=0;i<pixels.length;i+=4)if(!observed[i/4]){
    const x=i/4%width,y=Math.floor(i/4/width);
    const line=x%(width/24|0)===0||y%(width/24|0)===0;
    pixels[i]=line?44:20;pixels[i+1]=line?68:40;pixels[i+2]=line?69:43;pixels[i+3]=255;
  }
  return {width,height,pixels,directions,anchor,observed};
}
