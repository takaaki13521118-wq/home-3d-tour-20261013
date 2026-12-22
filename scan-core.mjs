// Parallel stereo only. The source frames must have the same scale and orientation.
// Kept self-contained so the standalone HTML can run the same code in a worker.
export function reconstruct({frames,w,h},report=()=>{}){
  const n=w*h;
  if(!Number.isInteger(w)||!Number.isInteger(h)||Math.min(w,h)<80||Math.max(w,h)>640||
     !Array.isArray(frames)||frames.length<2||frames.length>9||frames.some(f=>f.length!==4*n))
    throw Error('同じ向きと大きさの写真を2枚選んでください。');
  const range=Math.floor(w*.24), vertical=Math.floor(h*.055);
  const gray=rgba=>{
    const g=new Uint8Array(n);
    for(let i=0;i<n;i++)g[i]=(rgba[4*i]*77+rgba[4*i+1]*150+rgba[4*i+2]*29)>>8;
    return g;
  };
  const left=gray(frames[0]);
  const samples=[];
  // Use high-contrast patches distributed over the frame for alignment.
  for(let y=vertical+6;y<h-vertical-6;y+=Math.ceil(h/10))
    for(let x=range+6;x<w-6;x+=Math.ceil(w/15)){
      let best=0,p;
      for(let j=-3;j<=3;j++)for(let k=-3;k<=3;k++){
        const i=(y+j)*w+x+k;
        const score=Math.abs(left[i+2]-left[i-2])+Math.abs(left[i+w*2]-left[i-w*2]);
        if(score>best){best=score;p=i;}
      }
      if(best>=28)samples.push(p);
    }
  const fail='奥行きを判定できません。模様のある壁と手前の家具を一緒に写し、カメラを正面に向けたまま左から右へ動かしてください。';
  if(samples.length<10)throw Error(fail);
  function alignment(right){
    const matches=[];
    for(const p of samples){
      let best=Infinity,dx=0,dy=0;
      for(let v=-vertical;v<=vertical;v++){
        for(let d=0;d<=range;d++){
          let cost=0,q=p+v*w-d;
          for(let j=-2;j<=2&&cost<best;j++){
            const a=p+j*w,b=q+j*w;
            cost+=Math.abs(left[a-2]-right[b-2])+Math.abs(left[a-1]-right[b-1])+
              Math.abs(left[a]-right[b])+Math.abs(left[a+1]-right[b+1])+Math.abs(left[a+2]-right[b+2]);
          }
          if(cost<best){best=cost;dx=d;dy=v;}
        }
      }
      if(best<310)matches.push({dx,dy,p});
    }
    // Estimate a small vertical shift and roll. Outliers must not steer the fit.
    let inliers=[],slope=0,offset=0;
    for(const m of matches)for(let a=-.04;a<=.041;a+=.005){
      const b=m.dy-a*(m.p%w);
      const fit=matches.filter(k=>Math.abs(k.dy-a*(k.p%w)-b)<1.35);
      if(fit.length>inliers.length){inliers=fit;slope=a;offset=b;}
    }
    if(inliers.length<Math.max(9,samples.length*.16))return null;
    const mean=key=>inliers.reduce((s,m)=>s+key(m),0)/inliers.length;
    const mx=mean(m=>m.p%w),my=mean(m=>m.dy);
    slope=mean(m=>(m.p%w-mx)*(m.dy-my))/(mean(m=>(m.p%w-mx)**2)||1);
    offset=my-slope*mx;
    const ds=inliers.map(m=>m.dx).sort((a,b)=>a-b);
    const median=ds[ds.length>>1];
    if(median<3||median>range*.94)return null;
    const score=ds.length*Math.min(1,median/(w*.048))*Math.min(1,(range-median)/(w*.10));
    return {score,offset,slope,median};
  }
  let pair;
  for(let i=1;i<frames.length;i++){
    report('撮影位置を比較中 '+i+' / '+(frames.length-1));
    const right=gray(frames[i]),fit=alignment(right);
    if(fit&&(!pair||fit.score>pair.score))pair={...fit,right,index:i};
  }
  if(!pair)throw Error(fail);
  const {right,offset,slope,median,index}=pair;
  const border=Math.ceil(Math.max(Math.abs(offset),Math.abs(offset+slope*w)))+5;
  const aligned=new Uint8Array(n);
  for(let x=0;x<w;x++){
    const dy=offset+slope*(x+median),lo=Math.floor(dy),t=dy-lo;
    for(let i=x+border*w;i<n-border*w;i+=w){
      const j=i+lo*w;
      aligned[i]=right[j]*(1-t)+right[j+w]*t;
    }
  }
  // Census descriptors are less sensitive to changes in exposure than raw RGB.
  function census(g){
    const code=new Uint32Array(n);
    for(let i=2*w+2;i<n-2*w-2;i++){
      let bits=0;
      for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)
        bits=(bits<<1)|(g[i+y*w+x]<g[i]);
      code[i]=bits;
    }
    return code;
  }
  const a=census(left),b=census(aligned);
  const scores=()=>new Uint16Array(n).fill(65535);
  const best=scores(),second=scores(),reverse=scores(),prev=scores(),low=scores(),high=scores();
  const disp=new Uint16Array(n),back=new Uint16Array(n),rows=new Uint16Array(n),cost=new Uint8Array(n);
  // Aggregate a 7x7 neighbourhood with rolling sums in both directions.
  for(let d=0;d<=range;d++){
    if(d%12===0)report('奥行きを解析中 '+Math.round(100*d/range)+'%');
    for(let y=border;y<h-border;y++){
      let sum=0;
      for(let i=y*w+d+2;i<(y+1)*w-2;i++){
        let v=a[i]^b[i-d];
        v-=(v>>>1)&0x55555555;
        v=(v&0x33333333)+((v>>>2)&0x33333333);
        const bits=(((v+(v>>>4))&0x0f0f0f0f)*0x01010101)>>>24;
        sum+=cost[i]=bits+Math.min(10,Math.abs(left[i]-aligned[i-d])>>2);
        if(i>=y*w+d+9)sum-=cost[i-7];
        rows[i-3]=sum;
      }
    }
    for(let x=d+5;x<w-5;x++){
      let sum=0;
      for(let y=border;y<h-border;y++){
        sum+=rows[y*w+x];
        if(y<border+6)continue;
        if(y>border+6)sum-=rows[(y-7)*w+x];
        const i=(y-3)*w+x;
        if(sum<reverse[i-d]){reverse[i-d]=sum;back[i-d]=d;}
        if(sum<best[i]){
          if(d>disp[i]+1)second[i]=best[i];
          best[i]=sum;disp[i]=d;low[i]=prev[i];high[i]=65535;
        }else if(d===disp[i]+1)high[i]=sum;
        else if(sum<second[i])second[i]=sum;
        prev[i]=sum;
      }
    }
  }
  const xyz=[],rgb=[],hist=new Uint32Array(range+1);
  // Normalise to a median distance near one. Focal length and scale are approximate.
  const focal=.85*Math.max(w,h);
  for(let i=0;i<n;i++){
    const d=disp[i];
    if(d<Math.max(2,median*.28)||d>=range||d>median*5||best[i]>460||
       second[i]<best[i]*1.14+24||Math.abs(back[i-d]-d)>1||low[i]===65535)continue;
    if(Math.abs(d-disp[i-w])>1||Math.abs(d-disp[i+w])>1||
       Math.abs(d-disp[i-1])>1||Math.abs(d-disp[i+1])>1)continue;
    const sub=.5*(low[i]-high[i])/Math.max(1,low[i]+high[i]-2*best[i]);
    const z=median/(d+sub);
    xyz.push((i%w-w/2)*z/focal,(h/2-Math.floor(i/w))*z/focal,1-z);
    rgb.push(frames[0][4*i],frames[0][4*i+1],frames[0][4*i+2]);
    hist[d]++;
  }
  const count=xyz.length/3;
  if(count<n*.025||Math.max(...hist)>count*.965)throw Error(fail);
  return {xyz:new Float32Array(xyz),rgb:new Uint8Array(rgb),index,coverage:Math.round(100*count/n)};
}

const columns='property float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue';
export function encodeCloud({xyz,rgb}){
  const head=new TextEncoder().encode('ply\nformat binary_little_endian 1.0\ncomment House scan - relative scale\nelement vertex '+xyz.length/3+'\n'+columns+'\nend_header\n');
  const out=new Uint8Array(head.length+xyz.length*5),dv=new DataView(out.buffer);
  out.set(head);
  for(let i=0;i<xyz.length;i+=3){
    for(let j=0;j<3;j++)dv.setFloat32(head.length+i*5+j*4,xyz[i+j],true);
    out.set(rgb.subarray(i,i+3),head.length+i*5+12);
  }
  return out;
}
export function decodeCloud(buffer){
  const head=new TextDecoder().decode(buffer.slice(0,512));
  const match=/^ply\nformat binary_little_endian 1\.0\ncomment House scan - relative scale\nelement vertex (\d+)\n/.exec(head);
  const end=match?.[0]+columns+'\nend_header\n',count=Number(match?.[1]);
  if(!match||!head.startsWith(end)||!(count>0&&count<=640*640)||buffer.byteLength!==end.length+count*15)
    throw Error('この画面で保存した点群ファイル（PLY）を選んでください。');
  const xyz=new Float32Array(count*3),rgb=new Uint8Array(count*3),dv=new DataView(buffer);
  for(let i=0;i<count*3;i+=3)for(let j=0;j<3;j++){
    const v=dv.getFloat32(end.length+i*5+j*4,true);
    if(!Number.isFinite(v)||Math.abs(v)>10)throw Error('点群の座標を読み込めません。');
    xyz[i+j]=v;rgb[i+j]=dv.getUint8(end.length+i*5+12+j);
  }
  return {xyz,rgb};
}
