import { json } from "../core/json.ts";
import type { LifeChange } from "../life/runtime.ts";
import type { WorldFact } from "../story/runtime.ts";
import { parameters } from "./config.ts";

// An authored assessment can deliver this feedback to each actual recipient.
// A setback describes the result, not the response a character must choose.
export function schoolFeedback(actors:string[],place:string|null,knowledge:number):WorldFact|null {
  if(knowledge>=parameters.education.expectedKnowledge) return null;
  return {tag:"study-feedback",actors,place,importance:3,
    data:json({result:"needs-review",knowledge,criterion:parameters.education.expectedKnowledge}),
    observations:actors.map(actor=>({actor,tag:"study-setback",channel:"notified"}))};
}

export function observeSchoolFeedback(change:Extract<LifeChange,{kind:"actor"}>,publish:(f:WorldFact)=>void){
  for(const f of change.facts){
    if(f.phase!=="complete"||f.action!=="school-exam") continue;
    const result=schoolFeedback([change.id],f.place,change.after.attributes.knowledge??0);
    if(result) publish(result);
  }
}
