import type { SimulationContext } from "../../core/registry.ts";
import { trustOf } from "../../interaction/context.ts";
import { STATE } from "../../interaction/state.ts";
import type { InteractionState } from "../../interaction/types.ts";
import { project } from "../../life/attributes.ts";
import { lifeActor } from "../../life/runtime.ts";
import type { LifeConfig, Metrics } from "../../life/types.ts";
import { STORY } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";

export const portraitNote="town.daily-portraits";
type Portrait={attributes:Metrics;immediate:Metrics;lasting:Metrics;relations:Metrics;trust:number;dependency:number};
export type DailyPortraits={version:1;people:Record<string,Portrait>};
const rounded=(n:number)=>Math.round(n*10)/10;
const metrics=(values:Metrics)=>Object.fromEntries(Object.entries(values).map(([k,v])=>[k,rounded(v)]));

// A small, committed daily reading for retrospective inspection. Never a world snapshot or input to a character.
export function recordTownPortraits(life:LifeConfig,ctx:SimulationContext):void {
  const story=ctx.getAttribute(STORY) as StoryState, interaction=ctx.getAttribute(STATE) as InteractionState;
  const people:DailyPortraits["people"]={};
  for (const actor of Object.keys(life.actors)) {
    const person=lifeActor(ctx,actor), current=project(life,person,ctx.nowMs);
    people[actor]={attributes:metrics(current.attributes),immediate:metrics(current.immediate),lasting:metrics(person.mood.lasting),
      relations:metrics(story.relationships[actor]??{}),trust:rounded(trustOf(interaction,ctx,actor)),dependency:rounded(interaction.dependency[actor]??0)};
  }
  ctx.note(portraitNote,{version:1,people});
}
