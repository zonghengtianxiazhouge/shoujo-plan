import type { SimulationEngine } from "../core/engine.ts";
import type { Observation } from "../observation/types.ts";

const storyFact = new Set(["story.fact"]);
const currentSceneWindow = 10 * 60_000;
export type WorkTableWitness = Readonly<{ serial: number; due: number }>;
export type ObservationCue =
  | { readonly kind: "focus"; readonly actionSerial: number }
  | { readonly kind: "performance"; readonly timelineId: string; readonly factId: string };

export function witnessWorkTable(view: Observation): WorkTableWitness | undefined {
  const moment = view.town, action = moment?.action;
  if (moment?.id === "lead" && moment.location === "classroom" && !moment.journey &&
      action?.id === "compare-roles" && action.partners.includes("rina") &&
      moment.present.some(person => person.id === "rina"))
    return { serial: action.serial, due: action.due };
}

/** Only the settled result of the appointment seen in this public scene.
 * Both leave the table on the same tick as settlement, so authorise the
 * immediate classroom-to-street handover, never a loaded or unrelated event. */
export function observationLiveCue(engine: SimulationEngine, view: Observation, timelineId: string, witnessedSince: number, witness?: WorkTableWitness): ObservationCue | undefined {
  const active = witnessWorkTable(view);
  if (active) return { kind: "focus", actionSerial: active.serial };
  const m = view.town;
  if (!witness || witness.due <= witnessedSince || witness.due > view.time || view.time - witness.due >= currentSceneWindow ||
      m?.id !== "lead" || !m.journey || m.journey.nodes[0] !== "classroom" || m.action?.started !== witness.due) return;
  const item = engine.historyBetween(witness.due, witness.due, storyFact).find(({kind, payload}) =>
    kind === "note" && payload && typeof payload === "object" && !Array.isArray(payload) &&
    payload.tag === "work-split-signed" && payload.kind === "objective" && typeof payload.id === "string");
  if (item) return { kind: "performance", timelineId, factId: (item.payload as {id:string}).id };
}
