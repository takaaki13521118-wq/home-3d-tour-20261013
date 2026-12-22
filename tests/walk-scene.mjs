// Deterministic perspective tour. The solver receives only pixels, no trajectory or geometry.
export function houseFrames({count=39,rooms=3,open=false,seed=781,w=384,h=248}={}){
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
 const len=rooms*3.6,doors=Array.from({length:rooms-1},(_,i)=>(i+1)*3.6),f=w*.78;
 const frames=[],truth=[];
 for(let i=0;i<count;i++){
   const u=i/(count-1),z=.65+(len-1.5)*u, x=.32*Math.sin(2.1*z),a=.31*Math.sin(1.52*z);
   const sn=Math.sin(a),cs=Math.cos(a),gray=new Float32Array(w*h);
   truth.push([x,z]);
   for(let col=0;col<w;col++){
     const p=(col-w/2)/f,dx=sn+p*cs,dz=cs-p*sn;
     const side=((dx<0?-2:2)-x)/dx,far=(len-z)/dz;
     for(let row=0;row<h;row++){
       const dy=(row-h/2)/f,flat=(dy<0?-1.2:1.4)/dy;
       let depth=Math.min(side,far,flat),material=depth===flat?(dy<0?0:1):depth===side?(dx<0?2:3):4;
       if(!open)for(let k=0;k<doors.length;k++){
         const v=(doors[k]-z)/dz;
         if(v>0&&v<depth&&(Math.abs(x+v*dx)>.55||dy*v<-.8)){depth=v;material=5+k}
       }
       const U=depth===side?z+depth*dz:x+depth*dx,V=depth===flat?z+depth*dz:dy*depth;
       const X=Math.floor((U+3)*95),Y=Math.floor((V+2)*95);
       gray[row*w+col]=textures[material][(X&511)+tile*(Y&511)]/255;
     }
   }
   frames.push({gray,fw:w,fh:h,tw:w,th:h});
 }
 return {frames,truth,doors};
}
