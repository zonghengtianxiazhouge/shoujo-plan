import { attributeLimit, bound, sum } from "./attributes.ts";
import { ancestors, conditions, location, open, passageCheckpoint, route } from "./places.ts";
import { MINUTE } from "./types.ts";
import type { Action, Effects, Environment, Fact, LifeConfig, Lot, Metrics, Person, Route, Run } from "./types.ts";
import { adjustSupply, moveItem, storedUnits } from "./economy.ts";

export type Choice = {
  id: string; source: string; score: number; route?: Route; destinationAction?: string; seat?:string;
  resume?: Run; plan?: string; counterpart?: string; origin?: string; duration?: number; venueUntil?: number; intention?:string;
};
export type ActionWorld = {
  config: LifeConfig; person: Person; env: Environment; now: number; actor: string;
  arrivedFor?:string;
  peerPlace: (id: string) => string | null; fact: (fact: Fact) => void;
  resource: (id: string, delta: number, balance: number, source: string, run?:Pick<Run,"id"|"serial">,lots?:Lot[]) => void;
  quote?: (offer: string, at: number) => { item: string; price: number; until: number | null } | null;
  purchase?: (offer: string, price: number) => void;
  goal?: (id: string) => boolean;
};

export function progress(run: Run, now: number): number {
  return Math.min(run.duration, run.elapsed + now - run.segmentStart);
}

function phaseTime(run: Run, item: { at: number }): number {
  return Math.ceil(run.duration * item.at);
}

export function nextAction(w: ActionWorld): number {
  return Math.min(...w.person.active.map((run) => {
    const phase = w.config.actions[run.id]!.phases?.[run.phase];
    const start = run.segmentStart - run.elapsed;
    const gate = run.route && passageCheckpoint(w.config, w.env, run.route, start, w.now, w.actor);
    return Math.min(start + (phase ? phaseTime(run, phase) : run.duration), gate?.at ?? Infinity);
  }), ...w.person.suspended.map((run) => run.suspendedUntil!));
}

function emit(w: ActionWorld, run: Run, phase: Fact["phase"], done: number, reason?: string): void {
  w.fact({
    actor: w.actor, action: run.id, serial: run.serial, phase, progress: done / run.duration, place: w.person.place,
    ...(reason ? { reason } : {}),
    ...(run.route ? { destination: run.route.nodes.at(-1)!, route: run.route } : {}),
    ...(run.counterpart ? { counterpart: run.counterpart } : {}),
    ...(run.origin ? { origin: run.origin } : {}),
    ...(run.intention ? { intention:run.intention } : {}),
  });
}

export function applyEffects(w: ActionWorld, effects: Effects, source: string, expiry?: number | null, run?:Pick<Run,"id"|"serial">): void {
  const { config, person } = w;
  for (const [id, change] of Object.entries(effects.resources ?? {})) {
    const previous = sum(person.resources, id);
    const balance = Math.min(config.inventoryCaps[id]!, previous + change);
    if (!Number.isSafeInteger(balance) || balance < 0) throw new Error(`资源结算无效：${id} = ${balance}`);
    person.resources[id] = balance;
    const maker=run&&balance>previous&&config.supplyProvenance?.[id]?.includes(run.id)?{actor:w.actor,serial:run.serial}:undefined;
    const lots=adjustSupply(config.economy,person,id,balance-previous,w.now,expiry,maker);
    if (balance !== previous) w.resource(id,balance-previous,balance,source,run,lots);
  }
  for (const [id, delta] of Object.entries(effects.attributes ?? {})) {
    if (config.attributes.rates[id]?.enabled !== false) person.attributes[id] = Math.min(attributeLimit(config,person,id),bound(person.attributes[id]! + delta));
  }
  const c=config.attributes.conditioning;
  if(c && config.attributes.rates[c.energy]?.enabled!==false && config.attributes.rates[c.nutrition]?.enabled!==false){
    const food=Math.max(0,effects.attributes?.[c.nutrition]??0);
    if(food>0){
      const capacity=attributeLimit(config,person,c.energy);
      const energy=food*c.mealEnergy*(1-capacity/100);
      person.attributes[c.energy]=Math.min(capacity,person.attributes[c.energy]!+energy);
    }
  }
  for (const [id, delta] of Object.entries(effects.mood ?? {})) person.mood.immediate[id] = bound(person.mood.immediate[id]! + delta);
}

export function compatible(a: Action, b: Action): boolean {
  return !a.channels.some((ch) => b.channels.includes(ch)) &&
    !a.excludes?.some((tag) => b.tags?.includes(tag)) && !b.excludes?.some((tag) => a.tags?.includes(tag));
}

export function conflicts(w: ActionWorld, id: string): Run[] {
  return w.person.active.filter((r) => !compatible(w.config.actions[id]!, w.config.actions[r.id]!));
}

export function canInterrupt(w: ActionWorld, run: Run): boolean {
  const rule = w.config.actions[run.id]!.interrupt;
  return rule !== false && progress(run, w.now) >= (rule?.minMinutes ?? 0) * MINUTE;
}

export function reserves(def: Action, phase = 0): Metrics {
  const result: Metrics = {};
  for (const step of def.phases?.slice(phase) ?? []) {
    for (const [id, amount] of Object.entries(step.resources ?? {})) {
      if (amount < 0) result[id] = sum(result, id) - amount;
    }
  }
  return result;
}

export function available({ person }: Pick<ActionWorld, "person">, id: string, stopping: Run[] = []): number {
  return sum(person.resources, id) - person.active.reduce((total, run) =>
    total + (stopping.includes(run) ? 0 : sum(run.reserved, id)), 0);
}

function missingItem(items:Metrics,stock:(key:string)=>number){
  return Object.keys(items).find(id=>stock(id)<items[id]!);
}

// A future activity owns no stock. Use the same durable prerequisites and
// phase reservations as the real action, including lots that expire by use.
export function activityShortage(person:Person,def:Action,start:number){
  const stock=(id:string,at:number)=>available({person},id)-(person.supplies?.held[id]??[])
    .reduce((n,lot)=>lot.until!==null&&lot.until<=at?n+lot.units:n,0);
  const duration=def.minutes*MINUTE;
  const reusable=missingItem(def.requires??{},id=>stock(id,start+duration));
  if(reusable)return reusable;
  // Later costs must still be covered after earlier (oldest-first) use.
  for(const [index,phase] of (def.phases??[]).entries()){
    if(!phase.resources)continue;
    const at=start+Math.ceil(phase.at*duration);
    const missing=missingItem(reserves(def,index),id=>stock(id,at));
    if(missing)return missing;
  }
}

function resourceBlock(w: ActionWorld, held: Metrics, stopping: Run[]): string | null {
  const needs=stopping.length?{...held}:held;
  for (const run of stopping) {
    const rule = w.config.actions[run.id]!.interrupt;
    for (const [key, amount] of Object.entries((rule && rule.cost) || {})) needs[key] = sum(needs, key) - amount;
  }
  const missing=missingItem(needs,id=>available(w,id,stopping));
  return missing?`resource:${missing}`:null;
}

export function localBlock(w: ActionWorld, id: string, at: number, place: string, counterpart?: string): string | null {
  const def = w.config.actions[id]!;
  if (Object.keys(w.person.statuses).some((status) =>
    w.config.states[status]!.excludes?.some((tag) => def.tags?.includes(tag)))) return "state-conflict";
  if (counterpart && w.peerPlace(counterpart) !== place) return "not-present";
  // Actions without place restrictions (e.g. water, device chat, idle) remain usable in a closed area.
  if (id === w.config.waitAction) return null;
  if (!def.place && !def.facility && !def.present) return Object.hasOwn(w.config.places, place) &&
    !ancestors(w.config, place).some((p) => w.config.places[p]!.actions && !w.config.places[p]!.actions!.includes(id))
    ? null : "action-not-allowed";
  return conditions(w.config, w.env, place, def, at, (peer) => w.peerPlace(peer) === place, id, w.actor);
}

function commerceBlock(w: ActionWorld, def: Action, at: number, stopping: Run[] = []): string | null {
  const required=missingItem(def.requires??{},id=>available(w,id,stopping));
  if(required)return `needs-item:${required}`;
  if (def.purchase) {
    const offer = w.quote!(def.purchase, at);
    if (!offer) return "sold-out";
    const currency = w.config.economy!.currency;
    if (available(w, currency, stopping) < offer.price) return `resource:${currency}`;
    const pack=w.config.economy!.offers[def.purchase]!.pack;
    if(pack&&pack.edition!==w.env.circulation)return "sold-out";
    if (sum(w.person.resources, offer.item)+(pack?.count??1)>w.config.inventoryCaps[offer.item]!) return `capacity:${offer.item}`;
  }
  if (def.transfer) {
    const { item, direction } = def.transfer;
    if (direction === "store" && (available(w, item, stopping) < 1 || storedUnits(w.person, item) >= w.config.inventoryCaps[item]!)) return `store:${item}`;
    if (direction === "retrieve" && (!storedUnits(w.person, item) || sum(w.person.resources, item) >= w.config.inventoryCaps[item]!)) return `retrieve:${item}`;
  }
  return null;
}

export function actionBlock(w: ActionWorld, choice: Choice): string | null {
  if (w.person.active.some((run) => run.id === choice.id)) return "already-running";
  const blockers = conflicts(w, choice.id);
  if (blockers.some((run) => !canInterrupt(w, run))) return "protected-action";
  const def = w.config.actions[choice.id]!;
  const here = location(w.person);
  if (here === null && (def.place || def.facility || def.present || choice.counterpart)) return "in-transit";
  const condition = choice.route ? null : localBlock(w, choice.id, w.now, w.person.place, choice.counterpart);
  if (condition) return condition;
  const commerce = commerceBlock(w, w.config.actions[choice.destinationAction ?? choice.id]!, w.now + (choice.route?.travelMinutes ?? 0) * MINUTE, blockers);
  if (commerce) return commerce;
  const held = reserves(def, choice.resume?.phase);
  if (choice.destinationAction) {
    // This is only a departure check; the destination action reserves its costs when it starts.
    for (const [id, amount] of Object.entries(reserves(w.config.actions[choice.destinationAction]!))) {
      held[id] = sum(held, id) + amount;
    }
  }
  return resourceBlock(w, held, blockers);
}

function abandon(w: ActionWorld, run: Run, reason: string): void {
  w.person.suspended = w.person.suspended.filter((item) => item !== run);
  emit(w, run, "abandon", run.elapsed, reason);
}

function interrupt(w: ActionWorld, run: Run, reason: string, forced = false): void {
  const rule = w.config.actions[run.id]!.interrupt;
  const elapsed = progress(run, w.now);
  w.person.active = w.person.active.filter((item) => item !== run);
  if (forced) {
    run.reserved = {};
    emit(w, run, "fail", elapsed, reason);
    return;
  }
  if (rule && rule.cost) applyEffects(w, { resources: rule.cost }, `${run.id}:interrupt`);
  run.reserved = {};
  emit(w, run, "interrupt", elapsed, reason);
  if (rule && rule.resume) {
    const old = w.person.suspended.find((item) => item.id === run.id);
    if (old) abandon(w, old, "replaced");
    run.elapsed = elapsed;
    run.suspendedUntil = w.now + (rule.expiresMin ?? w.config.fallbackMin) * MINUTE;
    w.person.suspended.push(run);
  } else {
    emit(w, run, "abandon", elapsed, reason);
  }
}

// A scheduled pause releases the channels but does not issue the
// completion effects, count a new attendance, or apply an interruption cost.
export function breakPeriod(w:ActionWorld,key:string,returnAt:number,end:number) {
  const run=w.person.active.find(r=>r.plan===key);
  if(!run)return;
  w.person.active=w.person.active.filter(r=>r!==run);
  run.elapsed=progress(run,w.now);
  run.suspendedUntil=end;
  run.returnAt=returnAt;
  run.reserved={};
  w.person.suspended.push(run);
  emit(w,run,"interrupt",run.elapsed,"intermission");
}

export function startAction(w: ActionWorld, choice: Choice): void {
  const def = w.config.actions[choice.id]!;
  for (const other of conflicts(w, choice.id)) interrupt(w, other, choice.source);
  const run = choice.resume;
  if (run) {
    w.person.suspended = w.person.suspended.filter((item) => item !== run);
    if(run.returnAt!==undefined){
      // Do not add the break (or time lost coming back late) to elapsed.
      // The end bell is unchanged and there is still only one receipt.
      run.duration=run.elapsed+run.suspendedUntil!-w.now;
      delete run.returnAt;
    }
    delete run.suspendedUntil;
    run.segmentStart = w.now;
    run.reserved = reserves(def, run.phase);
    w.person.active.push(run);
    emit(w, run, "resume", run.elapsed);
    return;
  }
  const previous = w.person.suspended.find((item) => item.id === choice.id);
  if (previous) abandon(w, previous, "new-action");
  const started: Run = {
    serial: w.person.nextRun++, id: choice.id, start: w.now, segmentStart: w.now, elapsed: 0,
    duration: choice.duration ?? (choice.route?.travelMinutes ?? def.minutes) * MINUTE, phase: 0, reserved: reserves(def),
    ...(choice.seat?{seat:choice.seat}:{}),
    ...(choice.route?.legs && choice.destinationAction ? {toward:choice.destinationAction}:{}),
    ...(choice.route ? { route: choice.route } : {}), ...(choice.plan ? { plan: choice.plan } : {}),
    ...(choice.counterpart ? { counterpart: choice.counterpart } : {}),
    ...(choice.origin ? { origin: choice.origin } : {}),
    ...(choice.intention ? { intention:choice.intention } : {}),
    ...(choice.venueUntil === undefined ? {} : { venueUntil: choice.venueUntil }),
  };
  w.person.active.push(started);
  emit(w, started, "start", 0);
}

export function cancelOrigin(w: ActionWorld, origin: string): void {
  for (const run of w.person.active.slice()) if (run.origin === origin) interrupt(w, run, "story-ended", true);
  for (const run of w.person.suspended.slice()) if (run.origin === origin) abandon(w, run, "story-ended");
}

/** An external closure ends just that occurrence, never another use of the same action. */
export function dismissPlan(w:ActionWorld, key:string):void {
  for(const run of w.person.active.slice())if(run.plan===key)interrupt(w,run,"period-ended",true);
  for(const run of w.person.suspended.slice())if(run.plan===key)abandon(w,run,"period-ended");
}

// A locked door is not a visit. With surveyed legs the actor has still
// covered real distance. Leave from the threshold on a new timed leg;
// do not charge the outbound time and then warp back to the last address.
function lockedDoor(w:ActionWorld,run:Run,before:string){
  const journey=run.route!;
  w.person.place=before;
  interrupt(w,run,"destination-closed",true);
  if(!journey.legs)return;
  const index=journey.nodes.indexOf(before);
  const door=journey.nodes[index+1]!;
  for(const point of journey.nodes.slice(0,index+1).reverse()){
    const back=route(w.config,w.env,door,point,w.now,w.actor);
    if(!back||back.travelMinutes<=0)continue;
    w.person.place=door;
    startAction(w,{id:w.config.travelAction,score:0,source:"turn-back",route:back});
    return;
  }
}

// Close completed milestones before evaluating a replacement at that same instant.
export function finishDue(w: ActionWorld): string[] {
  const triggers: string[] = [];
  for (const run of w.person.suspended.slice()) {
    const rule = w.config.actions[run.id]!.interrupt;
    if(run.returnAt!==undefined&&w.now<run.suspendedUntil!)continue;
    if (!rule || !rule.resume || run.suspendedUntil! <= w.now) {
      abandon(w, run, run.returnAt!==undefined?"period-ended":!rule || !rule.resume ? "not-resumable" : "resume-window-expired");
      triggers.push(`abandon:${run.id}`);
    }
  }
  // Spoilage can invalidate a reservation before its next consumption
  // milestone. Release the newest affected run before this wake can be saved.
  for(const run of w.person.active.slice().reverse()){
    if(Object.keys(run.reserved).some(key=>available(w,key)<0)){
      interrupt(w,run,"reserved-supply-unavailable",true);
      triggers.push("fail:"+run.id);
    }
  }
  const before = location(w.person);
  for (const run of w.person.active.slice()) {
    const def = w.config.actions[run.id]!;
    const elapsed = progress(run, w.now);
    const destination = run.route?.nodes.at(-1);
    const gate = run.route && passageCheckpoint(w.config, w.env, run.route, run.segmentStart - run.elapsed, w.now, w.actor);
    if (gate?.at === w.now) {
      // The traveler reached this gate normally. The crossed portion is not rewound.
      lockedDoor(w,run,gate.before);
      triggers.push(`fail:${run.id}`);
      continue;
    }
    // Activity occupies [start, end); arrival and a purchase still happen at the actual instant.
    const blocked = destination ? (elapsed >= run.duration && !open(w.config, w.env, destination, w.now, w.actor) ? "destination-closed" : null)
      : localBlock(w, run.id, elapsed >= run.duration ? w.now - 1 : w.now, before ?? w.person.place, run.counterpart) ??
        (elapsed >= run.duration ? commerceBlock(w, def, w.now, [run]) : null);
    if (blocked) {
      if(run.route?.legs)lockedDoor(w,run,run.route.nodes.at(-2)!);
      else interrupt(w, run, blocked, true);
      triggers.push(`fail:${run.id}`);
      continue;
    }
    for (const phase of def.phases?.slice(run.phase) ?? []) {
      if (phaseTime(run, phase) > elapsed) break;
      if (Object.entries(phase.resources ?? {}).some(([key, delta]) => delta < 0 && sum(w.person.resources, key) < -delta)) {
        interrupt(w, run, "reserved-supply-unavailable", true);
        triggers.push(`fail:${run.id}`);
        break;
      }
      applyEffects(w, phase, `${run.id}:phase-${run.phase + 1}`,undefined,run);
      run.phase++;
      run.reserved = reserves(def, run.phase);
      if (elapsed < run.duration) {
        emit(w, run, "progress", elapsed);
        triggers.push(`progress:${run.id}`);
      }
    }
    if (!w.person.active.includes(run)) continue;
    if (elapsed >= run.duration) {
      if (def.purchase) {
        const offer = w.quote!(def.purchase, w.now)!;
        const units=w.config.economy!.offers[def.purchase]!.pack?.count??1;
        w.purchase!(def.purchase, offer.price);
        applyEffects(w, { resources: { [w.config.economy!.currency]: -offer.price, [offer.item]: units } }, `purchase:${def.purchase}`, offer.until);
      }
      if (def.transfer) {
        const { item, direction } = def.transfer;
        const lots=moveItem(w.config.economy!,w.person,item,1,direction);
        w.resource(item,direction==="store"?-1:1,sum(w.person.resources,item),`${direction}:${w.person.place}`,undefined,lots);
      }
      if (destination) {
        w.person.place = destination;
        if (run.origin && run.venueUntil && run.venueUntil > w.now) w.person.venueHold = { origin:run.origin,until:run.venueUntil };
      }
      w.person.active = w.person.active.filter((item) => item !== run);
      emit(w, run, "complete", elapsed);
      triggers.push(`complete:${run.id}`);
    }
  }
  return triggers;
}
