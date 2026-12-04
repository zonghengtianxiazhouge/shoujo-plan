import { bound } from "../life/attributes.ts";
import type { SocialHearing, SocialSignal } from "../model/social-hearing.ts";

import type { AppraisalSubject, HeardEvent, R1Appraisal } from "./appraisal.ts";

export const subjectiveAppraisal = "heard-appraisal.r1.1";
export const beliefLenses = ["dignity","burden","autonomy","proof","connection","guard"] as const;
export type AppraisalBelief = {id:string; label:string; lens:typeof beliefLenses[number]; strength:number; source:string; belowTrust?:number};
export const beliefIsActive = (b:AppraisalBelief, trust:number) => b.strength>0 && trust<(b.belowTrust ?? Infinity);
export type SubjectiveSubject = Omit<AppraisalSubject,"goals"> & {goals:string[]; beliefs:AppraisalBelief[]};
export type SubjectiveAppraisal = Pick<R1Appraisal,"event"|"actor"|"timeline"|"at"|"source"|"desirability"|"importance"> & {
  rules:typeof subjectiveAppraisal; subject:SubjectiveSubject; evidence:SocialHearing;
  dimensions:{support:number; criticism:number; pressure:number; play:number; guard:number; burden:number;
    goalSupport:number; goalConflict:number; conflicting:boolean; threshold:number};
  feelings:{warmth:number; amusement:number; unease:number}; relation:number;
};

const unit = (v:number) => Math.min(1,Math.max(0,v));
const mapped = {care:"care",comfort:"care",praise:"praise",criticize:"criticize",suggest:"advice"} as const;
function programSignals(e:R1Appraisal["evidence"]):SocialHearing["signals"] {
  return e.flatMap(({kind,quote,via}) => {
    const signal = via==="direct-speech" ? "pressure" : mapped[kind as keyof typeof mapped];
    return signal === undefined ? [] : [{kind:signal,quote}];
  });
}

function citationCheck(event:HeardEvent, spoken:string) {
  const ranges: [number,number][] = [];
  let cursor = 0;
  const clauses = event.scope==="past" || event.scope==="outside" ? [] :
    typeof event.scope==="object" ? event.scope.personal : [event.original];
  for (const clause of clauses) {
    const at = event.original.indexOf(clause,cursor);
    if (at < 0) continue;
    cursor = at + clause.length;
    ranges.push([at,cursor]);
  }
  return (quote:string) => {
    // Repeat fragments that could refer to quoted or excluded speech are
    // uncertain; a longer literal fragment can disambiguate them.
    const first = event.original.indexOf(quote);
    if (!quote || first < 0) return false;
    for (let at=first; at>=0; at=event.original.indexOf(quote,at+1)) {
      const end=at+quote.length;
      if (spoken.slice(at,end)!==quote || !ranges.some(([a,b])=>a<=at && end<=b)) return false;
    }
    return true;
  };
}
const unique = <T>(items:T[],key:(x:T)=>string) => [...new Map(items.map(x=>[key(x),x])).values()];

export function evaluateSubjective(event:HeardEvent, subject:SubjectiveSubject, spoken:string, offline:R1Appraisal["evidence"] = []):SubjectiveAppraisal {
  const {event:id,actor,timeline,at,source} = event;
  const semantic = source==="model" ? event.social : undefined;
  const firsthand = citationCheck(event,spoken);
  const candidates = new Set([...subject.goals.map(id=>"goal:"+id),...subject.beliefs.map(b=>"belief:"+b.id)]);
  const scoped = (semantic?.signals ?? []).filter(x=>firsthand(x.quote));
  const exclusive = (a:SocialSignal,b:SocialSignal) => a==="mock" && (b==="tease" || b==="praise");
  const signals = unique(source==="program" ? programSignals(offline) :
    scoped.filter(a=>!scoped.some(b=>a.quote===b.quote && (exclusive(a.kind,b.kind) || exclusive(b.kind,a.kind)))),
    x=>x.kind+"\0"+x.quote);
  const eligible = (semantic?.links ?? []).filter(x=>candidates.has(x.id) && firsthand(x.quote));
  const links = unique(eligible.filter(a=>!eligible.some(b=>a.id===b.id && a.quote===b.quote && a.relation!==b.relation)),
    x=>x.id+"\0"+x.relation+"\0"+x.quote);
  const evidence = {signals,links};
  const seen = (...kinds:SocialSignal[]) => signals.some(s=>kinds.includes(s.kind));
  const uses = (lens:AppraisalBelief["lens"], ...kinds:SocialSignal[]) => Math.max(0,...subject.beliefs
    .filter(b=>b.lens===lens && links.some(link=>link.id==="belief:"+b.id && signals.some(signal=>
      kinds.includes(signal.kind) && (link.quote.includes(signal.quote) || signal.quote.includes(link.quote)))))
    .map(b=>b.strength));

  const trust=unit(subject.trust/100), strain=1-unit(subject.ease/100), calm=unit(subject.temperament/100);
  const autonomy=unit(subject.autonomy/100);
  const warmth = seen("care","help","praise") ? .27+.32*trust+.22*strain : seen("pity") ? .14+.15*trust : 0;
  const respect = seen("respect") ? .29+.22*autonomy : 0;
  const independence = uses("autonomy","order","pressure","respect");
  const guard = Math.max(
    seen("pity") ? (.23+.52*uses("dignity","pity"))*(.86+.14*strain) : 0,
    uses("guard","care","praise","help","promise")*(1-trust)*(.53+.33*strain));
  const burden = uses("burden","help")*(.45+.37*strain)*(1-.35*trust);
  const reassurance = seen("promise") ? (.23+.22*trust)*(1-.85*uses("proof","promise")) : 0;
  const connection = uses("connection","care","respect")*(.2+.3*trust);
  // The same ambiguous teasing can be shared play, a slight, or neither.
  const playFit = trust-.3*strain;
  const play = seen("tease") ? unit((playFit-.36)*1.55) : 0;
  const sting = seen("tease") ? unit((.49-playFit)*(.85+.46*strain)) : 0;
  const criticism = Math.max(sting, seen("criticize") ? .24+.32*strain : 0,
    seen("dismiss","mock") ? .49+.31*strain : 0);
  const pressure = seen("pressure","order") ? unit((seen("pressure") ? .44 : .25)+.23*autonomy+.28*independence+.16*strain) : 0;
  const goalSupport = links.some(x=>x.relation==="supports") ? .26+.20*strain : 0;
  const goalConflict = links.some(x=>x.relation==="conflicts") ? .30+.30*strain : 0;
  const support = unit(Math.max(warmth,respect*(1+.32*independence),reassurance,goalSupport)+connection*.35);

  // Derive feelings separately, then use the strongest in the old mood
  // slot. The weaker one moderates rather than cancelling it.
  const threshold = .09+.16*calm;
  const activate = (x:number) => Math.max(0,x-threshold);
  const feelings = {warmth:activate(support),amusement:activate(play),unease:activate(Math.max(criticism,pressure,guard,burden,goalConflict))};
  const positive = Math.max(feelings.warmth,feelings.amusement), negative = feelings.unease;
  const conflicting = positive>0 && negative>0;
  const desirability = positive===negative ? 0 : (positive>negative ? positive : -negative)*(1-.35*Math.min(positive,negative));
  // Practical consequences and reluctance to impose aren't themselves
  // evidence that the speaker is untrustworthy.
  const credit = Math.max(activate(warmth*.70),activate(respect),feelings.amusement,activate(reassurance),connection*.5);
  const friction = Math.max(activate(pressure),activate(guard),activate(criticism));
  const relation = (.58*credit-.64*friction)*(conflicting ? .5 : 1);
  return {event:id,actor,timeline,at,source,rules:subjectiveAppraisal,
    subject:{...subject,goals:[...subject.goals],beliefs:[...subject.beliefs]},evidence,
    dimensions:{support,criticism,pressure,play,guard,burden,goalSupport,goalConflict,conflicting,threshold},
    feelings,desirability,importance:Math.max(support,play,criticism,pressure,guard,burden,goalConflict),relation};
}

export function subjectiveImpact(value:SubjectiveAppraisal, trust:number, scales:{moodScale:number;relationScale:number}) {
  return {mood:value.desirability*scales.moodScale,trust:bound(trust+value.relation*scales.relationScale)-trust};
}

export function subjectiveCue(value:SubjectiveAppraisal) {
  const {feelings:{warmth,amusement,unease},dimensions:d} = value;
  const good = amusement>warmth ? "有一点想接这个玩笑" : warmth>0 ? "听进了一点好意" : "";
  const dominant = Math.max(d.criticism,d.pressure,d.guard,d.burden,d.goalConflict);
  const bad = unease<=0 ? "" : d.pressure===dominant ? "不太喜欢别人替自己决定" :
    d.burden===dominant ? "担心接受帮忙会添麻烦" : d.guard===dominant ? "还是想保持一点距离" :
    d.goalConflict===dominant ? "这提法好像跟自己的打算不合" : "这部分听着有点不舒服";
  return [good,bad].filter(Boolean).join("；") || undefined;
}
