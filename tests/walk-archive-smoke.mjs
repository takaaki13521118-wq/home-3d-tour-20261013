// Isolated IndexedDB simulation. Never opens the user's browser storage.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const root=process.env.ARCHIVE_TEST_ROOT;
if(!root)throw Error('Set ARCHIVE_TEST_ROOT to the test dependency directory');
const require=createRequire(root+'/package.json');
const {IDBFactory,IDBObjectStore}=require('fake-indexeddb');
globalThis.indexedDB=new IDBFactory();
const {saveDraft,drafts,readDraft,eraseDraft}=await import('../walk-archive.mjs');
const shot=new Blob(['synthetic photograph'],{type:'image/jpeg'});
const photo={files:[shot,shot,shot],breaks:[],photos:true,aspect:1.5,height:'1.4',seconds:0};
const saved=await saveDraft(photo);
const original=await readDraft(saved);
assert.equal(original.photos,true);assert.equal(original.height,'1.4');
assert.equal(await original.files[0].text(),'synthetic photograph');
const add=IDBObjectStore.prototype.add;
// A second-store write can fail synchronously after the list write has been queued.
IDBObjectStore.prototype.add=function(...args){
  if(this.name==='frames')throw new DOMException('Simulated quota failure','QuotaExceededError');
  return add.apply(this,args);
};
try{await assert.rejects(saveDraft(photo),{name:'QuotaExceededError'})}
finally{IDBObjectStore.prototype.add=add}
assert.equal((await drafts()).length,1,'A failed save must not leave an unopenable list entry');
assert.equal((await readDraft(saved)).files.length,3,'Prior snapshot survives failure');
await assert.rejects(saveDraft({...photo,files:[()=>{}]}),{name:'DataCloneError'});
assert.equal((await drafts()).length,1);
const pending=saveDraft(photo);
photo.height='2.0';photo.files.push(shot);
const second=await pending;
assert.equal((await readDraft(second)).files.length,3,'Capture state at save click');
assert.equal((await readDraft(second)).height,'1.4');
assert.notEqual(saved,second);
const remove=IDBObjectStore.prototype.delete;
IDBObjectStore.prototype.delete=function(...args){
  if(this.name==='frames')throw new DOMException('Simulated deletion failure','UnknownError');
  return remove.apply(this,args);
};
try{await assert.rejects(eraseDraft(second),{name:'UnknownError'})}
finally{IDBObjectStore.prototype.delete=remove}
assert.equal((await drafts()).length,2,'Failed deletion keeps the list entry');
assert.equal((await readDraft(second)).files.length,3,'Failed deletion keeps its photographs');
await eraseDraft(second);
assert.equal(await readDraft(second),undefined);
assert.deepEqual((await drafts()).map(x=>x.id),[saved]);
assert.equal((await readDraft(saved)).files.length,3);
console.log('PASS: atomic rollback, prior draft retention, clone failure, snapshot ownership, retry, exact draft deletion');
