import { bound } from "../life/attributes.ts";
import { personalSocialEvidence } from "../model/social-hearing.ts";
import type { SocialHearing, SocialSignal } from "../model/social-hearing.ts";
import { evaluateHeard, experimentalAppraisal } from "./appraisal.ts";
import type { AppraisalSubject, HeardEvent } from "./appraisal.ts";

export const subjectiveAppraisal="heard-appraisal.r1.1";
export type BeliefWeight={id:string;lens:"dignity"|"burden"|"autonomy"|"proof"|"connection"|"guard";strength:number;belowTrust?:number};
export type AppraisalBelief=BeliefWeight & {label:string};
export type SubjectiveSubject=Omit<AppraisalSubject,"goals"> & {goals:string[];beliefs:AppraisalBelief[]};

const mapped={care:"care",comfort:"care",praise:"praise",criticize:"criticize",suggest:"advice"} as const;

function programEvidence(event:HeardEvent,subject:SubjectiveSubject):SocialHearing {
  const appraisal=evaluateHeard(event,subject,experimentalAppraisal);
  if(appraisal.rules!==experimentalAppraisal) throw Error("缺少程序听取证据");
  return {signals:appraisal.evidence.flatMap(({kind,quote,via})=>{
    const signal=via==="direct-speech"?"pressure":mapped[kind as keyof typeof mapped];
    return signal===undefined ? [] : [{kind:signal,quote}];
  }),links:[]};
}

// R1.1 (#56) trial weights. Only the program supplies the subject, permission
// set, and current trust at commit; the recorded interpreter supplies quotes.
export function evaluateSubjective(event:HeardEvent, subject:SubjectiveSubject, currentTrust:number, social?:SocialHearing) {
  const {event:id,actor,timeline,at,source}=event;
  const approved=source==="program" ? programEvidence(event,subject) :
    source==="model" && social ? social : {signals:[],links:[]};
  const scoped=personalSocialEvidence(approved,event.original,event.scope??"outside");
  const candidates=new Set([...subject.goals,...subject.beliefs.map(b=>`belief:${b.id}`)]);
  const signals=scoped.signals, links=scoped.links.filter(l=>candidates.has(l.id));
  const seen=(...kinds:SocialSignal[])=>signals.some(s=>kinds.includes(s.kind));
  const uses=(lens:BeliefWeight["lens"],...kinds:SocialSignal[])=>Math.max(0,...subject.beliefs.filter(b=>b.lens===lens &&
    links.some(link=>link.id===`belief:${b.id}` && signals.some(signal=>
      kinds.includes(signal.kind) && (link.quote.includes(signal.quote) || signal.quote.includes(link.quote)))))
    .map(b=>b.strength));

  const unit=(v:number)=>Math.max(0,Math.min(1,v));
  const trust=unit(subject.trust/100), strain=1-unit(subject.ease/100), calm=unit(subject.temperament/100);
  const autonomy=unit(subject.autonomy/100);
  const warmth=seen("care","help","praise") ? .27+.32*trust+.22*strain : seen("pity") ? .14+.15*trust : 0;
  const respect=seen("respect") ? .29+.22*autonomy : 0;
  const independence=uses("autonomy","order","pressure","respect");
  const guard=Math.max(
    seen("pity") ? (.23+.52*uses("dignity","pity"))*(.86+.14*strain) : 0,
    uses("guard","care","praise","help","promise")*(1-trust)*(.53+.33*strain));
  const burden=uses("burden","help")*(.45+.37*strain)*(1-.35*trust);
  const reassurance=seen("promise") ? (.23+.22*trust)*(1-.85*uses("proof","promise")) : 0;
  const connection=uses("connection","care","respect")*(.2+.3*trust);
  const playFit=trust-.3*strain;
  const play=seen("tease") ? unit((playFit-.36)*1.55) : 0;
  const sting=seen("tease") ? unit((.49-playFit)*(.85+.46*strain)) : 0;
  const criticism=Math.max(sting,seen("criticize") ? .24+.32*strain : 0,seen("dismiss","mock") ? .49+.31*strain : 0);
  const pressure=seen("pressure","order") ? unit((seen("pressure") ? .44 : .25)+.23*autonomy+.28*independence+.16*strain) : 0;
  const goalSupport=links.some(x=>x.relation==="supports") ? .26+.20*strain : 0;
  const goalConflict=links.some(x=>x.relation==="conflicts") ? .30+.30*strain : 0;
  const support=unit(Math.max(warmth,respect*(1+.32*independence),reassurance,goalSupport)+connection*.35);

  const threshold=.09+.16*calm;
  const activate=(x:number)=>Math.max(0,x-threshold);
  const feelings={warmth:activate(support),amusement:activate(play),unease:activate(Math.max(criticism,pressure,guard,burden,goalConflict))};
  const positive=Math.max(feelings.warmth,feelings.amusement), negative=feelings.unease;
  const conflicting=positive>0 && negative>0;
  const desirability=positive===negative ? 0 : (positive>negative ? positive : -negative)*(1-.35*Math.min(positive,negative));
  const credit=Math.max(activate(warmth*.70),activate(respect),feelings.amusement,activate(reassurance),connection*.5);
  const friction=Math.max(activate(pressure),activate(guard),activate(criticism));
  const relation=(.58*credit-.64*friction)*(conflicting ? .5 : 1);
  return {event:id,actor,timeline,at,source,rules:subjectiveAppraisal as typeof subjectiveAppraisal,subject,currentTrust,evidence:{signals,links},
    dimensions:{support,criticism,pressure,play,guard,burden,goalSupport,goalConflict,conflicting,threshold},
    feelings,desirability,importance:Math.max(support,play,criticism,pressure,guard,burden,goalConflict),relation};
}

export type SubjectiveAppraisal=ReturnType<typeof evaluateSubjective>;
export function subjectiveImpact(value:SubjectiveAppraisal,scales:{moodScale:number;relationScale:number}) {
  return {mood:value.desirability*scales.moodScale,
    trust:bound(value.currentTrust+value.relation*scales.relationScale)-value.currentTrust};
}

export function subjectiveCue(value:SubjectiveAppraisal):string|undefined {
  const {feelings:{warmth,amusement,unease},dimensions:d}=value;
  const good=amusement>warmth ? "有一点想接这个玩笑" : warmth>0 ? "听进了一点好意" : "";
  const dominant=Math.max(d.criticism,d.pressure,d.guard,d.burden,d.goalConflict);
  const bad=unease<=0 ? "" : d.pressure===dominant ? "不太喜欢别人替自己决定" :
    d.burden===dominant ? "担心接受帮忙会添麻烦" : d.guard===dominant ? "还是想保持一点距离" :
    d.goalConflict===dominant ? "这提法好像跟自己的打算不合" : "这部分听着有点不舒服";
  return [good,bad].filter(Boolean).join("；") || undefined;
}
