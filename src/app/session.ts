import { OFFLINE_LIMIT_MS } from "../core/clock.ts";
import type { OfflineAdvance } from "../core/clock.ts";
import { SimulationAdvanceError, SimulationEngine } from "../core/engine.ts";
import type { SimulationInput } from "../core/input.ts";
import { applyInput } from "../core/input.ts";
import { addTime, integer } from "../core/json.ts";
import type { SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { RuntimeCache } from "../storage/schemas.ts";

type OnlineChange = Extract<SimulationInput, { type: "rate" | "pause" }>;

// 把首次的本地墙钟记入虚拟日历，此后不再读取现实日期或时区来对齐它。
export function initialVirtualTime(wallMs: number, utcOffsetMinutes: number): number {
  return addTime(wallMs, utcOffsetMinutes * 60_000);
}

export class OnlineSession {
  readonly engine: SimulationEngine;
  #anchorMs: number;

  constructor(engine: SimulationEngine, monotonicMs: number) {
    this.engine = engine;
    this.#anchorMs = integer(monotonicMs, "在线计时起点");
  }

  elapsed(monotonicMs: number): number {
    const now = integer(monotonicMs, "在线计时");
    if (now <= this.#anchorMs) return 0;
    const delta = now - this.#anchorMs;
    this.#anchorMs = now;
    return delta;
  }

  pulse(monotonicMs: number): void {
    const delta = this.elapsed(monotonicMs);
    if(delta) this.engine.advanceOnline(delta);
  }

  change(monotonicMs: number, input: OnlineChange): void {
    this.pulse(monotonicMs);
    applyInput(this.engine, input);
  }
}

export type CacheResume =
  | { status: "restored"; engine: SimulationEngine; advance: OfflineAdvance }
  | { status: "interrupted"; engine: SimulationEngine; error: SimulationAdvanceError };

/** Only new wall time is converted. A persisted target already includes its fractional clock accounting. */
function offlineReservation(engine: SimulationEngine, elapsedMs: number, priorTarget = engine.nowMs) {
  const remaining = integer(priorTarget - engine.nowMs,"已保留的离线时间",0,OFFLINE_LIMIT_MS);
  const credit = engine.reserveOffline(elapsedMs,OFFLINE_LIMIT_MS - remaining);
  return {targetMs:addTime(priorTarget,credit.advancedMs), capped:credit.capped};
}
export function reserveOfflineTarget(engine: SimulationEngine, elapsedMs: number, priorTarget?: number): number {
  return offlineReservation(engine,elapsedMs,priorTarget).targetMs;
}

export function resumeCached(registry: SimulationRegistry, cache: RuntimeCache, wallMs: number,
  restore = (snapshot: EngineSnapshot) => new SimulationEngine(registry, snapshot)): CacheResume {
  const engine = restore(cache.snapshot);
  const elapsedMs = Math.max(0, integer(wallMs, "设备时间") - cache.checkpointWallMs);
  try {
    if (cache.offline?.targetMs === undefined) return { status: "restored", engine, advance: engine.catchUp(elapsedMs) };
    const before = engine.nowMs;
    const { targetMs, capped } = offlineReservation(engine,elapsedMs,cache.offline.targetMs);
    if (targetMs > before) engine.advanceVirtual(targetMs - before);
    return {status:"restored", engine, advance:{advancedMs:engine.nowMs - before, capped}};
  } catch (error) {
    if (!(error instanceof SimulationAdvanceError)) throw error;
    return { status: "interrupted", engine, error };
  }
}
