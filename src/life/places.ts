import { DAY_MS } from "../core/clock.ts";
import { MINUTE } from "./types.ts";
import type { Environment, Interval, LifeConfig, Person, Requirement, Route, Weather } from "./types.ts";
type MapConfig = Pick<LifeConfig, "places" | "edges">;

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
  for (const id of ancestors(config, place)) if (env.weather?.[id]) return env.weather[id];
}

export function weatherAt(config: MapConfig, env: Environment, place: string): Weather {
  return explicitWeatherAt(config, env, place) ?? "clear";
}

export function matches(config: MapConfig, actual: string, expected: string, exact = false): boolean {
  return exact ? actual === expected : ancestors(config, actual).includes(expected);
}

export function open(config: MapConfig, env: Environment, place: string, at: number, actor?: string): boolean {
  return ancestors(config, place).every((id) => !env.closed.includes(id) && inInterval(at, config.places[id]!.opens) &&
    (!actor || !config.places[id]!.access || config.places[id]!.access!.includes(actor)));
}

export function conditions(config: MapConfig, env: Environment, place: string, goal: Requirement, at: number,
  present: (id: string) => boolean, action?: string, actor?: string): string | null {
  if (goal.place && !matches(config, place, goal.place, goal.exact)) return "wrong-place";
  if (!open(config, env, place, at, actor)) return "closed";
  const definitions = ancestors(config, place).map((id) => config.places[id]!);
  if (goal.facility && !definitions.some((p) => p.facilities?.includes(goal.facility!))) return "missing-facility";
  if (action && definitions.some((p) => p.actions && !p.actions.includes(action))) return "action-not-allowed";
  if (goal.present && !present(goal.present)) return "not-present";
  return null;
}

export function route(config: MapConfig, env: Environment, from: string, to: string, now: number, actor?: string): Route | null {
  const frontier: Route[] = [{ nodes: [from], travelMinutes: 0 }];
  const visited = new Set<string>();
  while (frontier.length) {
    frontier.sort((a, b) => a.travelMinutes - b.travelMinutes);
    const current = frontier.shift()!;
    const last = current.nodes.at(-1)!;
    if (visited.has(last)) continue;
    visited.add(last);
    if (last === to) return current;
    const departs = now + current.travelMinutes * MINUTE;
    for (const edge of config.edges) {
      if (edge.from !== last || visited.has(edge.to) || !inInterval(departs, edge.opens)) continue;
      const minutes = current.travelMinutes + edge.minutes;
      const leaving = actor && edge.to !== to && ancestors(config, last).slice(1).includes(edge.to);
      if (leaving || open(config, env, edge.to, now + minutes * MINUTE, actor)) {
        frontier.push({ nodes: [...current.nodes, edge.to], travelMinutes: minutes });
      }
    }
  }
  return null;
}

export function location(person: Person): string | null {
  return person.active.some((run) => run.route !== undefined) ? null : person.place;
}

export function ordinaryPlace(config: LifeConfig, id: string, at: number): string | undefined {
  const npc = config.ordinary[id];
  return npc?.shifts.find((shift) =>
    shift.days.includes(weekDay(Math.floor(at / DAY_MS))) && inInterval(at, shift.opens))?.place ?? npc?.defaultPlace;
}
