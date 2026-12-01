import type { RuntimeCacheStore } from "../storage/port.ts";

export const CACHE_KEY = "shoujo.debug.runtime";

export class WebCache implements RuntimeCacheStore {
  readonly #storage: Storage;

  constructor(storage: Storage) { this.#storage = storage; }
  read(): string | null { return this.#storage.getItem(CACHE_KEY); }
  write(text: string): void { this.#storage.setItem(CACHE_KEY, text); }
}
