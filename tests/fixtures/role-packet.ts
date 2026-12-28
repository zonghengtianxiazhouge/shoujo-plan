import assert from "node:assert/strict";
import {mioWorldConfig} from "../../src/content/asakura-mio.ts";
import {command,createInteractionRegistry,startInteractionWorld} from "../../src/interaction/runtime.ts";
import {BEGIN,WORK,interactionView} from "../../src/interaction/state.ts";
import {packet} from "../../src/interaction/work.ts";
import {sendStoryInput} from "../../src/story/runtime.ts";
import {fitRequest,mockSettings} from "../../src/model/tasks.ts";
import type {SpeechScope} from "../../src/model/speech-scope.ts";
import type {Json} from "../../src/core/json.ts";

// Generate a single actor's own hearing and the same outbound request that
// InteractionRunner builds. No injected memory row or experiment renderer.
export function personalPacket(input:string,scope:SpeechScope="personal",witness=false,inputBudget=8192){
  const {life,options,stories}=mioWorldConfig();
  life.actors.lead!.traits.trust=82;
  Object.assign(options.memory,{lexicalScale:.05,strengthWeight:1,relevanceWeight:1,cueFloor:1,maxChance:1});
  options.claims["flag-raised"]="蓝色的信号旗升起来了";
  const registry=createInteractionRegistry(life,stories,options);
  const e=startInteractionWorld(registry,{seed:19,startMs:Date.UTC(2026,11,6,12)});
  if(witness){
    sendStoryInput(e,{op:"register",request:"witness",id:"flag",definition:{
      id:"flag",version:1,entry:"present",deadline:5,size:"small",
      nodes:{present:{kind:"objective",start:0,end:3,branches:[{on:"done",next:"completed",tag:"flag-raised",
        observations:[{actor:"lead",channel:"witnessed",tag:"flag-raised",place:"room"}]}]}}
    }});
  }
  command(e,BEGIN,{id:"new",actor:"lead",input});
  const id={timeline:interactionView(e).timeline,task:"understand",id:"u-new"};
  command(e,WORK,{...id,op:"claim",attempt:0,refs:[]});
  command(e,WORK,{...id,op:"result",attempt:1,mode:"mock",value:{items:[],scope:scope as Json}});
  const state=interactionView(e),turn=state.turns.new!;
  const frozen=structuredClone(turn.frame);
  const request=fitRequest({defaults:{...mockSettings,inputBudget}},packet(state,options,state.jobs["v-new"]!,e));
  assert.deepEqual(turn.frame,frozen);
  return {request,turn};
}
