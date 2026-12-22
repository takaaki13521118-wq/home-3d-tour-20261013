// Two synthetic snapshots of an illustrated living room. No depths go to the matcher.
export function demoFrames(){
  const w=480,h=320,c=document.createElement('canvas');
  c.width=w;c.height=h;
  const g=c.getContext('2d',{willReadFrequently:true});
  function frame(side){
    let seed=149;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    const rect=(x,y,a,b,color,r=0)=>{
      g.fillStyle=color;
      if(!r)g.fillRect(x,y,a,b);
      else{g.beginPath();g.roundRect(x,y,a,b,r);g.fill();}
    };
    const disc=(x,y,r,color)=>{g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();};
    const shift=d=>g.setTransform(1,0,0,1,-side*d,0);
    shift(10);
    rect(0,0,520,320,'#eee4d2');
    rect(0,215,520,8,'#967254');
    rect(26,16,160,180,'#fff9ed');
    rect(33,23,146,166,'#acd5dc');
    for(let i=0;i<180;i++)disc(46+rand()*120,100+rand()*68,9+rand()*11,['#849d70','#517767','#acbe80'][i%3]);
    rect(103,20,6,172,'#fff9ed');rect(28,82,153,6,'#fff9ed');
    rect(214,28,101,104,'#704d34');rect(219,33,91,94,'#fffaf0');
    rect(228,42,73,76,'#d7d7bf');disc(272,66,17,'#c5673f');
    rect(228,87,73,31,'#638379');rect(228,101,73,17,'#245047');
    for(let y=223;y<h;y++){
      const d=Math.round(10+(y-223)*.23);
      shift(d);rect(0,y,520,1,y%14===0?'#a77a55':'#c99c70');
      for(let x=0;x<520;x+=83)rect(x+Math.floor(y/14)%2*36,y,2,1,'#b58860');
    }
    shift(13);
    rect(373,20,89,220,'#82563b');rect(379,26,77,207,'#422f26');
    for(let k=0;k<4;k++){
      const y=72+k*51;
      for(let x=382;x<449;x+=10){
        const ht=16+rand()*25;
        rect(x,y-ht,9,ht,['#b4834a','#e6d5a9','#678483','#bb6242'][Math.floor(rand()*4)]);
        rect(x,y-7,9,2,'#eed6a9');
      }
      rect(375,y,85,5,'#b48259');
    }
    shift(16);
    rect(57,199,10,52,'#633d2a');rect(302,199,10,52,'#633d2a');
    rect(51,148,264,83,'#29584e',14);
    for(let x=60;x<310;x+=84)rect(x,151,82,60,'#568777',10);
    shift(18);
    rect(78,165,42,41,'#e49e59',7);rect(240,165,48,38,'#e9dcbf',7);
    rect(42,204,280,36,'#336256',9);
    for(let x=54;x<300;x+=128)rect(x,201,126,19,'#739f89',7);
    rect(38,181,32,56,'#416f63',10);rect(300,181,32,56,'#416f63',10);
    shift(24);
    rect(141,254,9,42,'#614432');rect(314,254,9,42,'#614432');
    rect(118,245,227,15,'#a16b47',6);rect(118,242,227,8,'#e8bc83',4);
    rect(246,235,51,7,'#833e30');rect(243,230,49,6,'#f1e7c9');
    rect(175,214,30,28,'#c17246',7);
    for(let j=0;j<26;j++)disc(190+rand()*38-19,205+rand()*13,5+rand()*4,j%2?'#497049':'#729549');
    const pixels=g.getImageData(0,0,w,h).data;
    // Fine material grain, anchored in the scene for both captures.
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=4*(y*w+x),red=pixels[i],green=pixels[i+1];
      let d=y<223?10:Math.round(10+(y-223)*.23);
      if(x+side*13>=373&&x+side*13<462&&y>=20&&y<240)d=13;
      if(y>=148&&y<242&&x+side*16>=49&&x+side*16<316)d=y>=201||green===158||red===233?18:16;
      if((y>=242&&y<260&&x+side*24>=118&&x+side*24<345)||(y>=196&&y<242&&x+side*24>=164&&x+side*24<214))d=24;
      const grain=(Math.sin((x+side*d)*37.2+y*125.3)*456.21%1)*19;
      for(let j=0;j<3;j++)pixels[i+j]+=grain;
    }
    return pixels;
  }
  return {w,h,frames:[frame(0),frame(1)]};
}
