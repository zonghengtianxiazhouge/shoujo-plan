import type { RuntimeCacheStore } from "../storage/port.ts";

export const CACHE_KEY = "shoujo.debug.runtime";

export class WebCache implements RuntimeCacheStore {
  readonly #storage: Storage;
  readonly #key: string;

  constructor(storage: Storage, key = CACHE_KEY) { this.#storage = storage; this.#key = key; }
  read(): string | null { return this.#storage.getItem(this.#key); }
  write(text: string): void { this.#storage.setItem(this.#key, text); }
}
