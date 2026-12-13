// Deterministic offline QuickTime Motion JPEG: no external encoder or upload.
const bytes=s=>new TextEncoder().encode(s);
const join=(...parts)=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){out.set(p,i);i+=p.length;}return out;};
const zero=n=>new Uint8Array(n);
const uint=(size,values)=>{const a=new Uint8Array(size*values.length),v=new DataView(a.buffer);values.forEach((n,i)=>size===4?v.setUint32(i*4,n>>>0):v.setUint16(i*2,n&65535));return a;};
const u32=(...v)=>uint(4,v),u16=(...v)=>uint(2,v);
const atom=(name,...parts)=>{const p=join(...parts);return join(u32(p.length+8),bytes(name),p);};
const full=(name,p,flags=0)=>atom(name,u32(flags),p);
export function jpegMovie(frames,W,H,FPS){
 const N=frames.length,duration=Math.round(N/FPS*1000),matrix=u32(65536,0,0,0,65536,0,0,0,1073741824);
 const ftyp=atom('ftyp',bytes('qt  '),u32(0),bytes('qt  '));
 const mdatLength=8+frames.reduce((n,f)=>n+f.size,0);if(mdatLength>=2**32)throw Error('動画が大きすぎます');
 let offset=ftyp.length+8;const offsets=frames.map(f=>{const p=offset;offset+=f.size;return p;});
 const mvhd=full('mvhd',join(u32(0,0,1000,duration,65536),u16(256),zero(10),matrix,zero(24),u32(2)));
 const tkhd=full('tkhd',join(u32(0,0,1,0,duration),zero(8),u16(0,0,0,0),matrix,u32(W*65536,H*65536)),7);
 const mdhd=full('mdhd',join(u32(0,0,FPS,N),u16(0,0)));
 const hdlr=full('hdlr',join(u32(0),bytes('vide'),zero(12),bytes('Local Three.js walkthrough\0')));
 const vmhd=full('vmhd',u16(0,0,0,0),1);
 const dinf=atom('dinf',full('dref',join(u32(1),full('url ',zero(0),1))));
 const name=bytes('Three.js JPEG'),compressor=join(new Uint8Array([name.length]),name,zero(31-name.length));
 const sample=atom('jpeg',zero(6),u16(1,0,0),bytes('appl'),u32(0,512),u16(W,H),u32(72*65536,72*65536,0),u16(1),compressor,u16(24,65535));
 const stbl=atom('stbl',full('stsd',join(u32(1),sample)),full('stts',u32(1,N,1)),full('stsc',u32(1,1,1,1)),full('stsz',join(u32(0,N),u32(...frames.map(f=>f.size)))),full('stco',join(u32(N),u32(...offsets))));
 const moov=atom('moov',mvhd,atom('trak',tkhd,atom('mdia',mdhd,hdlr,atom('minf',vmhd,dinf,stbl))));
 return new Blob([ftyp,u32(mdatLength),bytes('mdat'),...frames,moov],{type:'video/quicktime'});
}
