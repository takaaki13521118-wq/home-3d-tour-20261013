import {makePatterns} from './walk-example.mjs?v=turn1';

// Render continuous oblique surfaces or a switchback from the same textured stairwell.
export function* renderTurn({ramp=false,seed=673,w=384,h=248,count=ramp?57:89,pitch=.13}={}){
 const patterns=makePatterns(seed),f=.78*w;
 const base=3.5,run=.27,rise=.18,n=8,top=base+n*run,R=.86;
 const width=ramp?1.48:1.72,length=ramp?base*2+2*n*run:top+1.95;
 const total=ramp?length-1.4:2*(top-.7)+Math.PI*R;
 for(let i=0;i<count;i++){
   const s=total*i/(count-1),u=s-(top-.7),yaw=ramp?0:Math.max(0,Math.min(Math.PI,u/R));
   const x=(ramp?0:-R*Math.cos(yaw))+.13*Math.sin(s*2);
   const z=ramp?s+.7:u<0?s+.7:u>Math.PI*R?top-(u-Math.PI*R):top+R*Math.sin(yaw);
   const y=1.4+.02*Math.sin(i*1.6)+Math.min(2*n,Math.max(0,(s+.7-base-(ramp?0:yaw*R))/run))*rise;
   const a=yaw+.17*Math.sin(s*1.38),p=pitch+.035*Math.cos(s*1.6);
   const cs=Math.cos(a),sn=Math.sin(a),cp=Math.cos(p),sp=Math.sin(p),gray=new Float32Array(w*h);

   for(let row=0;row<h;row++)for(let col=0;col<w;col++){
     const b=(col-w/2)/f,c=(row-h/2)/f;
     const dx=cs*b+sn*(cp-sp*c),dz=cs*(cp-sp*c)-sn*b,dy=-sp-cp*c;
     const side=((dx<0?-width:width)-x)/dx,end=((dz<0?0:length)-z)/dz;
     let t=Math.min(side,end),m=t===side?(dx<0?2:3):(dz<0?4:5),axis=t===side;
     if(dy>0&&(5.7-y)/dy<t){t=(5.7-y)/dy;m=0}
     if(ramp){
       const slope=rise/run,v=(slope*(z-base)-y)/(dy-dz*slope);
       if(v>0&&v<t&&z+v*dz>base&&z+v*dz<base+2*n*run){t=v;m=1}
       const l=-y/dy,h=(2*n*rise-y)/dy;
       if(l>0&&l<t&&z+l*dz<=base){t=l;m=1}
       if(h>0&&h<t&&z+h*dz>=base+2*n*run){t=h;m=1}
     }else{
       const mid=-x/dx;
       if(mid>0&&mid<t&&z+mid*dz<top){t=mid;m=x<0?6:7;axis=true}
       const v=(n*rise-y)/dy;
       if(v>0&&v<t&&z+v*dz>=top){t=v;m=1}
       for(let k=0;k<=n;k++){
         const start=k===0?0:base+(k-1)*run,stop=base+k*run;
         const hit=(start-z)/dz,lower=x+hit*dx<0;
         const bottom=(lower?k-1:2*n-k)*rise;
         if(k&&hit>0&&hit<t&&y+hit*dy>bottom&&y+hit*dy<bottom+rise){t=hit;m=8;axis=false}
         for(let j=0;j<2;j++){
           const v=((j?2*n-k:k)*rise-y)/dy;
           if(v>0&&v<t&&(x+v*dx>=0)===!!j&&z+v*dz>=start&&z+v*dz<stop){t=v;m=1}
         }
       }
     }
     const U=axis&&m>1?z+dz*t:x+dx*t,V=m<=1?z+dz*t:y+dy*t;
     gray[row*w+col]=patterns[m][(Math.floor((U+3)*95)&511)+512*(Math.floor((V+2)*95)&511)]/255;
   }
   yield {frame:{gray,fw:w,fh:h,tw:w,th:h},position:[x,z,y]};
 }

}
