import { initialVirtualTime, OnlineSession, resumeCached } from "../app/session.ts";
import { SimulationAdvanceError } from "../core/engine.ts";
import { observeWorld } from "../observation/adapter.ts";
import { perform } from "../observation/interactions.ts";
import { notebookReader } from "../observation/notebook.ts";
import { createDivineInteraction } from "../adapters/divine-p4-session.ts";
import { mioWorldConfig } from "../content/asakura-mio.ts";
import { officialTown } from "../app/town-session.ts";
import { TownSaveError } from "../content/town/simulation.ts";
import { encodeArchive, readArchive, townArchive, townDirectory } from "./town-view.ts";
import type { HistoryArchive } from "../core/world.ts";
import { startInteractionWorld } from "../interaction/runtime.ts";
import { mioPlayer } from "./mio.ts";
import { campusWorld } from "../observation/world.ts";
import type { Command } from "../observation/types.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../storage/schemas.ts";
import type { RuntimeCacheStore } from "../storage/port.ts";
type CheckpointStore = Pick<RuntimeCacheStore,"read"> & { write(text:string): void | Promise<void> };

export const CAMPUS_RUNTIME_KEY = "shoujo.observation.runtime.v1";
export const RUNTIME_KEY = "shoujo.mio.player.runtime.v1";
export const TOWN_RUNTIME_KEY = "shoujo.town.player.runtime.v1";
export const TOWN_ARCHIVE_KEY = "shoujo.town.life-archives.v1";
const cacheNotices = {
  ready: "",
  protected: "运行缓存无法读取，原缓存已保留。请在设置中读取可用的手动存档。",
  imported: "自动保存尚未恢复，刷新会丢失本次进度。恢复自动保存会用当前世界替换原缓存。",
  failed: "自动保存写入失败，原缓存未更改。可以保存到文件，或重试用当前世界恢复自动保存。",
  unavailable: "浏览器未开放运行缓存，自动保存不可用。请在设置中手动保存到文件。",
};
export function playerRuntime(wall: Date, monotonic: () => number, store?: CheckpointStore, campusPreview = false,
  formal = false, archiveStore?: RuntimeCacheStore) {
  const startMs = initialVirtualTime(wall.valueOf(), -wall.getTimezoneOffset());
  const town = formal ? officialTown() : undefined;
  const definition = town ?? (campusPreview ? undefined : createDivineInteraction(mioWorldConfig()));
  const world = town ? { ...town, life:town.config.life } : definition ? { life:definition.config.life, registry:definition.registry, restore:definition.restore,
    start:() => startInteractionWorld(definition.registry,{seed:19,startMs}) } : campusWorld(startMs);
  let engine: ReturnType<typeof world.start> | undefined, fault = "", cacheReason = "";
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
    } catch (error) {
      cache = "protected";
      if (error instanceof TownSaveError) cacheReason=error.message;
    }
  }
  const restored = !!engine;
  let current = engine ?? world.start();
  let game = definition && mioPlayer(current, definition);
  const life = () => game?.life() ?? world.life;
  let clock = new OnlineSession(current, monotonic()), book = notebookReader(current, life());
  let archives: HistoryArchive[] = [], archived: typeof current | undefined;
  if (archiveStore) {
    try { archives = (JSON.parse(archiveStore.read() ?? "[]") as string[]).map(readArchive); }
    catch { archiveStore = undefined; }
  }
  let busy = false, batchError = "", automatic = !restored, checkedRevision = -1;
  async function interact<T>(run: (active: NonNullable<typeof game>) => Promise<T> | T): Promise<T> {
    if (current.ended) throw new Error("这一段人生已结束。你可以读档，或回看人生档案。");
    if (fault || !game || busy) throw new Error(fault || "请等待当前操作结束。");
    busy = true;
    try { return await run(game); }
    catch (error) {
      if (error instanceof SimulationAdvanceError) fault = "世界停在最后成功的一刻，可导出进度或读档。";
      throw error;
    } finally {
      game.idle();
      busy = false;
      checkpoint();
    }
  }
  function tick(): void {
    if (fault) return;
    try {
      clock.pulse(monotonic());
      if (!busy && automatic && game && checkedRevision !== current.historySize) {
        checkedRevision = current.historySize;
        if (game.ready()) void interact(g => g.drain()).catch(() => { batchError = "交流任务中断，可在交流记录中重试。"; });
      }
    }
    catch (error) {
      if (!(error instanceof SimulationAdvanceError)) throw error;
      fault = "世界暂停在最后成功的一刻。请在设置中保存进度或读取其他存档。";
    }
  }
  let stamp = "", saveGeneration = 0;
  function currentStamp() { return [current.nowMs,current.historySize,current.paused,current.rate("online"),current.rate("offline")].join(":"); }
  function writeCurrent(): boolean | Promise<boolean> {
    if (!store || fault) return false;
    const generation=++saveGeneration, target=currentStamp();
    const result=(ok:boolean)=>{
      if(generation===saveGeneration) { cache=ok?"ready":"failed"; if(!ok)stamp=""; }
      return ok;
    };
    try {
      stamp=target;
      const job=store.write(writeRuntimeCache({ checkpointWallMs: Date.now(), snapshot: current.snapshot() }));
      return job ? job.then(()=>result(true),()=>result(false)) : result(true);
    } catch {
      return result(false);
    }
  }
  function rememberEnding(): void {
    if (formal && current !== archived && game?.ending()) {
      const a = townArchive(current)!;
      const encoded = encodeArchive(a);
      if (!archives.some(item => encodeArchive(item) === encoded)) {
        archives.push(a);
        if (archiveStore) {
          try { archiveStore.write(JSON.stringify(archives.map(encodeArchive))); }
          catch { batchError = "人生档案目前只在这一页保留。可从「历史」下载到文件。"; }
        }
      }
      archived = current;
    }
  }
  function checkpoint(): void {
    rememberEnding();
    if (cache === "ready" && (!formal || stamp!==currentStamp())) void writeCurrent();
  }
  function canRecover(): boolean {
    return !fault && (cache === "imported" || cache === "failed");
  }
  return {
    get game() { return game; }, get busy() { return busy; }, get ended() { return current.ended; }, formal,
    interact, activate() { automatic = true; },
    observe: () => observeWorld(current, life()),
    notebook: () => book(),
    town: () => formal ? townDirectory(current,life()) : Object.entries(life().places).filter(([id]) => life().edges.some(e => e.to === id))
      .map(([, p]) => ({label:p.label,lines:""})),
    archives: () => { rememberEnding(); return archives.slice(); },
    archiveFile: (a:HistoryArchive) => encodeArchive(a),
    get notice() {
      return fault || (cache==="protected" && cacheReason
        ? "运行缓存无法读取："+cacheReason+"。原缓存已保留，请读取可用的手动存档。"
        : cacheNotices[cache]) || batchError;
    },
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
      if (game && (command.type === "say" || command.type === "intervene")) throw new Error("请使用澪的交流或神权入口。");
      try {
        const result = perform(current, life(), command);
        if (result.accepted) checkpoint();
        return result;
      } catch (error) {
        if (error instanceof SimulationAdvanceError) { fault = "世界已暂停，请保存进度或读取其他存档。"; throw new Error(fault); }
        throw error;
      }
    },
    save() { tick(); return writeManualSave(current.snapshot()); },
    load(source: string) {
      if (busy) throw new Error("请等待当前操作结束后读档。");
      const loaded = world.restore(readManualSave(source));
      rememberEnding();
      game?.close(); current = loaded; game = definition && mioPlayer(current,definition);
      stamp="";
      clock = new OnlineSession(current,monotonic()); book = notebookReader(current,life());
      automatic = false; checkedRevision = -1; batchError = "";
      fault = "";
      if (cache === "protected") cache = "imported";
      checkpoint();
    },
  };
}
export type PlayerRuntime = ReturnType<typeof playerRuntime>;
