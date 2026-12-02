// The 90-day journal can outgrow the browser's localStorage quota.
// This only carries the operating checkpoint; manual saves and archives remain separate.
export async function openTownCache(key:string) {
  const db = await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open("shoujo-town",1);
    request.onupgradeneeded=()=>{request.result.createObjectStore("checkpoints");};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=request.onblocked=()=>reject(request.error??new Error("数据库被占用"));
  });
  const initial = await new Promise<string|null>((resolve,reject)=>{
    const request=db.transaction("checkpoints").objectStore("checkpoints").get(key);
    request.onsuccess=()=>resolve(typeof request.result==="string"?request.result:null);
    request.onerror=()=>reject(request.error);
  });
  return {
    read:()=>initial,
    write(text:string):Promise<void>{
      return new Promise((resolve,reject)=>{
        const tx=db.transaction("checkpoints","readwrite");
        tx.oncomplete=()=>resolve();
        tx.onabort=()=>reject(tx.error??new Error("写入中止"));
        tx.objectStore("checkpoints").put(text,key);
      });
    },
  };
}
