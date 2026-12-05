import { project } from "../life/attributes.ts";
import type { SimulationContext } from "../core/registry.ts";
import { lifeActor } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import type { AppraisalOffer } from "../model/social-hearing.ts";
import { json, materialFingerprint, sameJson } from "../core/json.ts";
import { activeGoalLabels, trustOf } from "./context.ts";
import type { InteractionOptions, InteractionState, Turn } from "./types.ts";
import type { AppraisalBelief, SubjectiveSubject } from "./subjective-appraisal.ts";

export const hearingEdition=(mode:InteractionOptions["rSeriesHearing"])=>mode===true ? "r-series-hearing.v2" : "r-series-hearing.v1";
export const hearingBindNote="r-series.hearing-bound";
export type HearingFrame={actor:string;at:number;author:string;belief:string|null;offer:AppraisalOffer;subject?:SubjectiveSubject};

export function usesBoundedHearing(config:InteractionOptions,t:Turn) {
  return Boolean(config.rSeriesHearing && t.input!==null && !t.choice);
}

function appraisalBeliefs(config:InteractionOptions,actor:string,belief:string|null,trust:number):AppraisalBelief[] {
  const canon=config.personaDossiers![actor]!;
  const n=canon.narrative, label=belief && n?.beliefs[belief];
  return [...canon.appraisalBeliefs??[],...(n?.beliefWeight&&label ? [{...n.beliefWeight,label}] : [])]
    .filter(b=>b.strength>0 && trust<(b.belowTrust??Infinity));
}
const beliefMenu=(items:readonly AppraisalBelief[])=>items.map(({id,label})=>({id:`belief:${id}`,label}));

export function validHearingSubject(config:InteractionOptions,frame:HearingFrame):boolean {
  const subject=frame.subject;
  if (config.rSeriesHearing!==true) return subject===undefined;
  return !!subject && [subject.ease,subject.trust,subject.temperament,subject.autonomy]
    .every(n=>Number.isFinite(n) && n>=0 && n<=100) &&
    sameJson(subject.goals,frame.offer.goals.map(g=>g.id)) &&
    sameJson(json(subject.beliefs),json(appraisalBeliefs(config,frame.actor,frame.belief,subject.trust))) &&
    sameJson(json(frame.offer.beliefs),json(beliefMenu(subject.beliefs)));
}

export function bindHearingFrame(life:LifeConfig, config:InteractionOptions, ctx:SimulationContext, s:InteractionState,t:Turn) {
  const canon=config.personaDossiers![t.actor]!;
  const narrative=canon.narrative;
  const belief=narrative?.selectBelief(ctx.getAttribute)??null;
  const person=lifeActor(ctx,t.actor);
  const ease=project(life,person,ctx.nowMs).immediate.ease??50;
  const trust=trustOf(s,ctx,t.actor);
  const goals=activeGoalLabels(life,config,ctx,t.actor).map((label,i)=>({id:`goal:active-${i}`,label}));
  const subject=config.rSeriesHearing===true ? {ease,trust,temperament:person.traits.ease??50,autonomy:person.traits.resolve??50,
    goals:goals.map(g=>g.id),beliefs:appraisalBeliefs(config,t.actor,belief,trust)} : undefined;
  const frame:HearingFrame={actor:t.actor,at:ctx.nowMs,author:canon.version,belief,offer:{
    beliefs:subject ? beliefMenu(subject.beliefs) : belief ? [{id:"belief:help",label:narrative!.beliefs[belief]!}] : [],
    goals,
    relation:trust<config.bands[0]?"戒备":trust<config.bands[1]?"相处过":"信任",
    mood:ease<config.bands[0]?"紧绷":ease<config.bands[1]?"平静":"放松",
  },...(subject ? {subject} : {})};
  ctx.note(hearingBindNote,{owner:t.id,hash:materialFingerprint(frame)});
  return frame;
}
