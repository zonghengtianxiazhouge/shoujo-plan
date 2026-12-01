import { applyInput } from "../core/input.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { SimulationRegistry } from "../core/registry.ts";
import { lifeView, sendLifeInput } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import { knownBy } from "../story/ledger.ts";
import { storyView } from "../story/runtime.ts";
import { currentActivity } from "./adapter.ts";
import { shareable } from "./catalog.ts";
import type { Command, Feedback } from "./types.ts";

export const SHARED = "observer.shared";
// Store the claim that was actually spoken, not a link to a growing private notebook.
export function registerSharedMemory(registry: SimulationRegistry): void {
  registry.registerBehavior({ id: SHARED, run(_ctx, claim) {
    if (typeof claim !== "string" || !Object.hasOwn(shareable, claim)) throw new Error("未知的交流内容");
  } });
}
const phrases = {
  hello: ["你好", "嗨", "早上好", "晚上好", "今天过得怎样", "今天过得怎么样", "可以聊聊吗"],
  activity: ["在做什么", "你在做什么", "你在干什么", "在忙什么", "在做什么呢"],
  memory: ["最近记得什么", "你记得什么", "最近有什么事", "有什么想说的吗"],
  demand: ["立刻放下手里的事", "先放下手里的事"],
};
const hint = "这句话还听不懂。可以试试「你好」「在做什么？」或「最近记得什么？」。";
export const samplePowers = ["local-rain"] as const;

export function perform(engine: SimulationEngine, life: LifeConfig, command: Command,
  powers: readonly string[] = samplePowers): Feedback {
  if (command.type === "rate" || command.type === "pause") {
    applyInput(engine, command);
    return { speaker: "观察", text: command.type === "rate" ? "时间倍率已更新。" : command.paused ? "时间停在了这一刻。" : "时间继续流动。", accepted: true };
  }
  const lead = Object.keys(life.actors).find(id => life.actors[id]!.role === "protagonist")!;
  if (command.type === "intervene") {
    if (command.power !== "local-rain" || !powers.includes(command.power)) {
      return { speaker: "神权", text: "这项神权尚未开放。", accepted: false };
    }
    sendLifeInput(engine, { type: "opportunity", id: "rain", actor: lead });
    return { speaker: "神权", text: "她所在的地方落下了阵雨。", accepted: true };
  }
  const words = command.text.trim().replace(/[！!？?。～~]+$/u, "");
  const intent = Object.entries(phrases).find(([, options]) => options.includes(words))?.[0];
  if (!intent) return { speaker: "观察", text: hint, accepted: false };
  const before = engine.historySize;
  const id = intent === "demand" ? "demand" : "hello";
  sendLifeInput(engine, { type: "opportunity", id, actor: lead });
  const result = engine.historyTail(engine.historySize - before).find(e => e.id === "life.opportunity" &&
    e.payload && typeof e.payload === "object" && !Array.isArray(e.payload) && e.payload.actor === lead && e.payload.opportunity === id)?.payload;
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error("交流没有得到结算结果");
  if (result.result !== "accepted") return { speaker: "观察", text: "她没有接话，仍在做自己的事。", accepted: true };
  let text = "嗯，我听着呢。";
  if (intent === "activity") {
    const girl = lifeView(engine, life).people.find(p => p.id === lead)!;
    const primary = currentActivity(girl, life).primary;
    text = primary === "和你说话" ? "这会儿，在听你说话呀。" : `我在${primary}呢。`;
  }
  if (intent === "memory") {
    const claim = knownBy(storyView(engine), lead, engine.nowMs).filter(o => Object.hasOwn(shareable, o.tag)).at(-1);
    if (claim) { engine.runBehavior(SHARED, claim.tag); text = shareable[claim.tag]!; }
    else text = "一时想不出要讲哪件事呢。";
  }
  return { speaker: "少女", text, accepted: true };
}
