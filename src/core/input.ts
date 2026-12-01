import type { SimulationEngine } from "./engine.ts";
import type { ClockChannel } from "./clock.ts";
import type { Json } from "./json.ts";

export type SimulationInput =
  | { readonly type: "online"; readonly elapsedMs: number }
  | { readonly type: "offline"; readonly elapsedMs: number }
  | { readonly type: "virtual"; readonly elapsedMs: number }
  | { readonly type: "rate"; readonly channel: ClockChannel; readonly rate: number }
  | { readonly type: "pause"; readonly paused: boolean }
  | { readonly type: "schedule"; readonly atMs: number; readonly id: string; readonly payload: Json }
  | { readonly type: "behavior"; readonly id: string; readonly payload: Json };

export function applyInput(engine: SimulationEngine, input: SimulationInput): void {
  switch (input.type) {
    case "online": engine.advanceOnline(input.elapsedMs); break;
    case "offline": engine.catchUp(input.elapsedMs); break;
    case "virtual": engine.advanceVirtual(input.elapsedMs); break;
    case "rate": engine.setRate(input.channel, input.rate); break;
    case "pause": engine.setPaused(input.paused); break;
    case "schedule": engine.scheduleAt(input.atMs, input.id, input.payload); break;
    case "behavior": engine.runBehavior(input.id, input.payload); break;
  }
}
