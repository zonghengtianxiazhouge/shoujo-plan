import { project } from "../life/attributes.ts";
import { lifeActor } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { InteractionOptions, InteractionState, Turn } from "./types.ts";
import { activeGoals, trustOf } from "./context.ts";
import type { AppraisalOffer } from "../model/social-hearing.ts";
import { subjectiveAppraisal, beliefIsActive } from "./subjective-appraisal.ts";

export const subjectiveTurn = (config:InteractionOptions,t:Turn) =>
  config.appraisalRules === subjectiveAppraisal && !t.choice && Boolean(config.cards?.[t.actor]);
export const eligibleBeliefs = (config:InteractionOptions, actor:string, trust:number) =>
  (config.appraisalBeliefs?.[actor] ?? []).filter(b => beliefIsActive(b,trust));
export function makeAppraisalOffer(life:LifeConfig, config:InteractionOptions, ctx:SimulationContext, s:InteractionState, t:Turn):AppraisalOffer {
  const trust = trustOf(s,ctx,t.actor), ease = project(life,lifeActor(ctx,t.actor),ctx.nowMs).immediate.ease ?? 50;
  return {
    beliefs:eligibleBeliefs(config,t.actor,trust).map(b=>({id:"belief:"+b.id,label:b.label})),
    goals:activeGoals(life,config,ctx,t.actor).map(g=>({id:"goal:"+g.id,label:g.label})),
    relation:trust < config.bands[0] ? "戒备" : trust < config.bands[1] ? "相处过" : "信任",
    mood:ease < config.bands[0] ? "紧绷" : ease < config.bands[1] ? "平静" : "放松",
  };
}
