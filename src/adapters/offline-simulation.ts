import { DAY_MS } from "../core/clock.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { integer, MAX_TIME_MS } from "../core/json.ts";

type DailySteps = {
  /** Returning false leaves the world at this boundary for a connection or an explicit program-only continuation. */
  settleDay?: (midnightMs: number) => void | false | "unavailable" | Promise<void | false | "unavailable">;
  /** A live or restored world can already have an unfinished job from the current day's midnight. */
  resumeCurrentDay?: boolean;
  checkpoint?: () => void;
  signal?: AbortSignal;
  // Only an explicitly connected Aoniwa life has short, in-person opportunities.
  socialStep?: () => Promise<void>;
};

/** Includes events at midnight before settling that day's work. The absolute target can be resumed
 * from a checkpoint at a boundary, including the final midnight when its work is still pending. */
export async function advanceByDay(engine: SimulationEngine, targetMs: number, steps: DailySteps = {}) {
  integer(targetMs, "逐日推进目标", engine.nowMs, MAX_TIME_MS);
  if (!steps.signal?.aborted) engine.advanceVirtual(0);
  let first = true;
  for (;;) {
    if (steps.signal?.aborted) return "canceled";
    if (engine.ended) return "complete";
    const midnight = engine.nowMs - engine.nowMs % DAY_MS;
    if ((engine.nowMs === midnight || first && steps.resumeCurrentDay) && steps.settleDay) {
      steps.checkpoint?.();
      const settled = await steps.settleDay(midnight);
      if (steps.signal?.aborted) return "canceled";
      if (settled === false) return "waiting";
      steps.checkpoint?.();
    }
    first = false;
    if (engine.nowMs === targetMs) return "complete";
    const untilMidnight = DAY_MS - engine.nowMs % DAY_MS;
    if(steps.socialStep){
      await steps.socialStep();
      if(steps.signal?.aborted)return "canceled";
    }
    engine.advanceVirtual(Math.min(targetMs - engine.nowMs,untilMidnight,steps.socialStep?60_000:Infinity));
  }
}
