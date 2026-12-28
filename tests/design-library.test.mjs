import assert from 'node:assert/strict';
import {LIBRARY_KEY,readLibrary,saveToLibrary,renameInLibrary,deleteFromLibrary,restoreDeletedDesign} from '../design-library.mjs?v=20261213-rooms';
const base={version:1,name:'案A',width:10,depth:9,height:2.6,bedrooms:2,ratio:.45,side:'north',roof:'shed',wall:'#778855',roofColor:'#aa7744'};
const plan={version:2,name:'図面案',width:10,depth:8,height:2.6,thickness:.12,roof:'none',wall:'#eeeeee',walls:[{x1:-3,z1:-3,x2:3,z2:3,kind:'wall'}]};
export class MemoryStorage{constructor(){this.data=new Map();}getItem(k){return this.data.get(k)??null;}setItem(k,v){this.data.set(k,String(v));}}
const s=new MemoryStorage();assert.equal(readLibrary(s).items.length,0);
s.setItem('houseDesignV1',JSON.stringify(base));assert.equal(readLibrary(s).items[0].id,'legacy');
saveToLibrary(s,plan,{id:'plan',now:10});assert.equal(readLibrary(s).items.length,2);assert.equal(s.getItem('houseDesignV1'),JSON.stringify(base));assert(readLibrary(s).items.some(i=>i.design.name==='案A'));
assert(saveToLibrary(s,plan).duplicate);assert.equal(readLibrary(s).items.length,2);
renameInLibrary(s,'plan','修正案');assert.equal(readLibrary(s).items[0].design.name,'修正案');assert.equal(plan.name,'図面案');
assert.throws(()=>renameInLibrary(s,'plan',' '));assert.throws(()=>renameInLibrary(s,'missing','name'));
deleteFromLibrary(s,'legacy');assert.equal(readLibrary(s).items.length,1);assert.equal(readLibrary(s).deleted.id,'legacy');
restoreDeletedDesign(s);assert.equal(readLibrary(s).items.length,2);assert.equal(readLibrary(s).deleted,null);
const copied=readLibrary(s);copied.items[0].design.width=99;assert.equal(readLibrary(s).items[0].design.width,10);
for(let n=0;n<18;n++)saveToLibrary(s,{...base,name:'variant'+n},{id:'v'+n,now:n});
const full=s.getItem(LIBRARY_KEY);assert.throws(()=>saveToLibrary(s,{...base,name:'21番目'}),/20件/);assert.equal(s.getItem(LIBRARY_KEY),full);
deleteFromLibrary(s,'v0');saveToLibrary(s,{...base,name:'replacement'},{id:'replacement',now:20});assert.throws(()=>restoreDeletedDesign(s),/書き出す/);assert.equal(readLibrary(s).deleted.id,'v0');
const beforeFailure=s.getItem(LIBRARY_KEY),originalSet=s.setItem;s.setItem=()=>{throw Error('QuotaExceeded');};assert.throws(()=>deleteFromLibrary(s,'v1'),/書き出す/);assert.equal(s.getItem(LIBRARY_KEY),beforeFailure);s.setItem=originalSet;
s.setItem(LIBRARY_KEY,'broken');assert.throws(()=>saveToLibrary(s,base),/変更していません/);assert.equal(s.getItem(LIBRARY_KEY),'broken');
s.setItem(LIBRARY_KEY,JSON.stringify({version:1,items:[{id:'x',savedAt:0,design:base},{id:'x',savedAt:0,design:base}],deleted:null}));assert.throws(()=>readLibrary(s),/重複/);
const empty=new MemoryStorage();saveToLibrary(empty,base,{id:'only',now:0});deleteFromLibrary(empty,'only');assert.equal(readLibrary(empty).items.length,0);restoreDeletedDesign(empty);assert.equal(readLibrary(empty).items[0].id,'only');
console.log('PASS: library migration, multiple model formats, deduplication, rename, deletion recovery, capacity, quota and corrupt-data preservation');

// First coverage of aggregate size: each model is valid and below the file limit,
// but a set of them can exceed the library's readable/writable envelope.
const polygon=Array.from({length:120},(_,i)=>({x:.5+.4*Math.cos(i*Math.PI/60),y:.5+.4*Math.sin(i*Math.PI/60)}));
const dense={...plan,annotations:Array.from({length:55},(_,i)=>({kind:'room',name:'容量検証'+i,x:.5,y:.5,left:.1,right:.9,top:.1,bottom:.9,polygon}))};
const single=new MemoryStorage();saveToLibrary(single,dense,{id:'dense',now:0});
const template=readLibrary(single).items[0];assert.ok(JSON.stringify(template.design).length<200000);
const large=new MemoryStorage();
const denseItems=Array.from({length:12},(_,i)=>({...template,id:'dense'+i,design:{...template.design,name:'容量検証'+i}}));
large.setItem(LIBRARY_KEY,JSON.stringify({version:1,items:denseItems,deleted:null}));
const beforeOversize=large.getItem(LIBRARY_KEY);
assert.ok(beforeOversize.length<2000000);
assert.throws(()=>saveToLibrary(large,{...template.design,name:'追加で超過'},{id:'overflow',now:20}),/容量|大きすぎ/);
assert.equal(large.getItem(LIBRARY_KEY),beforeOversize,'failed save preserves the entire previous library');
assert.equal(readLibrary(large).items.length,12);

// Recover a valid library written by the old version without discarding its data.
const oversized={version:1,items:[...denseItems,{...template,id:'old-extra'}],deleted:null};
large.setItem(LIBRARY_KEY,JSON.stringify(oversized));
const oversizedRaw=large.getItem(LIBRARY_KEY);assert.ok(oversizedRaw.length>2000000);
assert.equal(readLibrary(large).items.length,13);
assert.deepEqual(readLibrary(large).items[12].design,template.design,'previously inaccessible model remains exportable');
assert.throws(()=>saveToLibrary(large,{...base,name:'new'}),/容量/);
assert.equal(large.getItem(LIBRARY_KEY),oversizedRaw);
deleteFromLibrary(large,'old-extra');assert.equal(readLibrary(large).deleted.id,'old-extra');
assert.equal(readLibrary(large).items.length,12);
deleteFromLibrary(large,'dense0');assert.ok(large.getItem(LIBRARY_KEY).length<2000000);
restoreDeletedDesign(large);assert.equal(readLibrary(large).items.length,12);
saveToLibrary(large,{...base,name:'small'},{id:'small',now:30});assert.equal(readLibrary(large).items.length,13);
assert.ok(large.getItem(LIBRARY_KEY).length<2000000);
large.setItem(LIBRARY_KEY,' '.repeat(8000001));assert.throws(()=>readLibrary(large),/大きすぎ/);
assert.equal(large.getItem(LIBRARY_KEY).length,8000001);
console.log('PASS: aggregate capacity preflight, unchanged data after rejection, old oversized library recovery and subsequent save');
// A single supported model may exceed the former 200 KB reader limit.
const fullOutline=Array.from({length:160},(_,i)=>({x:.5+.4*Math.cos(i*Math.PI/80),y:.5+.4*Math.sin(i*Math.PI/80)}));
const legacyLarge={...plan,annotations:Array.from({length:60},(_,i)=>({kind:'room',name:'旧模型'+i,x:.5,y:.5,left:.1,right:.9,top:.1,bottom:.9,polygon:fullOutline}))};
const legacyStorage=new MemoryStorage(),legacyRaw=JSON.stringify(legacyLarge);
assert.ok(legacyRaw.length>200000);legacyStorage.setItem('houseDesignV1',legacyRaw);
assert.equal(readLibrary(legacyStorage).items[0].design.annotations.length,60);
assert.equal(legacyStorage.getItem('houseDesignV1'),legacyRaw,'reading an old large model is non-destructive');
assert.equal(legacyStorage.getItem(LIBRARY_KEY),null,'recovery read does not migrate until an explicit save');
