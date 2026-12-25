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
  seat?:string;
  queue?:true;
  partners: readonly string[];
}>;
export type Journey = Readonly<{
  nodes: readonly string[];
  labels: readonly string[];
  leg: number;
  legProgress: number;
  legMs: number;
  metres?: number;
  wait?: Readonly<{atMs:number;ms:number}>;
  progress: number;
}>;

// The public fraction includes time spent waiting; a footprint does not.
// This conversion is shared by the paper map, prose and live camera.
export function passage(j:Journey,extraMs=0){
  const time=Math.min(j.legMs,Math.max(0,Math.round(j.legProgress*j.legMs)+extraMs));
  const stop=j.wait;
  if(!stop)return {progress:Math.max(0,Math.min(1,j.legProgress+extraMs/j.legMs)),waiting:false};
  const waited=Math.min(stop.ms,Math.max(0,time-stop.atMs));
  return {progress:(time-waited)/(j.legMs-stop.ms),waiting:time>=stop.atMs&&time<stop.atMs+stop.ms};
}

export type Expression = "Calm" | "Tired" | "Smile" | "Sad" | "Surprise" | "Upset";
// A passer is visible only on the same short stretch of a public lane.
// It is not an introduction, a conversation, or a copy of her itinerary.
export type Passer=Readonly<{id:string;name:string;offset:number;waiting:boolean}>;
export type SessionTime=Readonly<{started:number;due:number}>;
export type TownMoment = Readonly<{
  surveyed?:true;
  id: string;
  location: string | null;
  action: VisibleAction | null;
  concurrent: readonly VisibleAction[];
  journey: Journey | null;
  expression: Expression;
  passers?:readonly Passer[];
  atDoor?:number;
  present: readonly Readonly<{ id: string; name: string; action: string | null; seat?:string;
    queue?:SessionTime;session?:SessionTime;atDoor?:number }>[];
}>;

function journey(life: LifeConfig, route: Route, elapsed: number, progress: number): Journey {
  const nodes = [...route.nodes];
  for (let leg = 0; leg < nodes.length - 1; leg++) {
    const step = route.legs?.[leg];
    const edge = step ?? life.edges.find(e => e.from === nodes[leg] && e.to === nodes[leg + 1])!;
    const legMs = edge.minutes * MINUTE;
    if (elapsed < legMs || leg === nodes.length - 2) {
      return { nodes, labels: nodes.map(id => life.places[id]!.label), leg, legMs, ...(step?.metres!==undefined?{metres:step.metres}:{}),
        ...(step?.wait?{wait:{...step.wait}}:{}), legProgress: elapsed / legMs, progress };
    }
    elapsed -= legMs;
  }
  throw new Error("步行路径缺少终点");
}

function onFoot(life:LifeConfig,view:Life,p:Person,j:Journey):Passer[]{
  const a=j.nodes[j.leg]!,b=j.nodes[j.leg+1]!;
  if(!j.metres||life.places[a]?.access||life.places[b]?.access)return [];
  const here=passage(j);
  const people:Passer[]=[];
  for(const other of view.people){
    if(other===p||other.location!==null)continue;
    const r=primaryRun(other,life);
    if(!r?.route)continue;
    const at=journey(life,r.route,r.elapsed+view.now-r.segmentStart,r.progress);
    if(at.nodes[at.leg]!==a||at.nodes[at.leg+1]!==b)continue;
    const step=passage(at),offset=step.progress-here.progress;
    // Time-normalized distance. The estimate is conservative on stairways.
    if(Math.abs(offset)*j.metres<=5.2)
      people.push({id:other.id,name:other.label,offset,waiting:step.waiting});
  }
  return people;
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
  const trip=primary?.route ? journey(life,primary.route,primary.elapsed+view.now-primary.segmentStart,primary.progress) : null;
  const passers=trip&&view.environment.circulation?onFoot(life,view,p,trip):[];
  const peers = view.people.filter(o => o !== p && p.location !== null && o.location === p.location);
  // Only the last footstep is visible from the doorway. Do not disclose
  // what someone might be waiting for, an origin, or a future meeting.
  const threshold=(person:Person)=>{
    const step=person.recent?.[life.travelAction];
    return view.environment.circulation&&person.location==="canteen"&&step&&view.now-step<2000?{atDoor:step}:{};
  };
  const present = [
    ...peers.map(o => {
      const r=primaryRun(o,life);
      return {id:o.id,name:o.label,action:r?.id??null,...(!r?threshold(o):{}),...(r?.seat?{seat:r.seat}:{}),
        ...(view.environment.circulation&&r&&(life.actions[r.id]!.purchase||
           ["track","warm-up","cool-down","field-stroll","park-run","lunch-seat","eat-lunch","sit-cafe","eat-bread","school-board","riverside","park-bench","street-walk"].includes(r.id))?
          {session:{started:r.segmentStart-r.elapsed,due:r.segmentStart+r.duration-r.elapsed}}:{}),
        ...(view.environment.circulation&&r?.id==="buy-lunch"?
          {queue:{started:r.segmentStart,due:r.segmentStart+r.duration-r.elapsed}}:{})};
    }),
    ...view.ordinary.filter(o => p.location !== null && o.place === p.location)
      .map(o => ({ id:o.id, name:o.label, action:null })),
  ];
  function project(r: Person["active"][number]): VisibleAction {
    const def = life.actions[r.id]!;
    const partners = present.filter(o => o.id === r.counterpart || o.id === def.present ||
      // A shared appointment, not merely two students doing the same thing.
      (r.origin && peers.some(peer => peer.id === o.id &&
        peer.active.some(a => a.origin === r.origin && a.id === r.id && a.start === r.start))));
    return { id:r.id, ...(view.environment.circulation&&r.id==="buy-lunch"?{queue:true}:{}), ...(r.seat?{seat:r.seat}:{}), serial:r.serial, started:r.start, segmentStart:r.segmentStart,
      due:r.segmentStart + r.duration - r.elapsed, progress:r.progress, facility:(view.environment.circulation?def.settings?.[p.place]:undefined)??def.facility??null,
      partners:partners.map(o => o.id) };
  }
  return {
    ...(view.environment.circulation?{surveyed:true}:{}),id:p.id, location:p.location, action:primary ? project(primary) : null,
    concurrent:p.active.filter(r => r !== primary).map(project),
    journey:trip,...(!primary?threshold(p):{}),...(passers.length?{passers}:{}),
    expression:expression(p), present,
  };
}
