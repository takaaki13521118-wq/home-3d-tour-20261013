import assert from 'node:assert/strict';
import {setupDesignLibrary} from '../design-library-ui.mjs?v=20261213-rooms';
import {readLibrary,LIBRARY_KEY} from '../design-library.mjs?v=20261213-rooms';
class Element{constructor(){this.value='';this.children=[];this.handlers={};}append(o){this.children.push(o);}replaceChildren(){this.children=[];}addEventListener(k,f){this.handlers[k]=f;}showModal(){this.open=true;}close(){this.open=false;this.handlers.close?.();}}
const els=new Map(),$=s=>{if(!els.has(s))els.set(s,new Element());return els.get(s);};
globalThis.document={querySelector:$,createElement:()=>new Element()};
const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
let model={version:1,name:'保存A',width:10,depth:9,height:2.6,bedrooms:2,ratio:.45,side:'north',roof:'shed',wall:'#778855',roofColor:'#aa7744'},opened=0,closed=0,loaded,downloaded,notice;
setupDesignLibrary({getDesign:()=>model,onLoad:d=>loaded=d,onDownload:d=>downloaded=d,onOpen:()=>opened++,onClose:()=>closed++,notify:t=>notice=t,getStorage:()=>storage});
$('#saveDesign').onclick();model={...model,name:'保存B',width:12};$('#saveDesign').onclick();assert.equal(readLibrary(storage).items.length,2);
$('#loadDesign').onclick();assert.equal(opened,1);assert.equal($('#libraryDialog').open,true);assert.equal($('#libraryName').value,'保存B');assert.equal($('#librarySelect').children.length,2);
$('#libraryName').value='比較用';$('#libraryRename').onclick();assert.equal(readLibrary(storage).items[0].design.name,'比較用');assert.equal(model.name,'保存B');
$('#libraryExport').onclick();assert.equal(downloaded.name,'比較用');$('#libraryDelete').onclick();assert.equal($('#libraryRestore').disabled,false);$('#libraryExportDeleted').onclick();assert.equal(downloaded.name,'比較用');
$('#libraryRestore').onclick();assert.equal($('#libraryName').value,'比較用');$('#libraryOpen').onclick();assert.equal(loaded.name,'比較用');assert.equal(closed,1);
$('#loadDesign').onclick();const selected=$('#librarySelect').value;storage.setItem(LIBRARY_KEY,JSON.stringify({version:1,items:[],deleted:null}));loaded=null;$('#libraryOpen').onclick();assert.equal(loaded,null);assert.match($('#libraryStatus').textContent,/見つかりません/);
$('#closeLibrary').onclick();storage.setItem(LIBRARY_KEY,'bad');$('#loadDesign').onclick();assert.equal($('#libraryOpen').disabled,true);assert.match($('#libraryStatus').textContent,/変更していません/);assert.equal(storage.getItem(LIBRARY_KEY),'bad');
console.log('PASS: library dialog save/list/rename/export/delete/restore/load, stale selection and damaged storage');

// Opening/exporting an old oversized library must remain possible from the UI.
const polygon=Array.from({length:120},(_,i)=>({x:.5+.4*Math.cos(i*Math.PI/60),y:.5+.4*Math.sin(i*Math.PI/60)}));
const dense={version:2,name:'容量回復テスト',width:10,depth:8,height:2.6,thickness:.12,roof:'none',wall:'#eeeeee',walls:[{x1:-3,z1:-3,x2:3,z2:3,kind:'wall'}],annotations:Array.from({length:55},(_,i)=>({kind:'room',name:'容量検証'+i,x:.5,y:.5,left:.1,right:.9,top:.1,bottom:.9,polygon:polygon.map(p=>({x:Math.round(p.x*10000)/10000,y:Math.round(p.y*10000)/10000}))}))};
const recovered={version:1,items:Array.from({length:13},(_,i)=>({id:'recovery'+i,savedAt:i,design:{...dense,name:'復旧案'+i}})),deleted:null};
const raw=JSON.stringify(recovered);assert.ok(raw.length>2000000);storage.setItem(LIBRARY_KEY,raw);
$('#loadDesign').onclick();assert.equal($('#librarySelect').children.length,13);assert.match($('#libraryCount').textContent,/整理が必要/);assert.equal($('#libraryExport').disabled,false);
$('#librarySelect').value='recovery12';$('#librarySelect').onchange();$('#libraryExport').onclick();
assert.equal(downloaded.name,'復旧案12');assert.equal(storage.getItem(LIBRARY_KEY),raw,'opening and exporting never rewrite existing data');
model={...model,name:'増やせない案'};$('#saveDesign').onclick();assert.match(notice,/容量/);assert.equal(storage.getItem(LIBRARY_KEY),raw);
$('#closeLibrary').onclick();
console.log('PASS: oversized library UI lists all models, shows capacity and exports selected model without changing storage');

storage.setItem(LIBRARY_KEY,JSON.stringify({version:1,items:[],deleted:null}));
$('#loadDesign').onclick();assert.equal($('#libraryCount').textContent,'0 / 20件 · アプリの保存枠 0%');
console.log('PASS: empty library capacity displays 0%');
