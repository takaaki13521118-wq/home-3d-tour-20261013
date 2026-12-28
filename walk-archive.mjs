// Independent snapshots. No source movie, audio, GPU training data or network storage.
export function combine(a,b){
  if(!a)return b;
  if(a.breaks.length+b.breaks.length>2)throw Error('合計4本まで追加できます。');
  if(a.seconds+b.seconds>180.05)throw Error('合計3分以内になるように動画を短くしてください。');
  if(Math.abs(a.aspect/b.aspect-1)>.01)throw Error('前と同じ向き・画面比率で撮影してください。');
  const groups=[a,b].flatMap(({files,breaks})=>[0,...breaks].map((i,k)=>files.slice(i,breaks[k])));
  const limits=groups.map(g=>g.length);
  for(let n=a.files.length+b.files.length;n>180;n--)limits[limits.indexOf(Math.max(...limits))]--;
  const files=[],breaks=[];
  groups.forEach((group,i)=>{
    if(i)breaks.push(files.length);
    for(let j=0;j<limits[i];j++)files.push(group[limits[i]===1?0:Math.round(j*(group.length-1)/(limits[i]-1))]);
  });
  return {files,breaks,seconds:a.seconds+b.seconds,aspect:a.aspect,demo:a.demo||b.demo,height:a.height};
}

function transact(mode,action){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('house-walk-drafts',1);
    request.onupgradeneeded=()=>{
      for(const name of ['list','frames'])request.result.createObjectStore(name,{autoIncrement:true});
    };
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      let tx;
      try{
        tx=db.transaction(['list','frames'],mode);
        tx.onabort=()=>reject(tx.error);
        const result=action(tx.objectStore('list'),tx.objectStore('frames'));
        tx.oncomplete=()=>resolve(result?.result);
      }catch(e){
        // A synchronous clone/quota error does not automatically abort queued writes.
        try{tx?.abort()}catch{}
        reject(e);
      }
      finally{db.close()}
    };
  });
}
export const drafts=()=>transact('readonly',list=>list.getAll());
export const readDraft=id=>transact('readonly',(_,frames)=>frames.get(id));
export const eraseDraft=id=>transact('readwrite',(list,frames)=>{list.delete(id);frames.delete(id)});
export async function saveDraft(data){
  data=structuredClone(data);
  const id=crypto.randomUUID();
  return transact('readwrite',(list,frames)=>{
    list.add({id,time:Date.now(),count:data.files.length,photos:data.photos,demo:data.demo,clips:data.breaks.length+1},id);
    return frames.add(data,id);
  });
}
