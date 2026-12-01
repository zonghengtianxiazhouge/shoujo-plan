import type { OfflineAdvance } from "../core/clock.ts";
import { SimulationEngine } from "../core/engine.ts";
import type { SimulationInput } from "../core/input.ts";
import { applyInput } from "../core/input.ts";
import { addTime, integer } from "../core/json.ts";
import type { SimulationRegistry } from "../core/registry.ts";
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

  pulse(monotonicMs: number): void {
    const delta = integer(monotonicMs, "在线计时", this.#anchorMs) - this.#anchorMs;
    this.#anchorMs = monotonicMs;
    this.engine.advanceOnline(delta);
  }

  change(monotonicMs: number, input: OnlineChange): void {
    this.pulse(monotonicMs);
    applyInput(this.engine, input);
  }
}

export function resumeCached(registry: SimulationRegistry, cache: RuntimeCache, wallMs: number): {
  engine: SimulationEngine;
  advance: OfflineAdvance;
} {
  const engine = new SimulationEngine(registry, cache.snapshot);
  const elapsedMs = Math.max(0, integer(wallMs, "设备时间") - cache.checkpointWallMs);
  return { engine, advance: engine.catchUp(elapsedMs) };
}
