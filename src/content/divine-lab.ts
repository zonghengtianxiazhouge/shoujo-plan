import { campusLife } from "./story-lab.ts";
import { defaultPolicy } from "../divine/protocol.ts";
import type { DivineConfig } from "../divine/runtime.ts";
import type { Json } from "../core/json.ts";

export const studyPower = "extension.study";
// Offline fixture only. No progression thresholds or production character/town content.
export function divineLab(): DivineConfig {
  const policy = defaultPolicy();
  policy.stages["fixture-study"] = [studyPower];
  policy.extensions.attributes[studyPower] = { actor: "lead", key: "knowledge" };
  return { life: { ...campusLife(), id: "divine-lab.v1" }, policy,
    publicNames: ["临时活动室", "制作书签", "自制书签"],
    opportunities: { willingness: { lead: { base: 12, threshold: 19, trait: "hobby", weight: 1 },
      friend: { base: 12, threshold: 19, trait: "hobby", weight: 1 } }, activities: ["book-browse"],
      encounters: { recognition: { attribute: "knowledge", base: .25, weight: .5 } } } };
}
export const labStart = { seed: 6205, startMs: /* @__PURE__ */ Date.UTC(2026, 11, 5, 12) };
export function workshopPlan(actor = "lead", key = "workshop"): Json {
  return { operations: [
    { op: "place", id: "annex", label: "临时活动室", via: "room", minutes: 2 },
    { op: "facility", id: "workbench", place: "annex" },
    { op: "item", id: "bookmark", label: "自制书签", capacity: 12 },
    { op: "activity", id: "craft", label: "制作书签", place: "annex", facility: "workbench", minutes: 5,
      reward: { item: "bookmark", amount: 1 } },
    { op: "chain.create", id: key, version: 1, deadline: 1550, steps: [
      { kind: "occasion", start: 5, end: 30 },
      { kind: "invitation", actor, actors: [actor], action: "craft", places: ["annex"], start: 10, end: 60,
        earliest: 1440, latest: 1510 },
    ] },
  ] };
}
