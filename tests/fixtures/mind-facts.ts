import { publishWorldFact } from "../../src/story/runtime.ts";
import { town } from "./lived-stories.ts";

// A controlled prerequisite for testing later choices, never a production or model-run input.
const peers={ "shared-notes":"shiori","friend-heard":"chinatsu","work-split-signed":"rina" } as const;
type Event="campus-incident"|"class-peer-held"|"budget-week-family"|"study-independent"|keyof typeof peers|"friend-distance-kept"|"friend-returned"|"friend-contact-chosen"|"budget-steady"|"campus-safe"|"studies-steady";
town.registry.registerBehavior({id:"test.mind-progress",run(ctx,value){
  const tag=String(value),peer=peers[tag as keyof typeof peers];
  const actors=peer?["lead",peer]:["lead"];
  publishWorldFact(ctx,town.config.life,{tag,actors,place:null,data:null,importance:3,observations:actors.map(actor=>({
    actor,channel:"experienced",tag:tag==="work-split-signed"?"work-split-"+(actor==="lead"?"mio":"rina"):
      actor==="chinatsu"?"friend-heard-chi":tag
  }))},(target,story,first)=>town.bridge.observed(target,town.config.life,story,first));
}});
export function given(e:ReturnType<typeof town.start>,...facts:Event[]){
  for(const fact of facts)e.runBehavior("test.mind-progress",fact);
}
