import { maxClockRate } from "../core/clock.ts";
import { mioWorldConfig } from "../content/asakura-mio.ts";
import { WebCache } from "../adapters/web-cache.ts";
import { createDivineInteraction, divineInteractionRules } from "../adapters/divine-p4-session.ts";
import type { ClockChannel } from "../core/clock.ts";
import { lifeLab } from "../content/life-lab.ts";
import { campusLife, campusStories } from "../content/story-lab.ts";
import { SimulationAdvanceError, SimulationEngine } from "../core/engine.ts";
import { COUNTER, createDebugRegistry, ENQUEUE_TEST, LAST_DRAW, startDebugWorld } from "../debug/rules.ts";
import { createLifeRegistry, startLifeWorld } from "../life/runtime.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { RuntimeCacheStore } from "../storage/port.ts";
import { readRuntimeCache, writeManualSave, writeRuntimeCache } from "../storage/schemas.ts";
import { onManualImport } from "./manual-import.ts";
import { initialVirtualTime, OnlineSession, resumeCached } from "./session.ts";
import { attachLifePanel } from "./life-panel.ts";
import { attachStoryPanel } from "./story-panel.ts";
import { interactionLife, interactionOptions } from "../content/interaction-lab.ts";
import { createInteractionRegistry, startInteractionWorld, restoreInteractionWorld, upgradeStoryWorld } from "../interaction/runtime.ts";
import { attachInteractionPanel } from "./interaction-panel.ts";
import { createStoryRegistry, restoreStoryWorld, startStoryWorld, upgradeP2 } from "../story/runtime.ts";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const monotonicNow = () => Math.floor(performance.now());
const mode = new URLSearchParams(location.search).get("mode");
const lifeMode = mode !== "p1";
const storyMode = lifeMode && mode !== "p2";
const formal = mode==="mio" ? mioWorldConfig() : undefined;
const interactionMode = mode==="p4" || Boolean(formal);
const divine = mode==="p4" ? createDivineInteraction() : undefined;
const options = formal?.options ?? divine?.options ?? interactionOptions();
const life = formal?.life ?? (interactionMode ? interactionLife() : storyMode ? campusLife() : lifeLab);
const registry = interactionMode ? createInteractionRegistry(life,formal?.stories ?? campusStories(),options) :
  storyMode ? createStoryRegistry(life, campusStories()) : lifeMode ? createLifeRegistry(life) : createDebugRegistry();
if(formal) byId("p4-title").textContent="朝仓澪 · 交流与日记";
const bootTime = new Date();
const startMs = initialVirtualTime(bootTime.valueOf(), -bootTime.getTimezoneOffset());
const start = { startMs, seed: 20261201 };
let session = new OnlineSession(
  interactionMode ? startInteractionWorld(registry,start) :
    storyMode ? startStoryWorld(registry, start) : lifeMode ? startLifeWorld(registry, start) : startDebugWorld(registry, startMs),
  monotonicNow(),
);
let store: RuntimeCacheStore | undefined;
let cacheBlocked = false;
let engineFaulted = false;
let lastHistorySize = -1;
const p4Panel = interactionMode ? attachInteractionPanel(byId("interaction"), life,options,()=>session.engine,withWorld,checkpoint) : null;
const lifePanel = lifeMode && !interactionMode ? attachLifePanel(byId("life"), life, () => session.engine, withWorld, setStatus) : null;
const storyPanel = storyMode && !interactionMode ? attachStoryPanel(byId("story"), life, () => session.engine, withWorld, setStatus, (privateView) => {
  byId("life").hidden = privateView;
  byId("history").hidden = privateView;
  setStatus("");
}) : null;
byId("legacy").hidden = lifeMode;
byId("interaction").hidden = !interactionMode;
byId("p4-link").hidden = interactionMode;
byId("life").hidden = !lifePanel;
byId("story").hidden = !storyPanel;
byId("history").hidden = interactionMode;
byId("link-p3").hidden = Boolean(storyPanel);
byId("link-p2").hidden = lifeMode && !storyMode;
byId("link-p1").hidden = !lifeMode;
if (interactionMode) byId("interaction").after(byId("status"));
else if (storyMode) byId("story-toolbar").after(byId("status"));
else if (lifeMode) byId("life-controls").after(byId("status"));

function setStatus(text: string): void { byId("status").textContent = text; }
function cacheStatus(text: string): void { byId("cache-status").textContent = text; }
function explain(error: unknown): string { return error instanceof Error ? error.message : String(error); }

function time(ms: number): string {
  return new Date(ms).toISOString().replace("T", " ").slice(0, -1);
}

function render(): void {
  const engine = session.engine;
  const clock = byId("virtual-time");
  clock.textContent = time(engine.nowMs);
  clock.dataset.ms = String(engine.nowMs);
  if (lifePanel) lifePanel.render();
  else if (!lifeMode) {
    byId("counter").textContent = String(engine.attribute(COUNTER));
    byId("draw").textContent = String(engine.attribute(LAST_DRAW) ?? "—");
  }
  storyPanel?.render();
  p4Panel?.render();
  if (!interactionMode && lastHistorySize !== engine.historySize) {
    lastHistorySize = engine.historySize;
    byId("log-title").textContent = `日志（共 ${lastHistorySize} 条，显示最近 50 条）`;
    const history = engine.historyTail(50);
    byId("log").textContent = (lifeMode ? history.reverse() : history).map((entry) =>
      `${time(entry.atMs)}  ${entry.kind} ${entry.id} ${JSON.stringify(entry.payload)}`).join("\n") || "暂无记录";
  }
}

function controls(): void {
  for (const channel of ["online", "offline"] as const) {
    byId<HTMLInputElement>(channel).value = String(session.engine.rate(channel));
  }
  byId("pause").textContent = session.engine.paused ? "继续" : "暂停";
  for (const id of ["online", "offline", "pause", "step", "schedule"]) {
    byId<HTMLInputElement | HTMLButtonElement>(id).disabled = engineFaulted;
  }
  lifePanel?.disable(engineFaulted);
  storyPanel?.disable(engineFaulted);
  p4Panel?.disable(engineFaulted);
}

function blockCache(error: unknown): void {
  cacheBlocked = true;
  cacheStatus(`自动缓存不可用：${explain(error)}。手动存档仍可用。`);
  byId("rebuild-cache").hidden = !store;
}

function checkpoint(): void {
  if (!store || cacheBlocked || engineFaulted) return;
  try {
    store.write(writeRuntimeCache({ checkpointWallMs: Date.now(), snapshot: session.engine.snapshot() }));
  } catch (error) {
    blockCache(error);
  }
}

function installSession(engine: SimulationEngine, faulted = false): void {
  const previous = session;
  const previousFault = engineFaulted;
  const show = (active: OnlineSession, stopped: boolean) => {
    session = active;
    engineFaulted = stopped;
    lastHistorySize = -1;
    controls();
    render();
  };
  try {
    show(new OnlineSession(engine, monotonicNow()), faulted);
    p4Panel?.bind();
  } catch (error) {
    show(previous, previousFault);
    throw error;
  }
}

function bootCache(): void {
  try {
    store = new WebCache(window.localStorage, formal ? "shoujo.asakura-campus.runtime.v1" : interactionMode ? "shoujo.interaction-lab.runtime.v1" : storyMode ? "shoujo.story-lab.runtime.v1" :
      lifeMode ? "shoujo.life-lab.runtime.v1" : undefined);
    const data = store.read();
    if (data !== null) {
      const resume = resumeCached(registry, readRuntimeCache(data), Date.now(), restore);
      installSession(resume.engine, resume.status === "interrupted");
      if (resume.status === "interrupted") {
        cacheStatus("已保留离线补算的最后成功进度。模拟已停止，原缓存未覆盖；可以导出当前状态或导入其他手动存档。");
        setStatus(`模拟停止：${explain(resume.error)}`);
        return;
      }
      const { advance } = resume;
      cacheStatus(`已恢复缓存；离线补算 ${advance.advancedMs} 虚拟毫秒${advance.capped ? "（达到 7 日上限）" : ""}。`);
    } else {
      cacheStatus("自动缓存已开启；离线补算从上次缓存算起。");
    }
    checkpoint();
  } catch (error) {
    blockCache(error);
  }
}

function withWorld(action: () => void): void {
  if (engineFaulted) return;
  try {
    session.pulse(monotonicNow());
    action();
    render();
    checkpoint();
  } catch (error) {
    if (error instanceof SimulationAdvanceError) stopEngine(error);
    else setStatus(explain(error));
  }
}

function changeRate(channel: ClockChannel): void {
  const input = byId<HTMLInputElement>(channel);
  withWorld(() => {
    if (!input.checkValidity()) throw new Error(`请输入 0～${maxClockRate[channel]}，最多三位小数。`);
    session.change(monotonicNow(), { type: "rate", channel, rate: input.valueAsNumber });
    setStatus("");
  });
  controls();
}

for (const channel of ["online","offline"] as const) {
  const input = byId<HTMLInputElement>(channel);
  input.max = String(maxClockRate[channel]);
  input.addEventListener("change", () => changeRate(channel));
}
byId("pause").addEventListener("click", () => withWorld(() => {
  session.change(monotonicNow(), { type: "pause", paused: !session.engine.paused });
  controls();
  setStatus("");
}));
byId("step").addEventListener("click", () => withWorld(() => {
  session.engine.advanceVirtual(1000);
  setStatus("已单步推进 1 秒。");
}));
byId("schedule").addEventListener("click", () => withWorld(() => {
  session.engine.runBehavior(ENQUEUE_TEST, null);
  setStatus("已排入测试事件。");
}));
function downloadSnapshot(): void {
  const content = writeManualSave(session.engine.snapshot());
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "少女计划-手动调试存档.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

byId("export").addEventListener("click", () => {
  if (engineFaulted) {
    try { downloadSnapshot(); }
    catch (error) { setStatus(`导出失败：${explain(error)}`); }
    return;
  }
  withWorld(() => {
    downloadSnapshot();
    setStatus("已导出手动存档。");
  });
});
function restore(snapshot: EngineSnapshot): SimulationEngine {
  if (divine && snapshot.world.ruleset === divineInteractionRules) return divine.restore(snapshot);
  if (interactionMode) return restoreInteractionWorld(registry,life,options,snapshot);
  return storyMode ? restoreStoryWorld(registry, life, snapshot) : new SimulationEngine(registry, snapshot);
}
onManualImport(byId<HTMLInputElement>("import"), (snapshot) => {
  const ruleset = snapshot.world.ruleset;
  const upgrading = storyMode && !interactionMode && ruleset === lifeLab.id;
  const fromStory = !formal && interactionMode && ruleset === "story-lab.v1";
  if (ruleset !== registry.id && !upgrading && !fromStory) {
    if (ruleset === "debug.v1") throw new Error("这是 P0/P1 旧档，请打开下方的旧调试台导入。");
    if (ruleset === lifeLab.id) throw new Error("这是 P2 生活存档，请返回 P2 调试台导入。");
    if (ruleset === "story-lab.v1") throw new Error("这是 P3 故事存档，请打开 P3 调试台导入。");
  }
  const engine = fromStory ? upgradeStoryWorld(registry, life, options, snapshot) :
    upgrading ? upgradeP2(snapshot, registry) : restore(snapshot);
  installSession(engine);
  checkpoint();
  if (store && !cacheBlocked) cacheStatus("自动缓存已更新为导入的存档。");
  setStatus(fromStory ? "已导入 P3 故事存档，从当前日期开始整理日记。" :
    upgrading ? "已从这一刻开启 P3，旧生活历史已保留。" : "已导入手动存档。");
}, (error) => setStatus(`导入失败：${explain(error)}`));
byId("rebuild-cache").addEventListener("click", () => withWorld(() => {
  cacheBlocked = false;
  byId("rebuild-cache").hidden = true;
  cacheStatus("自动缓存已重建。");
}));

function tick(save = false): void {
  if (engineFaulted) return;
  try {
    const previousTime = session.engine.nowMs;
    session.pulse(monotonicNow());
    if (session.engine.nowMs !== previousTime) render();
    if (save) checkpoint();
  } catch (error) {
    stopEngine(error);
  }
}

function stopEngine(error: unknown): void {
  engineFaulted = true;
  controls();
  render();
  setStatus(`模拟停止：${explain(error)}`);
}

p4Panel?.bind();
controls();
render();
bootCache();
setInterval(() => tick(), 100);
setInterval(() => tick(true), 5000);
window.addEventListener("pagehide", () => tick(true));
