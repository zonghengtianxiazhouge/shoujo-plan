import type { lifeView } from "../life/runtime.ts";
import { MINUTE, type LifeConfig, type Route } from "../life/types.ts";

type Life = ReturnType<typeof lifeView>;
type Person = Life["people"][number];

// Rule suffixes isolate saves, not the town's observation/asset vocabulary.
export const isTownLife=({id}:LifeConfig)=>id==="asakura-town.v1"||id.startsWith("asakura-town.v1.");

export function primaryRun(p: Person, life: LifeConfig) {
  return p.active.find(r => r.id !== life.waitAction && life.actions[r.id]!.channels.includes("body"))
    ?? p.active.find(r => r.id !== life.waitAction) ?? p.active[0];
}

export type VisibleAction = Readonly<{
  id: string;
  serial: number;
  started: number;
  segmentStart: number;
  // Due if still active, not a prediction of success. Resume retains the serial.
  due: number;
  progress: number;
  facility: string | null;
  partners: readonly string[];
}>;
export type Journey = Readonly<{
  nodes: readonly string[];
  labels: readonly string[];
  leg: number;
  legProgress: number;
  legMs: number;
  progress: number;
}>;

export type Expression = "Calm" | "Tired" | "Smile" | "Sad" | "Surprise" | "Upset";
export type TownMoment = Readonly<{
  id: string;
  location: string | null;
  action: VisibleAction | null;
  concurrent: readonly VisibleAction[];
  journey: Journey | null;
  expression: Expression;
  present: readonly Readonly<{ id: string; name: string; action: string | null }>[];
}>;

function journey(life: LifeConfig, route: Route, elapsed: number, progress: number): Journey {
  const nodes = [...route.nodes];
  for (let leg = 0; leg < nodes.length - 1; leg++) {
    const edge = life.edges.find(e => e.from === nodes[leg] && e.to === nodes[leg + 1])!;
    const legMs = edge.minutes * MINUTE;
    if (elapsed < legMs || leg === nodes.length - 2) {
      return { nodes, labels: nodes.map(id => life.places[id]!.label), leg, legMs, legProgress: elapsed / legMs, progress };
    }
    elapsed -= legMs;
  }
  throw new Error("步行路径缺少终点");
}

// Only show an outward expression, not numerical mood, traits or reasons.
function expression(p: Person): Expression {
  if (p.attributes.energy! < 30) return "Tired";
  if (p.immediate.joy! < 26) return "Sad";
  if (p.immediate.ease! < 23) return "Upset";
  return p.immediate.joy! >= 55 ? "Smile" : "Calm";
}

/** Build a detached, public frame. No plans, origin ids, inventory or off-site actors. */
export function townMoment(life: LifeConfig, view: Life, p: Person): TownMoment {
  const primary = primaryRun(p, life);
  const peers = view.people.filter(o => o !== p && p.location !== null && o.location === p.location);
  const present = [
    ...peers.map(o => ({ id:o.id, name:o.label, action:primaryRun(o,life)?.id ?? null })),
    ...view.ordinary.filter(o => p.location !== null && o.place === p.location)
      .map(o => ({ id:o.id, name:o.label, action:null })),
  ];
  function project(r: Person["active"][number]): VisibleAction {
    const def = life.actions[r.id]!;
    const partners = present.filter(o => o.id === r.counterpart || o.id === def.present ||
      // A shared appointment, not merely two students doing the same thing.
      (r.origin && peers.some(peer => peer.id === o.id &&
        peer.active.some(a => a.origin === r.origin && a.id === r.id && a.start === r.start))));
    return { id:r.id, serial:r.serial, started:r.start, segmentStart:r.segmentStart,
      due:r.segmentStart + r.duration - r.elapsed, progress:r.progress, facility:def.facility ?? null,
      partners:partners.map(o => o.id) };
  }
  return {
    id:p.id, location:p.location, action:primary ? project(primary) : null,
    concurrent:p.active.filter(r => r !== primary).map(project),
    journey:primary?.route ? journey(life, primary.route, primary.elapsed + view.now - primary.segmentStart, primary.progress) : null,
    expression:expression(p), present,
  };
}
