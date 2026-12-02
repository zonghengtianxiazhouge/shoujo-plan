import { mioWorldConfig } from "../../src/content/asakura-mio.ts";
import { createInteractionRegistry, startInteractionWorld } from "../../src/interaction/runtime.ts";
import { sendStoryInput } from "../../src/story/runtime.ts";

export const question = "你今天看见蓝色的信号旗了吗？";
export type Scenario = "remembered" | "absent" | "unseen" | "forgotten";

// Scenario labels stay in the harness. The runner gets only its normal P4 packet.
export function subjectiveWorld(scenario: Scenario) {
  const {life,options,stories} = mioWorldConfig();
  life.actors.lead!.traits.trust = 82;
  life.actors.friend!.place = life.actors.lead!.place = "room";
  options.claims["flag-raised"] = "蓝色的信号旗升起来了";
  Object.assign(options.memory, {lexicalScale:.05, strengthWeight:1, relevanceWeight:1,
    cueFloor:1, maxChance:scenario === "forgotten" ? 0 : 1});
  const registry = createInteractionRegistry(life,stories,options);
  const engine = startInteractionWorld(registry,{seed:19,startMs:Date.UTC(2026,11,6,12)});
  if (scenario !== "absent") {
    const observers = scenario === "unseen" ? ["friend"] : ["friend","lead"];
    sendStoryInput(engine,{op:"register",request:"flag-event",id:"flag-event",definition:{
      id:"flag-event",version:1,entry:"raised",size:"small",deadline:10,nodes:{
        raised:{kind:"objective",start:0,end:3,branches:[{on:"done",next:"completed",tag:"flag-raised",
          observations:observers.map(actor=>({actor,channel:"witnessed",tag:"flag-raised",place:"room"}))}]}
      }
    }});
  }
  return {engine,registry,life,options};
}
