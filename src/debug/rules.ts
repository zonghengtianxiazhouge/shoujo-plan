import { addTime } from "../core/json.ts";
import { nextVirtualMidnight } from "../core/clock.ts";
import { SimulationEngine } from "../core/engine.ts";
import { SimulationRegistry } from "../core/registry.ts";

export const DEBUG_SEED = 20261201;
export const COUNTER = "debug.counter";
export const LAST_DRAW = "debug.last-draw";
export const TEST_EVENT = "debug.tick";
export const ENQUEUE_TEST = "debug.enqueue";
export const DEBUG_DAY = "debug.day-boundary";

export function createDebugRegistry(): SimulationRegistry {
  const registry = new SimulationRegistry("debug.v1");
  registry.registerSystem({
    id: "debug",
    register(definitions) {
      definitions.registerAttribute({
        id: COUNTER, initial: 0,
        accepts: (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0,
      });
      definitions.registerAttribute({
        id: LAST_DRAW, initial: null,
        accepts: (value) => value === null ||
          (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 100),
      });
      definitions.registerBehavior({
        id: ENQUEUE_TEST,
        run(ctx, input) {
          ctx.scheduleAt(addTime(ctx.nowMs, 1000), TEST_EVENT, input);
        },
      });
      definitions.registerEvent({
        id: TEST_EVENT,
        handle(ctx) {
          ctx.setAttribute(COUNTER, (ctx.getAttribute(COUNTER) as number) + 1);
          const draw = Math.floor(ctx.random() * 100);
          ctx.setAttribute(LAST_DRAW, draw);
          ctx.note("debug.draw", draw);
        },
      });
      definitions.registerEvent({
        id: DEBUG_DAY,
        handle(ctx) {
          ctx.scheduleAt(nextVirtualMidnight(ctx.nowMs), DEBUG_DAY, null);
        },
      });
    },
  });
  return registry;
}

export function startDebugWorld(registry: SimulationRegistry, startMs: number): SimulationEngine {
  const engine = new SimulationEngine(registry, { seed: DEBUG_SEED, startMs });
  engine.scheduleAt(nextVirtualMidnight(startMs), DEBUG_DAY, null);
  return engine;
}
