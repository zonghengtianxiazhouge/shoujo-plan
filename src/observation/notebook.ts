import type { SimulationEngine } from "../core/engine.ts";
import type { LifeConfig } from "../life/types.ts";
import { activities, shareable } from "./catalog.ts";
import { SHARED } from "./interactions.ts";
import type { Moment, Notebook } from "./types.ts";

// Consume only committed, public actions and words. Never format an arbitrary log payload.
export function notebookReader(engine: SimulationEngine, life: LifeConfig) {
  let cursor = 0;
  const memories: Moment[] = [], history: Moment[] = [];
  const lead = Object.keys(life.actors).find(id => life.actors[id]!.role === "protagonist");
  return (): Notebook => {
    for (const { id, atMs: at, kind, payload: p } of engine.historyTail(engine.historySize - cursor)) {
      if (id === SHARED && kind === "behavior" && typeof p === "string" && Object.hasOwn(shareable, p)) {
        const moment = { at, text: `她对你说：「${shareable[p]}」` };
        memories.push(moment);
        history.push(moment);
      }
      if (id !== "life.action" || kind !== "note" || !p || typeof p !== "object" || Array.isArray(p) ||
        p.actor !== lead || p.phase !== "start" && p.phase !== "resume" || typeof p.action !== "string" ||
        !Object.hasOwn(life.actions, p.action) || typeof p.place !== "string" || !Object.hasOwn(life.places, p.place)) continue;
      const place = life.places[p.place]!.label;
      const action = activities[p.action]?.label ?? life.actions[p.action]!.label;
      history.push({ at, text: p.action === life.travelAction ? `她从${place}出发，走上小路。` :
        p.action === "divine-chat" ? "她回应了你的话。" : `她在${place}${p.phase === "resume" ? "继续" : "开始"}${action}。` });
    }
    cursor = engine.historySize;
    // This is a reading window; the save retains the entire original timeline.
    history.splice(0, Math.max(0, history.length - 30));
    return { memories: memories.slice().reverse(), history: history.slice().reverse() };
  };
}
