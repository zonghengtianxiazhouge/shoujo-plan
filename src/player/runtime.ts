import { initialVirtualTime, OnlineSession, reserveOfflineTarget, resumeCached } from "../app/session.ts";
import { advanceByDay } from "../adapters/offline-simulation.ts";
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
  formal = false, archiveStore?: RuntimeCacheStore, wallClock: () => number = Date.now) {
  const startMs = initialVirtualTime(wall.valueOf(), -wall.getTimezoneOffset());
  const town = formal ? officialTown() : undefined;
  const definition = town ?? (campusPreview ? undefined : createDivineInteraction(mioWorldConfig()));
  const world = town ? { ...town, life:town.config.life } : definition ? { life:definition.config.life, registry:definition.registry, restore:definition.restore,
    start:() => startInteractionWorld(definition.registry,{seed:19,startMs}) } : campusWorld(startMs);
  let engine: ReturnType<typeof world.start> | undefined, fault = "", cacheReason = "";
  let cache: keyof typeof cacheNotices = store ? "ready" : "unavailable";
  let offlineMode: "program" | "model" = "program", offlineTarget: number | undefined;
  if (store) {
    try {
      const source = store.read();
      if (source !== null) {
        const saved = readRuntimeCache(source);
        if (definition) {
          engine = world.restore(saved.snapshot);
          offlineMode = formal ? saved.offline?.mode ?? "program" : "program";
          const target = reserveOfflineTarget(engine,Math.max(0,wall.valueOf() - saved.checkpointWallMs),saved.offline?.targetMs);
          if (!engine.ended && (target > engine.nowMs || saved.offline?.targetMs !== undefined)) offlineTarget = target;
        } else {
          const resumed = resumeCached(world.registry,saved,wall.valueOf(),world.restore);
          engine = resumed.engine;
          if (resumed.status === "interrupted") {
            cache = "protected";
            fault = "离线恢复停在最后成功的一刻。原缓存已保留，请在设置中导出或读入存档。";
          }
        }
      }
    } catch (error) {
      cache = "protected";
      if (error instanceof TownSaveError) cacheReason=error.message;
    }
  }
  const restored = !!engine;
  let current = engine ?? world.start();
  function bindGame() {
    const bound = current;
    return definition && mioPlayer(bound,definition,connected => {
      if (bound !== current || closed) return;
      offlineMode = connected ? "model" : "program";
      waitingForModel = false;
      automatic = true;
      checkedRevision = -1;
      checkpoint();
      void continueOffline();
    });
  }
  let game = bindGame();
  if (restored) game?.deferOfflineThrough(current.nowMs);
  const life = () => game?.life() ?? world.life;
  let clock = new OnlineSession(current, monotonic()), book = notebookReader(current, life());
  let archives: HistoryArchive[] = [], archived: typeof current | undefined;
  if (archiveStore) {
    try { archives = (JSON.parse(archiveStore.read() ?? "[]") as string[]).map(readArchive); }
    catch { archiveStore = undefined; }
  }
  let busy = false, batchError = "", automatic = true, checkedRevision = -1, closed = false;
  let waitingForModel = false, suspendedAt: number | undefined;
  let offlineWork: Promise<void> | undefined, offlineController: AbortController | undefined;
  let interactionDone: Promise<void> | undefined;
  async function interact<T>(run: (active: NonNullable<typeof game>) => Promise<T> | T, configuring = false): Promise<T> {
    if (current.ended) throw new Error("这一段人生已结束。你可以读档，或回看人生档案。");
    if (closed || fault || !game || busy || offlineTarget !== undefined && !(configuring && waitingForModel))
      throw new Error(fault || (waitingForModel ? "请先选择如何继续离线补算。" : "请等待当前操作结束。"));
    busy = true;
    let finish!: () => void;
    interactionDone = new Promise<void>(resolve => {finish=resolve;});
    const active = game;
    try { return await run(game); }
    catch (error) {
      if (error instanceof SimulationAdvanceError) fault = "世界停在最后成功的一刻，可导出进度或读档。";
      throw error;
    } finally {
      active.idle();
      busy = false;
      interactionDone = undefined; finish();
      if (active === game && !closed) { checkpoint(); void continueOffline(); }
    }
  }
  function tick(): void {
    if (closed || fault || suspendedAt !== undefined) return;
    if (offlineTarget !== undefined) {
      if (!waitingForModel) void continueOffline();
      return;
    }
    if (game?.advancing) { clock = new OnlineSession(current,monotonic()); return; }
    try {
      clock.pulse(monotonic());
      if (!busy && automatic && game && (offlineMode === "program" || game.models.ordinary) && checkedRevision !== current.historySize) {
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
  function currentStamp() { return [current.nowMs,current.historySize,current.paused,current.rate("online"),current.rate("offline"),offlineMode,offlineTarget].join(":"); }
  function writeCurrent(): boolean | Promise<boolean> {
    if (!store || fault) return false;
    const generation=++saveGeneration, target=currentStamp();
    const result=(ok:boolean)=>{
      if(generation===saveGeneration) { cache=ok?"ready":"failed"; if(!ok)stamp=""; }
      return ok;
    };
    try {
      stamp=target;
      const job=store.write(writeRuntimeCache({checkpointWallMs:suspendedAt ?? wallClock(), snapshot:current.snapshot(),
        ...(game ? {offline:{mode:offlineMode,...(offlineTarget === undefined ? {} : {targetMs:offlineTarget})}} : {})}));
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
  function checkpoint(force = false): void {
    if (closed) return;
    rememberEnding();
    if (cache === "ready" && (force || !formal || stamp!==currentStamp())) void writeCurrent();
  }
  function stopOffline() {
    if (offlineController) { offlineController.abort(); game?.interruptOffline(); }
    offlineWork = undefined; offlineController = undefined;
  }
  function continueOffline(): Promise<void> {
    if (offlineWork) return offlineWork;
    if (closed || fault || suspendedAt !== undefined || offlineTarget === undefined || !game) return Promise.resolve();
    if (interactionDone) return interactionDone.then(continueOffline);
    const controller = new AbortController(), active = game, target = offlineTarget;
    offlineController = controller;
    waitingForModel = false;
    const unavailable = new Set<string>();
    const work = advanceByDay(current,target,{signal:controller.signal,
      ...(offlineMode === "model" ? {checkpoint, resumeCurrentDay:true, settleDay:async (midnight: number) => {
        if (!active.pendingDay(midnight)) return;
        if (!active.models.ordinary) { waitingForModel = true; return false as const; }
        if (await active.settleOfflineDay(midnight,unavailable) === "unavailable" && !controller.signal.aborted) {
          batchError = "日结服务暂不可用，已继续推进。未生成的日记可在交流页重试。";
        }
      }} : {})
    }).then(result => {
      if (controller.signal.aborted || result !== "complete") return;
      active.deferOfflineThrough(current.nowMs);
      offlineTarget = undefined;
      checkedRevision = -1;
      clock = new OnlineSession(current,monotonic());
      checkpoint();
    }).catch(() => {
      if (!controller.signal.aborted) {
        fault = "离线恢复停在最后成功的一刻。可导出当前进度或读取手动存档。";
        if (cache === "ready") cache = "protected";
      }
    }).finally(() => {
      if (offlineController === controller) { offlineWork = undefined; offlineController = undefined; }
    });
    offlineWork = work;
    return work;
  }
  function suspend() {
    if (closed || suspendedAt !== undefined) return;
    if (!fault && offlineTarget === undefined && !game?.advancing) clock.pulse(monotonic());
    suspendedAt = wallClock();
    stopOffline();
    checkpoint(!current.paused && !current.ended && current.rate("offline") > 0);
  }
  function resume() {
    if (closed || suspendedAt === undefined) return continueOffline();
    const elapsed = Math.max(0,wallClock() - suspendedAt);
    suspendedAt = undefined;
    clock = new OnlineSession(current,monotonic());
    if (!fault && !current.ended && game) {
      const target = reserveOfflineTarget(current,elapsed,offlineTarget);
      if (target > current.nowMs || offlineTarget !== undefined) offlineTarget = target;
    }
    checkpoint(elapsed > 0 && !current.paused && !current.ended && current.rate("offline") > 0);
    return continueOffline();
  }
  function canRecover(): boolean {
    return !fault && (cache === "imported" || cache === "failed");
  }
  void continueOffline();
  return {
    get game() { return game; }, get busy() { return busy || !!offlineWork && !waitingForModel; }, get ended() { return current.ended; }, formal,
    interact, activate() { automatic = true; },
    get waitingForModel() { return waitingForModel; },
    get catchingUp() { return offlineTarget !== undefined; },
    suspend, resume, continueOffline,
    async useProgramOffline() {
      if (!waitingForModel) return;
      stopOffline();
      offlineMode = "program"; waitingForModel = false;
      checkpoint();
      await continueOffline();
    },
    close() {
      if (closed) return;
      suspend(); closed = true; game?.close();
    },
    observe: () => observeWorld(current, life()),
    notebook: () => book(),
    town: () => formal ? townDirectory(current,life()) : Object.entries(life().places).filter(([id]) => life().edges.some(e => e.to === id))
      .map(([, p]) => ({label:p.label,lines:""})),
    archives: () => { rememberEnding(); return archives.slice(); },
    archiveFile: (a:HistoryArchive) => encodeArchive(a),
    get notice() {
      return fault || (cache==="protected" && cacheReason
        ? "运行缓存无法读取："+cacheReason+"。原缓存已保留，请读取可用的手动存档。"
        : cacheNotices[cache]) || (waitingForModel ? "虚拟零点的日结仍待处理。连接交流与日记模型，或改用纯程序继续。" :
          offlineTarget !== undefined ? "正在按虚拟日期补算离线生活。" : batchError);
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
      if (closed || offlineTarget !== undefined) throw new Error("请先完成离线补算。");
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
      stopOffline();
      game?.close(); current = loaded; game = bindGame();
      game?.deferOfflineThrough(current.nowMs);
      offlineTarget = undefined; offlineMode = "program"; waitingForModel = false;
      stamp="";
      clock = new OnlineSession(current,monotonic()); book = notebookReader(current,life());
      // The imported history remains deferred, but new online days must settle normally.
      automatic = true; checkedRevision = -1; batchError = "";
      fault = "";
      if (cache === "protected") cache = "imported";
      checkpoint();
    },
  };
}
export type PlayerRuntime = ReturnType<typeof playerRuntime>;
