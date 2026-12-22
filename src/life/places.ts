import { DAY_MS } from "../core/clock.ts";
import { budget, leaveBy, hasNetwork, journeyEdges, surveyedPath } from "./network.ts";
import { MINUTE } from "./types.ts";
import type { Environment, Interval, LifeConfig, Ordinary, Person, Requirement, Route, Weather } from "./types.ts";
type MapConfig = Pick<LifeConfig, "places" | "edges" | "network">;

export const minuteOfDay = (at: number): number => at % DAY_MS / MINUTE;
export const weekDay = (day: number): number => (day + 4) % 7; // Unix epoch started Thursday; Sunday = 0.

export function inInterval(at: number, interval: Interval | undefined): boolean {
  if (!interval) return true;
  const [start, end] = interval;
  const minute = minuteOfDay(at);
  return start <= end ? minute >= start && minute < end : minute >= start || minute < end;
}

export function ancestors(config: MapConfig, place: string): string[] {
  const ids: string[] = [];
  for (let id: string | undefined = place; id !== undefined; id = config.places[id]!.parent) ids.push(id);
  return ids;
}

export function explicitWeatherAt(config: MapConfig, env: Environment, place: string): Weather | undefined {
  const lineage = ancestors(config, place);
  // Look up each layer from local to regional. Releasing one never deletes background weather.
  if (env.weatherOverrides) {
    for (const id of lineage) if (env.weatherOverrides[id]) return env.weatherOverrides[id];
  }
  for (const id of lineage) if (env.weather?.[id]) return env.weather[id];
}

export function weatherAt(config: MapConfig, env: Environment, place: string): Weather {
  return explicitWeatherAt(config, env, place) ?? "clear";
}

export function matches(config: MapConfig, actual: string, expected: string, exact = false): boolean {
  return exact ? actual === expected : ancestors(config, actual).includes(expected);
}

function passageAt(env: Environment, id: string, at: number) {
  const p = env.passages?.[id];
  return p && p.start <= at && at < p.until ? p : undefined;
}

function nodeOpen(config: MapConfig, env: Environment, id: string, at: number) {
  const p = passageAt(env, id, at);
  return p ? !p.closed : !env.closed.includes(id) && inInterval(at, config.places[id]!.opens);
}

export function open(config: MapConfig, env: Environment, place: string, at: number, actor?: string): boolean {
  return ancestors(config, place).every(id => nodeOpen(config, env, id, at) &&
    (!actor || !config.places[id]!.access || config.places[id]!.access!.includes(actor)));
}

// A closed ancestor is a gate, not a prison. Only a traveler already inside can pass
// through its public interior on their way OUT; never use egress to enter it or stay in it.
function canTraverse(config: MapConfig, env: Environment, from: string, next: string, dest: string, at: number, actor?: string) {
  const inside = ancestors(config, from);
  const onward = next !== dest && actor !== undefined;
  // Preserve ordinary outbound travel through a closed parent. ACLs are not business hours.
  const toParent = onward && inside.slice(1).includes(next);
  return ancestors(config, next).every(id => {
    if (actor && config.places[id]!.access && !config.places[id]!.access!.includes(actor)) return false;
    if (nodeOpen(config, env, id, at)) return true;
    if (toParent && (!passageAt(env, id, at)?.closed || !matches(config, dest, id))) return true;
    return onward && passageAt(env, id, at)?.closed === true && inside.includes(id) && !matches(config, dest, id);
  });
}

/** Next changed gate on an already committed physical route. Do not retroactively
 * block steps taken before the intervention, or add wakes on an ordinary route. */
export function passageCheckpoint(config: MapConfig, env: Environment, path: Route, start: number, now: number, actor: string) {
  if (!path.passageChecked) return;
  let t = start;
  const dest = path.nodes.at(-1)!;
  for (let i = 1; i < path.nodes.length; ++i) {
    const from = path.nodes[i - 1]!, next = path.nodes[i]!;
    if(path.legs)t+=path.legs[i-1]!.minutes*MINUTE;
    else {
      const links = config.edges.filter(e => e.from === from && e.to === next && inInterval(t, e.opens));
      if (!links.length) return;
      t += Math.min(...links.map(e => e.minutes)) * MINUTE;
    }
    if (t < now) continue;
    if (!canTraverse(config, env, from, next, dest, t, actor)) return { at: t, before: from };
  }
}

export function conditions(config: MapConfig, env: Environment, place: string, goal: Requirement, at: number,
  present: (id: string) => boolean, action?: string, actor?: string): string | null {
  if (goal.place && !matches(config, place, goal.place, goal.exact)) return "wrong-place";
  if (!open(config, env, place, at, actor)) return "closed";
  const definitions = ancestors(config, place).map((id) => config.places[id]!);
  const setting=hasNetwork(config,env)&&goal.settings;
  if(setting&&!Object.hasOwn(setting,place))return "unsuitable-setting";
  const facility=setting?setting[place]:goal.facility;
  if (facility && !definitions.some(p => p.facilities?.includes(facility))) return "missing-facility";
  if (action && definitions.some((p) => p.actions && !p.actions.includes(action))) return "action-not-allowed";
  if (goal.present && !present(goal.present)) return "not-present";
  return null;
}

/** Work backwards from an arrival, then check the gate when she actually
 * passes it. A gallery that shuts a minute after the bell is still reachable. */
export function departure(config: MapConfig, env: Environment, from: string, to: string, by: number, actor: string) {
  const direct=surveyedPath(config,env,from,to);
  if(!direct){
    const path=route(config,env,from,to,by,actor);
    return path?by-path.travelMinutes*MINUTE:-Infinity;
  }
  const wet=(p:string)=>weatherAt(config,env,p)==="rain";
  const start=direct.reduceRight((n,edge)=>leaveBy(edge,wet,n),by);
  return route(config,env,from,to,start,actor)?start:-Infinity;
}

export function route(config: MapConfig, env: Environment, from: string, to: string, now: number, actor?: string): Route | null {
  const wet=(p:string)=>weatherAt(config,env,p)==="rain";
  const checked=(path:Route)=>{
    if (env.passages && path.nodes.some(node => ancestors(config, node).some(id => Object.hasOwn(env.passages!, id))))
      path.passageChecked = true;
    return path;
  };
  const direct=surveyedPath(config,env,from,to);
  if(direct){
    const path:Route={nodes:[from],travelMinutes:0,legs:[]};
    for(const link of direct){
      const part=budget(link,wet,now+path.travelMinutes*MINUTE);
      path.travelMinutes+=part.minutes;
      if(!canTraverse(config,env,link.from,link.to,to,now+path.travelMinutes*MINUTE,actor))return null;
      path.nodes.push(link.to);path.legs!.push(part);
    }
    return checked(path);
  }
  const physical=hasNetwork(config,env);
  const edges=journeyEdges(config,env);
  const frontier: Route[] = [{ nodes: [from], travelMinutes: 0,...(physical?{legs:[]}: {}) }];
  const visited = new Set<string>();
  while (frontier.length) {
    frontier.sort((a, b) => a.travelMinutes - b.travelMinutes);
    const current = frontier.shift()!;
    const last = current.nodes.at(-1)!;
    if (visited.has(last)) continue;
    visited.add(last);
    if (last === to) return checked(current);
    const departs = now + current.travelMinutes * MINUTE;
    for (const edge of edges) {
      if (edge.from !== last || visited.has(edge.to) || !inInterval(departs, edge.opens)) continue;
      const part = budget(edge,wet,departs);
      const minutes = current.travelMinutes + part.minutes;
      if (canTraverse(config, env, last, edge.to, to, now + minutes * MINUTE, actor)) {
        frontier.push({ nodes: [...current.nodes, edge.to], travelMinutes: minutes, ...(current.legs?{legs:[...current.legs,part]}:{}) });
      }
    }
  }
  return null;
}

export function location(person: Person): string | null {
  return person.active.some((run) => run.route !== undefined) ? null : person.place;
}

export function shiftLocation(npc: Ordinary | undefined, weekday: number, at: number) {
  return npc?.shifts.find(shift =>
    shift.days.includes(weekday) && inInterval(at, shift.opens))?.place ?? npc?.defaultPlace;
}

export function ordinaryPlace(config: LifeConfig, id: string, at: number): string | undefined {
  return shiftLocation(config.ordinary[id],weekDay(Math.floor(at / DAY_MS)),at);
}
