export function makePatterns(seed){
 const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 const tile=512,textures=[];
 for(let j=0;j<10;j++){
   const tex=new Uint8Array(tile*tile).fill(172+rand()*50);
   for(let i=0;i<800;i++){
     const x=rand()*tile|0,y=rand()*tile|0,r=2+rand()*16|0,s=2+rand()*16|0,v=rand()*210+20;
     for(let k=y;k<Math.min(tile,y+s);k++)tex.fill(v,k*tile+x,k*tile+Math.min(x+r,tile));
   }
   textures.push(tex);
 }
 return textures;
}

// Perspective rays hit landings, individual horizontal treads, vertical risers
// and side walls. Metres are retained only by the fixture for scoring.
export function* renderStairs({count=57,seed=342,w=384,h=248,pitch=.09,lift=false,down=false,rooms=false}={}){
 const textures=makePatterns(seed),f=.78*w;
 const n=15,run=.27,rise=lift?0:.18,base=rooms?6.5:3.5,top=base+n*run,len=top+base;
 for(let i=0;i<count;i++){
   const z=.65+(len-1.45)*(down?count-1-i:i)/(count-1),x=.27*Math.sin(z*1.82),a=(down?Math.PI:0)+.28*Math.sin(z*1.44);
   const level=Math.max(0,Math.min(1,(z-base)/(n*run)));
   const y=1.4+level*(lift?.85:n*rise)+.022*Math.sin(i*1.62);
   const angle=pitch+.06*Math.cos(z*1.51),cp=Math.cos(angle),sp=Math.sin(angle);
   const sn=Math.sin(a),cs=Math.cos(a),gray=new Float32Array(w*h);

   for(let row=0;row<h;row++)for(let col=0;col<w;col++){
     const p=(col-w/2)/f,q=(row-h/2)/f;
     const dx=cs*p+sn*(cp-sp*q),dz=cs*(cp-sp*q)-sn*p,dy=-sp-cp*q;
     const side=((dx<0?-1.48:1.48)-x)/dx,far=((down?0:len)-z)/dz;
     let t=Math.min(side,far),material=t===side?(dx<0?2:3):4;
     if(dy>0){
       const v=(2.85+n*rise-y)/dy;
       if(v<t){t=v;material=0}
     }
     for(let k=0;k<=n;k++){
       const start=k===0?0:base+(k-1)*run,end=k===n?len:base+k*run;
       if(!down&&start>z+dz*t)break;
       const v=(k*rise-y)/dy;
       if(v>0&&v<t&&z+dz*v>=start&&z+dz*v<end){t=v;material=1}
       if(k>0){
         const s=(start-z)/dz;
         if(s>0&&s<t&&y+s*dy>=(k-1)*rise&&y+s*dy<k*rise){t=s;material=5}
       }
     }
     if(rooms)for(const gate of [3.2,len-3.2]){
       const v=(gate-z)/dz;
       if(v>0&&v<t&&(Math.abs(x+v*dx)>.56||y+v*dy>(gate<base?0:n*rise)+2.18)){t=v;material=gate<base?6:7}
     }
     const U=t===side?z+dz*t:x+dx*t,V=material<=1?z+dz*t:y+dy*t;
     const X=Math.floor((U+3)*95),Y=Math.floor((V+2)*95);
     gray[row*w+col]=textures[material][(X&511)+512*(Y&511)]/255;
   }
   yield {frame:{gray,fw:w,fh:h,tw:w,th:h},position:[x,z,y]};
 }
}
