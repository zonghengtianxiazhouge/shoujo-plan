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
export function playerRuntime(wall: Date, monotonic: () => number, store?: RuntimeCacheStore) {
  const world = campusWorld(initialVirtualTime(wall.valueOf(), -wall.getTimezoneOffset()));
  let engine = world.start(), fault = false, cacheBlocked = !store;
  let notice = store ? "" : "浏览器未开放运行缓存，你仍可在设置里手动存档。";
  if (store) {
    try {
      const source = store.read();
      if (source !== null) {
        const resumed = resumeCached(world.registry, readRuntimeCache(source), wall.valueOf(), world.restore);
        engine = resumed.engine;
        if (resumed.status === "interrupted") {
          fault = true; notice = "离线恢复停在最后成功的一刻。原缓存已保留，请在设置中导出或读入存档。";
        }
      }
    } catch { cacheBlocked = true; notice = "运行缓存无法读取，原缓存已保留。本次从新世界开始，你仍可手动存档。"; }
  }
  let session = new OnlineSession(engine, monotonic()), book = notebookReader(engine, world.life);
  function tick(): void {
    if (fault) return;
    try { session.pulse(monotonic()); }
    catch (error) {
      if (!(error instanceof SimulationAdvanceError)) throw error;
      fault = true; notice = "世界暂停在最后成功的一刻。请在设置中保存进度或读取其他存档。";
    }
  }
  function checkpoint(): void {
    if (cacheBlocked || fault) return;
    try { store!.write(writeRuntimeCache({ checkpointWallMs: Date.now(), snapshot: engine.snapshot() })); }
    catch { cacheBlocked = true; notice = "运行缓存未能写入，请在设置里手动保存这段生活。"; }
  }
  return {
    observe: () => observeWorld(engine, world.life),
    notebook: () => book(),
    town: () => Object.entries(world.life.places).filter(([id]) => world.life.edges.some(e => e.to === id))
      .map(([, p]) => p.label),
    get notice() { return notice; },
    tick, checkpoint,
    submit(command: Command) {
      tick();
      if (fault) throw new Error(notice);
      try {
        const result = perform(engine, world.life, command);
        if (result.accepted) checkpoint();
        return result;
      } catch (error) {
        if (error instanceof SimulationAdvanceError) { fault = true; notice = "世界已暂停，请保存进度或读取其他存档。"; throw new Error(notice); }
        throw error;
      }
    },
    save() { tick(); return writeManualSave(engine.snapshot()); },
    load(source: string) {
      const loaded = world.restore(readManualSave(source));
      engine = loaded; session = new OnlineSession(engine, monotonic()); book = notebookReader(engine, world.life);
      fault = false; if (!cacheBlocked) notice = "";
      checkpoint();
    },
  };
}
export type PlayerRuntime = ReturnType<typeof playerRuntime>;
