import {detectWalls} from './plan-core.mjs';
export function trace(image){
 const {width:w,height:h,data}=image;
 const k=Math.max(1,Math.min(w,h)/310), tol=3*k;
 const ink=(x,y)=>data[4*(Math.round(y)*w+Math.round(x))]??255;
 let segments=detectWalls(image,{minStroke:1,minLength:Math.min(200,Math.round(10*k)),threshold:100}).map(l=>{
 const v=l.x1===l.x2;
 return {v,c:v?l.x1:l.y1,a:v?l.y1:l.x1,b:v?l.y2:l.x2}
 }).filter(l=>l.b-l.a>=10*k && l.c>tol && l.c<(l.v?w:h)-tol);
 const crosses=(s,t)=>s.v!==t.v&&t.c>=s.a-tol&&t.c<=s.b+tol&&s.c>=t.a-tol&&s.c<=t.b+tol;
 const tracks=[];
 for(const l of segments.sort((a,b)=>b.b-b.a-(a.b-a.a))){
 let t=tracks.find(t=>t.v===l.v&&Math.abs(t.c-l.c)<=tol);
 if(!t)tracks.push(t={v:l.v,c:l.c,parts:[]});
 t.parts.push(l);
 }
 const runs=[];
 for(const t of tracks){
 let last;
 for(const l of t.parts.sort((a,b)=>a.a-b.a)){
 if(last&&l.a<=last.b+tol)last.b=Math.max(last.b,l.b);
 else runs.push(last={...l,c:t.c});
 }}
 const anchored=runs.filter(s=>runs.some(t=>crosses(s,t)));
 const walls=runs.filter(s=>anchored.includes(s)||anchored.some(t=>s.v===t.v&&s.c===t.c&&Math.min(Math.abs(s.b-t.a),Math.abs(t.b-s.a))<70*k));
 const lines=[];
 function add(s,a,b,kind='wall'){
 if(b-a<1)return;
 lines.push(s.v?{x1:s.c,x2:s.c,y1:a,y2:b,kind}:{y1:s.c,y2:s.c,x1:a,x2:b,kind})
 }
 for(const s of walls){
 for(const t of walls.filter(t=>crosses(s,t))){
 if(Math.abs(s.a-t.c)<=tol)s.a=t.c;
 if(Math.abs(s.b-t.c)<=tol)s.b=t.c;
 }
 add(s,s.a,s.b);
 }
 if(!walls.length)return [];
 const bounds=[false,true].map(v=>{const cs=walls.filter(s=>s.v===v).map(s=>s.c);return [Math.min(...cs),Math.max(...cs)]});
 for(const s of walls){
 const edge=bounds[+s.v].includes(s.c);
 const same=walls.filter(t=>t.v===s.v&&t.c===s.c);
 const next=same.find(t=>t.a>s.b);
 // A short jamb can disappear where the door meets a perpendicular wall.
 if(!edge&&!same.some(t=>t.b<s.a)){
 const near=walls.filter(t=>t.v!==s.v&&t.a<s.c&&t.b>s.c&&t.c<s.a&&s.a-t.c<30*k&&s.a-t.c>13*k).sort((a,b)=>b.c-a.c)[0];
 if(near&&s.b-s.a<35*k){
 add(s,near.c,near.c+tol);add(s,near.c+tol,s.a,'door');
 }}
 // Recover a short dark return on the far side of an open passage.
 if(!next&&!edge){
 const end=walls.filter(t=>t.v!==s.v&&t.a<s.c&&t.b>s.c&&t.c>s.b+13*k&&t.c<s.b+35*k).sort((a,b)=>a.c-b.c)[0];
 if(end){
 let len=0;
 for(let j=1;j<=8*k;j++){
 const dark=[-1,0,1].filter(offset=>(s.v?ink(s.c+offset,end.c-j):ink(end.c-j,s.c+offset))<150);
 if(dark.length<2)break;
 len=j;
 }
 if(len>=3*k)add(s,end.c-len,end.c);
 }}
 if(!next)continue;
 if(!edge&&[s.b,next.a].every(c=>walls.some(t=>t.v!==s.v&&t.c===c&&crosses({ ...s,a:c,b:c },t))))continue;
 const gap=next.a-s.b;
 if(gap<6*k||gap>Math.min(w,h)*.38)continue;
 // Window frames usually leave several parallel grey strokes across a gap.
 let darkest=255;
 for(let d=-1;d<=1;d++){
 let sum=0,count=0;
 for(let i=s.b+3;i<next.a-2;i++){
 sum+=s.v?ink(s.c+d,i):ink(i,s.c+d);count++;
 }
 darkest=Math.min(darkest,sum/Math.max(1,count));
 }
 const door=gap>=13*k&&gap<=32*k&&(!edge||darkest>213);
 add(s,s.b,next.a,door?'door':'window');
 }
 return lines;
}
// Locate a light drawing surrounded by dark screenshot margins.
export function drawingBand(im){
 const {width:w,height:h,data}=im;
 let longest=0,top=0,run=0;
 for(let y=0;y<h;y++){
 let light=0;
 for(let x=0;x<w;x+=3)if(data[(y*w+x)*4]>200)light++;
 run=light*3>w*.55?run+1:0;
 if(run>longest){longest=run;top=y-run+1}
 }
 if(longest<w*.24||longest>h*.87||top<8||top+longest>h-8)return null;
 return {top,height:longest};
}
