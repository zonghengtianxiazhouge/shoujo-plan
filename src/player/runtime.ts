import { initialVirtualTime, OnlineSession, resumeCached } from "../app/session.ts";
import { SimulationAdvanceError } from "../core/engine.ts";
import { observeWorld } from "../observation/adapter.ts";
import { perform } from "../observation/interactions.ts";
import { notebookReader } from "../observation/notebook.ts";
import { campusWorld } from "../observation/world.ts";
import type { Command } from "../observation/types.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../storage/schemas.ts";
import type { RuntimeCacheStore } from "../storage/port.ts";

export const RUNTIME_KEY = "shoujo.observation.runtime.v1";
const cacheNotices = {
  ready: "",
  protected: "运行缓存无法读取，原缓存已保留。请在设置中读取可用的手动存档。",
  imported: "自动保存尚未恢复，刷新会丢失本次进度。恢复自动保存会用当前世界替换原缓存。",
  failed: "自动保存写入失败，原缓存未更改。可以保存到文件，或重试用当前世界恢复自动保存。",
  unavailable: "浏览器未开放运行缓存，自动保存不可用。请在设置中手动保存到文件。",
};
export function playerRuntime(wall: Date, monotonic: () => number, store?: RuntimeCacheStore) {
  const world = campusWorld(initialVirtualTime(wall.valueOf(), -wall.getTimezoneOffset()));
  let engine = world.start(), fault = "";
  let cache: keyof typeof cacheNotices = store ? "ready" : "unavailable";
  if (store) {
    try {
      const source = store.read();
      if (source !== null) {
        const resumed = resumeCached(world.registry, readRuntimeCache(source), wall.valueOf(), world.restore);
        engine = resumed.engine;
        if (resumed.status === "interrupted") {
          cache = "protected";
          fault = "离线恢复停在最后成功的一刻。原缓存已保留，请在设置中导出或读入存档。";
        }
      }
    } catch { cache = "protected"; }
  }
  let session = new OnlineSession(engine, monotonic()), book = notebookReader(engine, world.life);
  function tick(): void {
    if (fault) return;
    try { session.pulse(monotonic()); }
    catch (error) {
      if (!(error instanceof SimulationAdvanceError)) throw error;
      fault = "世界暂停在最后成功的一刻。请在设置中保存进度或读取其他存档。";
    }
  }
  function writeCurrent(): boolean {
    if (!store || fault) return false;
    try {
      store.write(writeRuntimeCache({ checkpointWallMs: Date.now(), snapshot: engine.snapshot() }));
      cache = "ready";
      return true;
    } catch {
      cache = "failed";
      return false;
    }
  }
  function checkpoint(): void {
    if (cache === "ready") writeCurrent();
  }
  function canRecover(): boolean {
    return !fault && (cache === "imported" || cache === "failed");
  }
  return {
    observe: () => observeWorld(engine, world.life),
    notebook: () => book(),
    town: () => Object.entries(world.life.places).filter(([id]) => world.life.edges.some(e => e.to === id))
      .map(([, p]) => p.label),
    get notice() { return fault || cacheNotices[cache]; },
    get canRecoverCache() { return canRecover(); },
    recoverCache() {
      if (!canRecover()) return false;
      tick();
      return writeCurrent();
    },
    tick, checkpoint,
    submit(command: Command) {
      tick();
      if (fault) throw new Error(fault);
      try {
        const result = perform(engine, world.life, command);
        if (result.accepted) checkpoint();
        return result;
      } catch (error) {
        if (error instanceof SimulationAdvanceError) { fault = "世界已暂停，请保存进度或读取其他存档。"; throw new Error(fault); }
        throw error;
      }
    },
    save() { tick(); return writeManualSave(engine.snapshot()); },
    load(source: string) {
      const loaded = world.restore(readManualSave(source));
      engine = loaded; session = new OnlineSession(engine, monotonic()); book = notebookReader(engine, world.life);
      fault = "";
      if (cache === "protected") cache = "imported";
      checkpoint();
    },
  };
}
export type PlayerRuntime = ReturnType<typeof playerRuntime>;
