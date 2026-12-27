import type { LifeConfig } from "../life/types.ts";

// Every world owns its rates and actions. Do not clone an entire scenario to obtain them.
export function lifeDefaults(): Pick<LifeConfig,"attributes"|"travelAction"|"waitAction"|"comfortWeights"|"actions"> {
  return {
    attributes: {
      rates: {
        satiety: { perHour: -4.35, perIntensity: -1.45 },
        water: { perHour: -8.2, perIntensity: -2.7 },
        energy: { perHour: -4.8, perIntensity: -1.9 },
        knowledge: { perHour: 0, perIntensity: 0 },
      },
      needs: {
        hunger: { attribute: "satiety", threshold: 51, urgent: 22, retryMin: 64, curve: [[0, 140], [22, 100], [51, 47], [57, 0], [100, 0]] },
        thirst: { attribute: "water", threshold: 57, urgent: 23, retryMin: 48, curve: [[0, 150], [23, 100], [57, 49], [62, 0], [100, 0]] },
        sleep: { attribute: "energy", threshold: 46, urgent: 19, retryMin: 72, curve: [[0, 150], [19, 100], [46, 48], [55, 0], [100, 0]] },
      },
      mood: {
        ease: { base: 53, lastingWeight: .65, traitWeight: .24, halfLifeHours: 2.2 },
        joy: { base: 52, lastingWeight: .55, traitWeight: .3, halfLifeHours: 1.6 },
      },
    },
    travelAction: "walk", waitAction: "idle",
    comfortWeights: { satiety: 1, water: 1, energy: 1 },
    actions: {
      walk: { label: "步行", minutes: 1, channels: ["body"], tags: ["awake", "walking"], intensity: 1, interrupt: false },
      drink: {
        label: "喝水", minutes: 3, channels: ["hands"], tags: ["awake"], excludes: ["walking"], interrupt: false,
        auto: { need: "thirst", minimum: 48 },
        phases: [{ at: 1, attributes: { water: 44 } }],
      },
      sleep: {
        label: "睡一觉", minutes: 420, channels: ["body", "attention", "hands"], tags: ["sleep"], excludes: ["awake"], facility: "bed",
        rates: { satiety: 2.1, water: 5.0, energy: 19 }, interrupt: { minMinutes: 120, commitment: 65 },
        auto: { need: "sleep", minimum: 43, restTime: { dayStartMinute: 7 * 60, nightStartMinute: 20 * 60, dayPenalty: 75 } },
        phases: [{ at: 1, mood: { ease: 4 } }],
      },
      idle: { label: "短暂放空", minutes: 110, channels: ["body"], intensity: 0, auto: { base: 0 } },
    },
  };
}
