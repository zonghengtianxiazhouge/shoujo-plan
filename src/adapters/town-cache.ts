export class TownCacheConflict extends Error {
  constructor() { super("这个游戏页打开后，其他页面更新了自动存档。"); }
}
// The 90-day journal can outgrow the browser's localStorage quota.
// This only carries the operating checkpoint; manual saves and archives remain separate.
export async function openTownCache(key:string) {
  const db = await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open("shoujo-town",1);
    request.onupgradeneeded=()=>{request.result.createObjectStore("checkpoints");};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=request.onblocked=()=>reject(request.error??new Error("数据库被占用"));
  });
  const readCurrent = () => new Promise<unknown>((resolve,reject)=>{
    const store=db.transaction("checkpoints").objectStore("checkpoints");
    const request=store.get(key);
    request.onsuccess=()=>{
      if(request.result!==undefined){resolve(request.result);return;}
      // IndexedDB.get also returns undefined for a present, malformed row.
      const presence=store.getKey(key);
      presence.onsuccess=()=>presence.result===undefined?resolve(undefined):reject(Error("运行记录格式无效"));
      presence.onerror=()=>reject(presence.error);
    };
    request.onerror=()=>reject(request.error);
  });
  let initial = await readCurrent();
  let queue=Promise.resolve();
  function checkpointText(value:unknown):string|null {
    if (value === undefined) return null;
    if (typeof value !== "string") throw Error("运行记录格式无效");
    return value;
  }
  function enqueue(text:string, expected:()=>unknown):Promise<void>{
    // Compare inside the same write transaction so a stale tab cannot write
    // between another tab's read and put.
    const next=queue.then(()=>new Promise<void>((resolve,reject)=>{
      const tx=db.transaction("checkpoints","readwrite");
      const store=tx.objectStore("checkpoints");
      let conflict=false;
      tx.oncomplete=()=>{initial=text;resolve();};
      tx.onabort=()=>reject(conflict ? new TownCacheConflict() : tx.error??new Error("写入中止"));
      const current=store.get(key);
      current.onsuccess=()=>{
        if (current.result!==expected()) {conflict=true;tx.abort();return;}
        if(current.result===undefined)store.add(text,key);
        else store.put(text,key);
      };
    }));
    queue=next.catch(()=>{ /* Let subsequent user actions make their own decision. */ });
    return next;
  }
  return {
    read(): string | null { return checkpointText(initial); },
    async readAuthority(): Promise<string | null> {
      await queue;
      // Do not move this tab's write baseline when verifying a receipt.
      return checkpointText(await readCurrent());
    },
    async refresh(): Promise<void> { await queue; initial = await readCurrent(); },
    write(text:string):Promise<void>{ return enqueue(text,()=>initial); },
    compareAndWrite(expected:string|null,text:string):Promise<void>{
      return enqueue(text,()=>expected??undefined);
    },
  };
}
