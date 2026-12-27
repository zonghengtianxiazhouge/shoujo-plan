import { lifeDefaults } from "./life-defaults.ts";
import type { Actor, LifeConfig, Metrics, Weekly } from "../life/types.ts";

const weekday = [1, 2, 3, 4, 5];
const lesson: Weekly = {
  id: "lesson", days: weekday, start: 9 * 60, window: 45, lead: 32, action: "study",
  place: "classroom", weight: 58, important: true, context: "class-time", misses: { mood: { ease: -4 } },
};
const person = (label: string, role: Actor["role"], traits: Metrics, weekly: Weekly[]): Actor => ({
  label, role, traits, weekly, place: "room",
  attributes: { satiety: 82, water: 83, energy: 80, knowledge: 10 },
  resources: { coins: 25, portions: 4, pages: 0 },
  mood: { lasting: { ease: 52, joy: 49 }, immediate: { ease: 55, joy: 52 } },
  income: { coins: 12 },
});

export const lifeLab: LifeConfig = /* @__PURE__ */ buildLab();
function buildLab():LifeConfig {
  const base=lifeDefaults();
  return {
    id: "life-lab.v1",
    actors: {
      lead: person("测试主角", "protagonist", { ease: 48, joy: 55, trust: 21, hobby: 10 }, [lesson]),
      friend: person("测试同学", "core", { ease: 55, joy: 48, trust: 17, hobby: 6 }, [
        { ...lesson, id: "practice", start: 17 * 60, window: 40, weight: 49, important: false, context: "class-time" },
      ]),
    },
    ordinary: {
      clerk: { label: "商店值班员", shifts: [{ days: [0, 1, 2, 3, 4, 5, 6], opens: [7 * 60, 22 * 60], place: "shop" }] },
    },
    places: {
      home: { label: "住处" },
      room: { label: "住处 · 起居室", parent: "home", facilities: ["bed", "table"] },
      street: { label: "路口" },
      school: { label: "测试学校", opens: [7 * 60, 21 * 60] },
      classroom: { label: "测试学校 · 教室", parent: "school", facilities: ["desk", "table"] },
      shop: { label: "小商店", opens: [7 * 60, 22 * 60], facilities: ["counter"] },
    },
    edges: [
      { from: "room", to: "street", minutes: 6 }, { from: "street", to: "room", minutes: 6 },
      { from: "street", to: "classroom", minutes: 12 }, { from: "classroom", to: "street", minutes: 12 },
      { from: "street", to: "shop", minutes: 8 }, { from: "shop", to: "street", minutes: 8 },
    ],
    ...base,
    states: {
      "class-time": { label: "上课情境" },
      rain: { label: "遇到阵雨", minutes: 50 },
      rattled: { label: "受了点惊吓", minutes: 45 },
    },
    fallbackMin: 60,
    inventoryCaps: { coins: 150, portions: 12, pages: 200 },
    inertia: { base: 8, recent: 12, progress: 4, resume: 25, npcYield: 50, travelPerMinute: .42 },
    experience: { study: { ease: .08 }, read: { joy: .055 }, "divine-chat": { ease: .12 }, "friend-talk": { joy: .14 } },
    actions: {
      walk: base.actions.walk!,
      eat: {
        label: "吃一份主餐", minutes: 26, channels: ["body", "hands"], tags: ["awake"], facility: "table", intensity: .12,
        interrupt: { minMinutes: 6, commitment: 35 },
        auto: { need: "hunger", minimum: 45 },
        phases: [{ at: .45, resources: { portions: -1 }, attributes: { satiety: 33 } }, { at: 1, attributes: { satiety: 16 }, mood: { ease: 4 } }],
      },
      drink: base.actions.drink!,
      sleep: base.actions.sleep!,
      study: {
        label: "在教室学习", minutes: 55, channels: ["body", "attention"], tags: ["awake"], facility: "desk", intensity: .45,
        interrupt: { resume: true, minMinutes: 1, expiresMin: 120 },
        phases: [{ at: .5, attributes: { knowledge: .65 } }, { at: 1, attributes: { knowledge: .85 }, mood: { ease: -2 } }],
      },
      read: {
        label: "看闲书", minutes: 95, channels: ["body", "attention"], tags: ["awake"], facility: "bed", intensity: .08,
        interrupt: { resume: true, expiresMin: 150 }, auto: { base: 0, trait: "hobby", minimum: 1, localOnly: true },
        phases: [{ at: .54, resources: { pages: 1 }, mood: { joy: 2 } }, { at: 1, resources: { pages: 1 } }],
      },
      shop: {
        label: "买四份口粮", minutes: 8, channels: ["body", "attention", "hands"], tags: ["awake"], intensity: .3,
        place: "shop", exact: true, facility: "counter", present: "clerk", interrupt: false,
        auto: { resourceBelow: { key: "portions", value: 4, weight: 13 }, minimum: 20 },
        phases: [{ at: 1, resources: { coins: -9, portions: 4 } }],
      },
      "divine-chat": {
        label: "回应神明（固定文本）", minutes: 7, channels: ["speech"], tags: ["awake"], interrupt: { minMinutes: 3 },
        phases: [{ at: 1, mood: { ease: 6, joy: 3 } }],
      },
      "friend-talk": {
        label: "停下来和主角聊几句", minutes: 9, channels: ["attention", "speech"], tags: ["awake"],
        interrupt: { minMinutes: 2 }, phases: [{ at: 1, mood: { joy: 6 } }],
      },
      steady: {
        label: "停下来缓一下", minutes: 13, channels: ["body", "attention"], tags: ["awake"],
        interrupt: { minMinutes: 5 }, phases: [{ at: 1, mood: { ease: 7 } }],
      },
      idle: base.actions.idle!,
    },
    opportunities: {
      hello: { label: "神明：今天过得怎样？", action: "divine-chat", bonus: 8, trait: "trust" },
      demand: { label: "神明：立刻放下手里的事", action: "divine-chat", bonus: -70, trait: "trust" },
      rain: { label: "阵雨经过", bonus: 0, state: "rain", mood: { ease: -2 } },
      alarm: { label: "窗外突然一声响", action: "steady", bonus: 145, state: "rattled", mood: { ease: -13 } },
      visit: { label: "主角来找同学聊天", action: "friend-talk", bonus: 25, proposer: "lead" },
    },
    encounters: [{ minute: 15 * 60 + 28, chance: .36, actor: "lead", opportunity: "rain" }],
  };
}
