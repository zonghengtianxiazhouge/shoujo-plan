import type { SimulationEngine } from "../core/engine.ts";
import type { LifeConfig } from "../life/types.ts";
import { activities, sharedWords } from "./catalog.ts";
import { isPrivateAction, shortActivity } from "./activity-labels.ts";
import { SHARED } from "./interactions.ts";
import type { Moment, Notebook } from "./types.ts";
import { isTownLife } from "./town.ts";

// Consume only committed, public actions and words. Never format an arbitrary log payload.
export function notebookReader(engine: SimulationEngine, life: LifeConfig) {
  let cursor = 0;
  const formal = isTownLife(life);
  const memories: Moment[] = [], history: Moment[] = [];
  const lead = Object.keys(life.actors).find(id => life.actors[id]!.role === "protagonist");
  return (): Notebook => {
    for (const { id, atMs: at, kind, payload: p } of engine.historyTail(engine.historySize - cursor)) {
      const words = id === SHARED && kind === "behavior" ? sharedWords(p) : undefined;
      if (words) {
        const moment = { at, text: `${formal ? "澪" : "她"}对你说：「${words}」` };
        memories.push(moment);
        history.push(moment);
      }
      if (id !== "life.action" || kind !== "note" || !p || typeof p !== "object" || Array.isArray(p) ||
        p.actor !== lead || p.phase !== "start" && p.phase !== "resume" || typeof p.action !== "string" ||
        !Object.hasOwn(life.actions, p.action) || typeof p.place !== "string" || !Object.hasOwn(life.places, p.place)) continue;
      const place = life.places[p.place]!.label;
      if (formal) {
        if (isPrivateAction(p.action)) continue;
        const action = shortActivity(p.action,life.actions[p.action]!.label);
        const where = p.place === "room" ? "家" : place;
        const text = p.action === life.travelAction ? `澪从${where}出发。`
          : p.action === "divine-chat" ? "澪回应了你的话。"
          : `澪在${where}${p.phase === "resume" ? "继续" : ""}${action.replace(/^在天台/,"")}。`;
        history.push({at,text});
        continue;
      }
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
