import { actionBlock, available, conflicts, localBlock, progress, startAction } from "./actions.ts";
import type { ActionWorld, Choice } from "./actions.ts";
import { spanMs, type Aim, type Horizon } from "./horizon.ts";
import { personalBias } from "./goals.ts";
import { curve, sum } from "./attributes.ts";
import { pending, plansNear } from "./calendar.ts";
import { conditions, inInterval, location, matches, minuteOfDay, route, weatherAt } from "./places.ts";
import { MINUTE } from "./types.ts";
import type { CandidateLog, Interval, Opportunity, Requirement } from "./types.ts";

type Proposed = { choice: Choice; blocked?: string; intention?: string; onCompared?:LifeCandidate["onCompared"] };
type Readiness = ReturnType<typeof pending>[number];
export type LifeCandidate=Readonly<{action:string; source:string; score:number; intention:string;
  onCompared?:(decision:CandidateLog)=>void}>;
export type Score=Readonly<{action:string;source:string;score:number}>;
export type LifePreference=Readonly<{action:string;source?:string;delta:number;intentionCeiling?:number;
  compared(result:{proposalSource:string;baseScore:number;without:Score;selected:Score;serial:number}):void}>;
type Preference=Readonly<{proposal:Proposed;rule:LifePreference;delta:number}>;

function autoScore(w: ActionWorld, id: string, hours?: Interval): number | null {
  const auto = w.config.actions[id]!.auto;
  if (!auto) return null;
  if (!inInterval(w.now,hours??auto.window) || auto.state && !w.person.statuses[auto.state]) return null;
  if (auto.weather && weatherAt(w.config,w.env,w.person.place) !== auto.weather) return null;
  if (auto.minimumResource && available(w,auto.minimumResource.key)<auto.minimumResource.minimum) return null;
  const saved=auto.keepAfterPurchase,offer=w.config.actions[id]!.purchase;
  if(saved&&offer&&w.person.statuses[saved.state]){
    const market=w.config.economy!;
    const price=w.quote?.(offer,w.now)?.price??market.offers[offer]!.price;
    if(available(w,market.currency)-price<saved.amount)return null;
  }
  if (auto.minimumEnergy !== undefined && w.person.attributes.energy! < auto.minimumEnergy) return null;
  const last = w.person.recent?.[id];
  if (auto.cooldown !== undefined && last !== undefined && w.now - last < auto.cooldown * MINUTE) return null;
  let score = (auto.base ?? 0) + personalBias(w.config.personal?.[w.actor], w.person, id, w.goal);
  if (auto.stateBias && w.person.statuses[auto.stateBias.state]) score += auto.stateBias.delta;
  if (auto.goal && w.goal?.(auto.goal.id)) score += auto.goal.bonus;
  if (auto.need) {
    const need = w.config.attributes.needs[auto.need]!;
    if (w.config.attributes.rates[need.attribute]?.enabled === false) return null;
    score += curve(need.curve, w.person.attributes[need.attribute]!);
  }
  if (auto.trait) score += sum(w.person.traits, auto.trait);
  if (auto.resourceBelow) {
    const { key, value, weight } = auto.resourceBelow;
    score += Math.max(0, value - available(w, key)) * weight;
  }
  if (auto.restTime) {
    const { dayStartMinute, nightStartMinute, dayPenalty } = auto.restTime;
    const minute = minuteOfDay(w.now);
    if (minute >= dayStartMinute && minute < nightStartMinute) score -= dayPenalty;
  }
  return score >= (auto.minimum ?? 0) ? score : null;
}

function proposal(w: ActionWorld, id: string, source: string, score: number, need: Requirement = {},
  plan?: Readiness): Proposed {
  const def = w.config.actions[id]!;
  const choice: Choice = { id, source, score, ...(plan ? { plan: plan.key } : {}) };
  const here = location(w.person);
  const goal = plan ? { ...def, place: plan.entry.place, exact: def.exact === true && def.place === plan.entry.place }
    : { ...def, ...need };
  if (here === null) {
    return goal.place || goal.facility || goal.present
      ? { choice, blocked: "in-transit" } : { choice };
  }
  const check = (p: string, at: number) => conditions(w.config, w.env, p, goal, at,
    (peer) => w.peerPlace(peer) === p, id) ?? localBlock(w, id, at, p);
  const blocked = !goal.place && !goal.facility && !goal.present ? localBlock(w, id, w.now, here) : check(here, w.now);
  if (!blocked && (!plan || w.now >= plan.start)) {
    if (plan?.entry.untilEnd) choice.duration = plan.end - w.now;
    if (plan?.resume) choice.resume = plan.resume;
    return { choice };
  }
  if (!blocked) return { choice, blocked: "before-window" };
  if (!plan && def.auto?.localOnly) return { choice, blocked };
  if (!goal.place && !goal.facility) return { choice, blocked };
  const options = Object.keys(w.config.places).flatMap((place) => {
    if (place === here || (goal.place && !matches(w.config, place, goal.place, goal.exact))) return [];
    const path = route(w.config, w.env, here, place, w.now, w.actor);
    if (!path) return [];
    const arrive = w.now + path.travelMinutes * MINUTE;
    if (plan && arrive >= plan.end || check(place, arrive)) return [];
    return [path];
  }).sort((a, b) => a.travelMinutes - b.travelMinutes);
  const path = options[0];
  if (!path) return { choice, blocked: blocked === "wrong-place" ? "unreachable" : blocked };
  return { choice: {
    id: w.config.travelAction, source: `${source}→${id}`, route: path, destinationAction: id,
    score: score - path.travelMinutes * w.config.inertia.travelPerMinute,
  } };
}

function inertia(w: ActionWorld, choice: Choice, justStarted: Set<number>, day?:Horizon): string | null {
  const now = w.now;
  for (const run of conflicts(w, choice.id)) {
    if (justStarted.has(run.serial)) return "just-chosen";
    const model = w.config.inertia;
    const activePlan = run.plan ? plansNear(w.config.actors[w.actor]!, w.person, now)
      .find((plan) => plan.key === run.plan) : undefined;
    const floor = model.base + model.recent * (1 - progress(run, now) / run.duration) +
      model.progress * progress(run, now) / run.duration;
    const commitment = activePlan ? activePlan.entry.weight : autoScore(w, run.id) ?? 0;
    const policy = w.config.actions[run.id]!.interrupt;
    const actionCommitment = policy ? policy.commitment ?? 0 : 0;
    // Core NPCs give way on low-stakes activity; important commitments still weigh in.
    const actor = w.config.actors[w.actor]!;
    const npcYield = actor.role === "core" && choice.counterpart &&
      w.config.actors[choice.counterpart]?.role === "protagonist" && !activePlan?.entry.important ? model.npcYield : 0;
    const threshold=day&&run.id===w.config.waitAction?-1:day
      ?Math.max(floor+(activePlan?.entry.weight??0)+actionCommitment,day.commitment(run)):floor+commitment+actionCommitment;
    if (choice.score <= threshold - npcYield) return "inertia";
  }
  return null;
}

/** Only local, single-person choices already admitted by the ordinary action rules. */
export function localPlanOption(w:ActionWorld,action:string) {
  const def=w.config.actions[action];
  if(!def||!location(w.person)||def.purchase||def.transfer||def.present||def.tags?.includes("sleep")||
    def.channels.includes("speech")||def.auto?.need&&def.auto.need!=="sleep"||
    action===w.config.travelAction||action===w.config.waitAction)return false;
  const p=proposal(w,action,"local-plan-check",0);
  return !p.blocked&&!p.choice.route&&!actionBlock(w,p.choice)&&
    !w.person.venueHold&&!(w.person.attributes.energy!<17||w.person.attributes.water!<21||w.person.attributes.satiety!<17);
}

function choose(w: ActionWorld, proposals: Proposed[], logs: CandidateLog[], justStarted: Set<number>, preference?:Preference, day?:Horizon): Choice | null {
  // Ties use fixed configuration order; seeded variation belongs to explicit world inputs.
  let best: Choice | undefined;
  let bestLog:(CandidateLog&{score:number})|undefined;
  let without:Score|undefined, baseScore:number|undefined;
  const observed:{log:CandidateLog;notify:NonNullable<Proposed["onCompared"]>}[]=[];
  for (const p of proposals) {
    const {choice,blocked,onCompared}=p;
    const hold = w.person.venueHold;
    const leaving = hold && hold.until > w.now && w.config.actions[choice.id]!.channels.includes("body") && choice.id !== w.config.waitAction;
    const reason = blocked ?? (leaving ? "waiting-for-appointment" : actionBlock(w, choice)) ?? inertia(w, choice, justStarted,day);
    if(!reason&&preference){
      if(!without||choice.score>without.score)without={action:choice.id,source:choice.source,score:choice.score};
      if(p===preference.proposal)baseScore=choice.score;
    }
    const score=!reason&&preference&&p===preference.proposal?choice.score+preference.delta:choice.score;
    const item = { action: choice.id, source: choice.source, score, reason: reason ?? "eligible" };
    if(onCompared)observed.push({log:item,notify:onCompared});
    const previous = logs.findIndex((l) => l.action === item.action && l.source === item.source);
    if (previous < 0) logs.push(item);
    else logs[previous] = item;
    if (!reason && (!bestLog || score > bestLog.score)) {
      best = choice;
      bestLog = item;
    }
  }
  if (!best){
    for(const o of observed)o.notify(o.log);
    return null;
  }
  startAction(w, best);
  if (best.plan && !best.resume) {
    const plan = plansNear(w.config.actors[w.actor]!, w.person, w.now).find((p) => p.key === best.plan);
    if (plan) w.person.plans[plan.key] = w.now === plan.start ? "on-time" : "late";
  }
  bestLog!.reason = "chosen";
  // A later pass can label the same competitor just-chosen or already
  // running. Report the comparison that actually happened before that pass.
  for(const o of observed)o.notify(o.log);
  const run = w.person.active.at(-1)!;
  justStarted.add(run.serial);
  if(baseScore!==undefined)preference!.rule.compared({proposalSource:preference!.proposal.choice.source,baseScore,without:without!,
    selected:{action:best.id,source:best.source,score:bestLog!.score},serial:run.serial});
  return best;
}

function fromOpportunity(w: ActionWorld, id: string, def: Opportunity): Proposed | null {
  if (!def.action) return null;
  const here = location(w.person);
  const subject = def.proposer ?? def.present;
  const score = (autoScore(w, def.action) ?? 0) + def.bonus + (def.urgency ?? 0) +
    (def.trait ? sum(w.person.traits, def.trait) : 0);
  const choice: Choice = { id: def.action, source: `external:${id}`, score, ...(subject ? { counterpart: subject } : {}) };
  if (score <= 0) return { choice, blocked: "unwilling" };
  if (here === null && (def.place || def.facility || subject)) return { choice, blocked: "in-transit" };
  if (subject && w.peerPlace(subject) !== here) return { choice, blocked: "not-present" };
  if (def.place || def.facility) {
    const blocked = conditions(w.config, w.env, w.person.place, def, w.now, () => true, undefined, w.actor);
    if (blocked) return { choice, blocked };
  }
  return { choice };
}

export function decide(w: ActionWorld, triggers: string[], result: (id: string, value: string, reason: string) => void,
  candidates:readonly LifeCandidate[] = [],preference?:LifePreference,alternatives:readonly Score[]=[],day?:Horizon): void {
  const log: CandidateLog[] = [];
  const chosen: string[] = [];
  const justStarted = new Set<number>();
  const hadOpportunity=w.person.opportunities.length>0;
  for (const id of w.person.opportunities) {
    const proposed = fromOpportunity(w, id, w.config.opportunities[id]!);
    if (!proposed) {
      result(id, "observed", "world-fact");
      continue;
    }
    const did = choose(w, [proposed], log, justStarted,undefined,day);
    if (did) chosen.push(did.id);
    result(id, did ? "accepted" : "declined", log.find((item) => item.source === proposed.choice.source)!.reason);
  }
  w.person.opportunities.length = 0;

  const nearby=plansNear(w.config.actors[w.actor]!,w.person,w.now);
  const plans = pending(nearby,w.person,w.now,w.env.circulation)
    .filter((p) => (day?.departures.get(p.key)??p.lead) <= w.now);
  const proposals = plans.map((p) => proposal(w, p.entry.action, `schedule:${p.id}`, p.entry.weight, {}, p));
  let weighed:Preference|undefined;
  const consider=(p:Proposed,id:string)=>{
    if(!preference||preference.action!==id||preference.source!==undefined&&preference.source!==p.choice.source||
      hadOpportunity||p.blocked||p.choice.route||conflicts(w,id).length||
      nearby.some(slot=>!w.person.plans[slot.key]&&w.now<slot.end&&slot.lead<w.now+w.config.actions[id]!.minutes*MINUTE))return;
    if(weighed&&weighed.proposal.choice.score>=p.choice.score)return;
    const delta=p.intention?Math.min(preference.delta,Math.max(0,preference.intentionCeiling!-p.choice.score)):preference.delta;
    weighed={proposal:p,rule:preference,delta};
  };
  const fit=(p:Proposed,aim?:Aim)=>{
    if(!day||p.blocked)return p;
    const why=day.check(p.choice,aim);
    if(why)p.blocked=why;
    return p;
  };
  for (const id of Object.keys(w.config.actions)) {
    const ordinary=autoScore(w,id,day?.hours?.[id]);
    const options=day?day.offer(id,ordinary):ordinary===null?null:{score:ordinary};
    if (!options) continue;
    // Different settings of one activity compete on their own merits.
    // A closed destination must not eliminate the version here at home.
    for(const aim of Array.isArray(options)?options:[options]){
      const def=w.config.actions[id]!;
      const p=proposal(w,id,aim.source??`autonomy:${def.auto?.need ?? id}`,aim.score,aim.place?{place:aim.place,exact:true}:{});
      if(!p.choice.route&&aim.seat)p.choice.seat=aim.seat;
      if(!p.choice.route&&aim.minutes!==undefined)p.choice.duration=spanMs(aim.minutes);
      fit(p,aim);
      consider(p,id);
      proposals.push(p);
    }
  }
  for(const c of alternatives)proposals.push(fit(proposal(w,c.action,c.source,c.score)));
  for(const c of candidates) {
    const p=fit(proposal(w,c.action,c.source,c.score));
    p.intention=c.intention;
    if(c.onCompared)p.onCompared=c.onCompared;
    // Choosing to move toward an activity is not starting or completing it.
    if(!p.choice.route)p.choice.intention=c.intention;
    if(preference?.intentionCeiling!==undefined)consider(p,c.action);
    proposals.push(p);
  }
  for (const run of w.person.suspended) {
    if(run.returnAt!==undefined)continue;
    proposals.push(fit({ choice: {
      id: run.id, source: `resume:${run.serial}`, score: (autoScore(w, run.id) ?? 0) + w.config.inertia.resume,
      resume: run, ...(run.counterpart ? { counterpart: run.counterpart } : {}),
    } }));
  }

  day?.protect?.(proposals);
  // One reconsideration can start a primary and any independently compatible side actions.
  while (proposals.length > 0) {
    const did = choose(w, proposals, log, justStarted,weighed,day);
    weighed=undefined;
    if (!did) break;
    chosen.push(did.id);
    const [selected]=proposals.splice(proposals.findIndex((p) => p.choice === did), 1);
    if(selected?.intention)for(let i=proposals.length-1;i>=0;i--)
      if(proposals[i]!.intention===selected.intention)proposals.splice(i,1);
  }
  w.person.decision = { at: w.now, triggers, candidates: log, chosen };
}
