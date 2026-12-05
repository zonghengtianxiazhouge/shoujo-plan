import { DAY_MS } from "../core/clock.ts";
import type { Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import { lifeActor } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import { knownBy } from "../story/ledger.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import type { InteractionState, Job, Page } from "./types.ts";
import { protectedObservation } from "./private-dialogue.ts";
import { row } from "../story/schema.ts";

export const reflectionEdition="r6-independent-reflection.v1";
export const reflectionNote="r-series.reflection-outcome";
export const reflectionSkipNote="r-series.reflection-skipped";
export const reflectionJobId=(page:string)=>"reflect-"+page;
export type ReflectionOption={key:string;label:string;ref:string};

export function reflectionOptions(life:LifeConfig,s:InteractionState,story:StoryState,page:Page):ReflectionOption[] {
  const rules=life.personal?.[page.actor];
  if(!rules||!page.frame.dossier)return [];
  const end=(page.day+1)*DAY_MS;
  const observations=story.observations.filter(o=>o.observer===page.actor&&o.at<end);
  const eligible=new Map(s.memories[page.actor]!.slice(0,page.frame.dossier.memoryCursor)
    .filter(m=>m.actor===page.actor&&m.timeline===s.timeline&&m.at>=page.day*DAY_MS&&m.at<end).map(m=>[m.ref,m]));
  return page.frame.evidence.flatMap(e=>{
    const memory=eligible.get(e.ref);
    if(!memory)return [];
    const o=memory.source==="claim"&&/^k-\d+$/u.test(memory.original)?observations[Number(memory.original.slice(2))]:undefined;
    const observation=o&&o.order<page.frame.dossier!.observationCursor&&o.at===memory.at&&o.channel!=="witnessed"&&
      !protectedObservation(story,o) ? o : undefined;
    return rules.goals.filter(g=>memory.source==="activity"&&g.actions.some(a=>memory.text==="亲历：完成了"+life.actions[a]!.label)||
      observation&&g.claims?.includes(observation.tag)).map(({key,label})=>({key,label,ref:e.ref}));
  });
}

export function reflectionChoice(raw:Json,options:readonly ReflectionOption[]):{key:string;ref:string}|null {
  const {goal}=row(raw,"goal","本人反思候选");
  if(goal===null)return null;
  const pick=row(goal,"key ref","反思目标和本人依据");
  const option=options.find(o=>o.key===pick.key&&o.ref===pick.ref);
  if(!option)throw Error("反思候选不在此人已获知的目标证据范围内");
  return {key:option.key,ref:option.ref};
}

export function settleReflection(life:LifeConfig,ctx:SimulationContext,s:InteractionState,job:Job,page:Page,raw:Json) {
  const options=reflectionOptions(life,s,ctx.getAttribute(STORY) as StoryState,page).filter(o=>job.refs.includes(o.ref));
  const goal=reflectionChoice(raw,options);
  if(goal){
    const p=lifeActor(ctx,page.actor);
    if(!p.development)throw Error("这位人物还没有可接收的本地目标");
    p.development.reflection={...goal,day:page.day,outlet:"reflection"};
    ctx.setAttribute("life.person."+page.actor,p);
    ctx.note("intention.proposed",{actor:page.actor,...p.development.reflection});
  }
  ctx.note(reflectionNote,{actor:page.actor,page:job.owner,goal});
}

export function withoutDiaryProposal(raw:Json){
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return raw;
  const {goal:_,...diary}=raw;
  return diary;
}

// The existing diary may nominate one preference. A bad or late nomination is discarded separately from the diary.
export function dailyReflection(life: LifeConfig, ctx: SimulationContext, s: InteractionState, job: Job, page: Page, raw: Json) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Object.hasOwn(raw,"goal") || !page.goalMenu) return raw;
  const {goal:proposal,...content} = raw;
  if (proposal === null) return content;
  const reject = () => { ctx.note("intention.proposal-ignored",{actor:page.actor,day:page.day}); return content; };
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal) ||
      Object.keys(proposal).sort().join() !== "key,ref" || typeof proposal.ref !== "string" ||
      !job.refs.includes(proposal.ref) || !page.goalMenu.some(g => g.key === proposal.key) ||
      ctx.nowMs >= job.created + DAY_MS) return reject();
  const goal = life.personal?.[page.actor]?.goals.find(g => g.key === proposal.key);
  const m = s.memories[page.actor]!.find(x => x.ref === proposal.ref);
  const p = lifeActor(ctx,page.actor);
  if (!p.development || !goal || !m || m.at >= job.created || Math.floor(m.at/DAY_MS) !== page.day) return reject();
  const lived = m.source === "activity" && goal.actions.some(action => m.text === "亲历：完成了"+life.actions[action]!.label);
  const known = m.source === "claim" && goal.claims && knownBy(ctx.getAttribute(STORY) as StoryState,page.actor,job.created-1)
    .some(o => o.id === m.original && goal.claims!.includes(o.tag));
  if (!lived && !known) return reject();
  p.development.reflection = {key:goal.key,day:page.day,ref:m.ref};
  ctx.setAttribute("life.person."+page.actor,p);
  ctx.note("intention.proposed",{actor:page.actor,...p.development.reflection});
  return content;
}
