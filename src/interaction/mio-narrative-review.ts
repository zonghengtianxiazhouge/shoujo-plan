import type { AttributeReader, SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { stateOf } from "./state.ts";

export const MIO_REVIEW = "mio.narrative-review";
const REVIEW = "mio.narrative-review.state";
type Approval = { at:number; evidence:string[]; reason:string };
function approved(raw:Json,story:StoryState,at:number):Approval {
  const d=row(raw,"evidence reason","澪的信念审查");
  if(!Array.isArray(d.evidence)||d.evidence.length!==2||d.evidence.some(x=>typeof x!=="string")||
      new Set(d.evidence).size!==2||typeof d.reason!=="string"||!d.reason.trim()||d.reason.length>240)
    throw Error("需要两项亲历依据和审批理由");
  const own=d.evidence.map(id=>story.observations.find(o=>o.id===id&&o.observer==="lead"&&o.at<=at&&o.channel==="experienced"));
  if(!own[0]?.fact||!own[1]?.fact||own[0].fact===own[1].fact||
      own.some(o=>!story.facts[Number(o!.fact!.slice(2))]?.actors.includes("lead"))||
      !own.some(o=>o?.tag==="study-help")||!own.some(o=>o?.tag==="study-tutor-return"))
    throw Error("审批需要澪本人实际经历的两次答疑");
  return {at,evidence:d.evidence as string[],reason:d.reason};
}
export function registerMioNarrativeReview(registry:SimulationRegistry) {
  registry.registerAttribute({id:REVIEW,initial:null,accepts:v=>v===null||
    Boolean(v&&typeof v==="object"&&!Array.isArray(v)&&Number.isSafeInteger(v.at)&&Array.isArray(v.evidence)&&typeof v.reason==="string")});
  // Only the in-process experiment/author command invokes review. Model output has no route here.
  registry.registerBehavior({id:MIO_REVIEW,run(ctx,raw){
    const next=approved(raw,ctx.getAttribute(STORY) as StoryState,ctx.nowMs);
    const old=ctx.getAttribute(REVIEW) as Approval|null;
    if(old&&!sameJson(old,next))throw Error("这份存档已经审批过此项信念");
    if(!old&&Object.values(stateOf(ctx).jobs).some(j=>j.actor==="lead"&&
      ["understand","express"].includes(j.task)&&["ready","running","waiting"].includes(j.status)))
      throw Error("先让澪的这轮交流结算");
    if(!old)ctx.setAttribute(REVIEW,next);
  }});
}
export function withMioReviewSnapshot(snapshot:EngineSnapshot) {
  const log=snapshot.journal.filter(h=>h.kind==="behavior"&&h.id===MIO_REVIEW);
  const story=snapshot.world.attributes[STORY] as StoryState;
  const expected=log.length?approved(log[0]!.payload,story,log[0]!.atMs):null;
  if(log.some(h=>h.atMs>snapshot.world.nowMs||!sameJson(approved(h.payload,story,h.atMs),expected))||
      !(snapshot.world.attributes[REVIEW]===undefined ? expected===null : sameJson(snapshot.world.attributes[REVIEW],expected)))
    throw Error("澪的信念与存档审批记录不一致");
  return snapshot.world.attributes[REVIEW]===undefined ?
    {...snapshot,world:{...snapshot.world,attributes:{...snapshot.world.attributes,[REVIEW]:null}}} : snapshot;
}
export function mioHelpBeliefVersion(read:AttributeReader) {
  const record=read(REVIEW) as Approval|null;
  return record ? "mio-help.approved.v1" : "mio-help.base.v1";
}
