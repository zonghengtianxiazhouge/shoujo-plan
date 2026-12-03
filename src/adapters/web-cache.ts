import type { RuntimeCacheStore } from "../storage/port.ts";

export const CACHE_KEY = "shoujo.debug.runtime";

export class WebCache implements RuntimeCacheStore {
  readonly #storage: Storage;
  readonly #key: string;

  constructor(storage: Storage, key = CACHE_KEY) { this.#storage = storage; this.#key = key; }
  read(): string | null { return this.#storage.getItem(this.#key); }
  write(text: string): void { this.#storage.setItem(this.#key, text); }
  async update(transform:(raw:string|null)=>string):Promise<string> {
    // Separate tabs share the same archive key. Read and replace under one origin lock.
    const locks=globalThis.navigator?.locks;
    if (!locks) throw Error("本浏览器无法安全更新共享结局档案");
    return locks.request("shoujo.web-cache:"+this.#key,()=>{
      const raw=this.read(), next=transform(raw);
      if (next!==raw) this.write(next);
      return next;
    });
  }
}
