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
  return {
    read(): string | null {
      if (initial === undefined) return null;
      if (typeof initial !== "string") throw Error("运行记录格式无效");
      return initial;
    },
    async refresh(): Promise<void> { initial = await readCurrent(); },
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
