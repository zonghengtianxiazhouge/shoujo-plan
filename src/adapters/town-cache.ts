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
    const request=db.transaction("checkpoints").objectStore("checkpoints").get(key);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  let initial = await readCurrent();
  let queue=Promise.resolve();
  return {
    read(): string | null {
      if (initial === undefined) return null;
      if (typeof initial !== "string") throw Error("运行记录格式无效");
      return initial;
    },
    async refresh(): Promise<void> { await queue; initial = await readCurrent(); },
    write(text:string):Promise<void>{
      // Serialize each handle's own writes. Compare inside the same write transaction
      // so a stale tab cannot replace a newer tab's checkpoint between read and put.
      const next=queue.then(()=>new Promise<void>((resolve,reject)=>{
        const tx=db.transaction("checkpoints","readwrite");
        const store=tx.objectStore("checkpoints");
        let conflict=false;
        tx.oncomplete=()=>{initial=text;resolve();};
        tx.onabort=()=>reject(conflict ? new TownCacheConflict() : tx.error??new Error("写入中止"));
        const current=store.get(key);
        current.onsuccess=()=>{
          if (current.result!==initial) {conflict=true;tx.abort();return;}
          store.put(text,key);
        };
      }));
      queue=next.catch(()=>{ /* Let subsequent user actions make their own decision. */ });
      return next;
    },
  };
}
