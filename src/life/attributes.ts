import { HOUR, MINUTE } from "./types.ts";
import type { Action, Attributes, Curve, LifeConfig, Metrics, Person } from "./types.ts";

export const bound = (value: number): number => Math.max(0, Math.min(100, value));
export const sum = (map: Metrics, key: string): number => Object.hasOwn(map, key) ? map[key]! : 0;

export function curve(points: Curve, x: number): number {
  const first = points[0]!;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const [right, value] = points[i]!;
    const [left, previous] = points[i - 1]!;
    if (x <= right) return previous + (value - previous) * (x - left) / (right - left);
  }
  return points.at(-1)![1];
}

export function baseline(config: Attributes, person: Person): Metrics {
  return Object.fromEntries(Object.entries(config.mood).map(([key, def]) => [
    key, bound(def.base + (sum(person.mood.lasting, key) - 50) * def.lastingWeight +
      (sum(person.traits, key) - 50) * def.traitWeight),
  ]));
}

export function activity(actions: readonly Action[]): number {
  return actions.reduce((maximum, item) => Math.max(maximum, item.intensity ?? 0), 0);
}

export function attributeLimit(config: LifeConfig, person: Pick<Person,"attributes">, key: string) {
  const c = config.attributes.conditioning;
  if (!c || key!==c.energy) return 100;
  return c.minimumCapacity + (100-c.minimumCapacity)*sum(person.attributes,c.reserve)/100;
}

export function rates(config: LifeConfig, person: Person): Metrics {
  const actions = person.active.map((run) => config.actions[run.id]!);
  return Object.fromEntries(Object.entries(config.attributes.rates).map(([key,rule])=>{
    let rate=rule.perHour + rule.perIntensity*activity(actions) + actions.reduce((n,a)=>n+sum(a.rates??{},key),0);
    const c=config.attributes.conditioning;
    if(c && key===c.energy){
      const fraction=attributeLimit(config,person,key)/100;
      rate=rate>=0 ? rate*fraction : rate/fraction;
    }
    return [key,rule.enabled===false ? 0 : rate];
  }));
}

// Only turn boundaries persist projected values. Read-only views never change the next boundary.
export function project(config: LifeConfig, person: Person, at: number) {
  const hours = (at - person.lastMs) / HOUR;
  const drift = rates(config, person);
  const ordinary = baseline(config.attributes, person);
  const attributes = Object.fromEntries(Object.entries(person.attributes).map(([id, value]) =>
    [id, Math.min(attributeLimit(config,person,id),bound(value + sum(drift, id) * hours))]));
  const immediate = Object.fromEntries(Object.entries(config.attributes.mood).map(([id, def]) => {
    const base = ordinary[id]!;
    return [id, bound(base + (person.mood.immediate[id]! - base) * 2 ** (-hours / def.halfLifeHours))];
  }));
  let comfort = 0;
  let weight = 0;
  for (const [id, amount] of Object.entries(config.comfortWeights)) {
    if (config.attributes.rates[id]?.enabled === false) continue;
    comfort += attributes[id]! * amount;
    weight += amount;
  }
  return {
    attributes, ordinary, immediate,
    derived: { comfort: weight > 0 ? comfort / weight : 0 },
  };
}

export function settle(config: LifeConfig, person: Person, at: number): void {
  const result = project(config, person, at);
  person.attributes = result.attributes;
  person.mood.immediate = result.immediate;
  person.lastMs = at;
}

export function nextNeed(config: LifeConfig, person: Person, now: number): number {
  const drift = rates(config, person);
  let next = Infinity;
  for (const [id, need] of Object.entries(config.attributes.needs)) {
    if (config.attributes.rates[need.attribute]?.enabled === false) continue;
    const value = person.attributes[need.attribute]!;
    const slope = sum(drift, need.attribute);
    const retry = person.retries[id] ?? 0;
    if (value <= need.threshold) {
      if (retry > now) next = Math.min(next, retry);
      else next = Math.min(next, now + need.retryMin * MINUTE);
    }
    if (slope < 0) for (const threshold of [need.threshold, need.urgent]) {
      if (value > threshold) next = Math.min(next,
        now + Math.max(1, Math.ceil((value - threshold) * HOUR / -slope - 1e-7)));
    }
  }
  return next;
}

export function markNeedChecks(config: LifeConfig, person: Person, now: number): string[] {
  const triggers: string[] = [];
  for (const [id, need] of Object.entries(config.attributes.needs)) {
    if (config.attributes.rates[need.attribute]?.enabled === false) continue;
    const value = person.attributes[need.attribute]!;
    if (value <= need.threshold + 1e-8 && (person.retries[id] ?? 0) <= now) {
      triggers.push(`need:${id}`);
      person.retries[id] = now + need.retryMin * MINUTE;
    }
    if (value > need.threshold + 1e-8) delete person.retries[id];
  }
  return triggers;
}
