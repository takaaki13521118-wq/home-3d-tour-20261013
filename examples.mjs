// Fictional demonstration apartments designed for this UI. No imported plan data.
export function examplePlan(i){
 const upper=i===2, width=upper?10:11.6,depth=upper?7.4:8.6;
 const walls=[],annotations=[];
 function run(vertical,c,begin,end,gaps=[]){
  const add=(a,b,kind='wall')=>{
   if(b<=a)return;
   const [x1,z1,x2,z2]=vertical?[c,a,c,b]:[a,c,b,c];
   walls.push({x1,z1,x2,z2,kind});
  };
  for(const [a,b,kind='window'] of gaps){add(begin,a);add(a,b,kind);begin=b}
  add(begin,end);
 }
 function area(name,l,n,r,s,kind='room'){
  const left=l/width+.5,right=r/width+.5,top=n/depth+.5,bottom=s/depth+.5;
  annotations.push({kind,name,left,right,top,bottom,x:(left+right)/2,y:(top+bottom)/2,
    polygon:[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}]});
 }
 const w=width/2,h=depth/2;
 if(upper){
  area('ホール',-w,-h,1,h);area('書斎',1,-h,w,0);area('寝室',1,0,w,h);
  run(false,-h,-w,w,[[-3.9,-1.3],[2.2,4]]);
  run(false,h,-w,w,[[-3.4,-1.5],[2.2,4]]);
  run(true,-w,-h,h,[[-1.4,1.4]]);run(true,w,-h,h,[[-2.5,-1.3],[1.3,2.5]]);
  run(true,1,-h,h,[[-1.4,-.5,'door'],[.6,1.5,'door']]);run(false,0,1,w);
 }else{
  area('LDK',-w,-.7,w,h);area('寝室',-w,-h,-1.4,-.7);
  area('浴室',-1.4,-h,1.2,-.7,'wet');area('書斎',1.2,-h,w,-.7);
  run(false,-h,-w,w,[[-4.8,-2.6],[-.5,.4],[2.4,4.2]]);
  run(false,h,-w,w,[[-4.8,-2.5],[-.9,1.1],[3.9,4.9,'door']]);
  run(true,-w,-h,h,[[-3.5,-2.1],[.2,2.7]]);run(true,w,-h,h,[[-3.6,-2.4],[1,3.3]]);
  run(false,-.7,-w,w,[[-2.8,-1.9,'door'],[-.6,.3,'door'],[2.1,3,'door']]);
  run(true,-1.4,-h,-.7);run(true,1.2,-h,-.7);
 }
 return {version:2,name:upper?'サンプル B ・ 書斎のある家':'サンプル A ・ 南向きのLDK',width,depth,height:2.65,thickness:.12,roof:'flat',wall:'#f3eee4',walls,annotations,roomsReviewed:true};
}
