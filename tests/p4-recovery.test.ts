import assert from "node:assert/strict";
import test,{type TestContext} from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { MINUTE } from "../src/life/types.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { interactionLife,interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { rank } from "../src/interaction/memory.ts";
import { command,createInteractionRegistry,restoreInteractionWorld,startInteractionWorld } from "../src/interaction/runtime.ts";
import { BEGIN,STATE,interactionView } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { mockSettings } from "../src/model/tasks.ts";
import { knownBy } from "../src/story/ledger.ts";
import { sendStoryInput,storyView } from "../src/story/runtime.ts";

// Exercise shared source and snapshot guards without a player connection.
function queue(t:TestContext){
  const life=interactionLife(),options=interactionOptions();
  life.actors.lead!.traits.trust=80;
  const registry=createInteractionRegistry(life,campusStories(),options);
  const engine=startInteractionWorld(registry,{startMs:Date.UTC(2026,11,7,7),seed:77},"jobs");
  const state=()=>interactionView(engine);
  const restore=(snapshot=engine.snapshot())=>restoreInteractionWorld(registry,life,options,snapshot);
  function run(){
    const worker=new InteractionRunner(engine,options,{defaults:mockSettings},{mock:interactionMock});
    t.after(()=>worker.close());
    return worker;
  }
  return {engine,options,state,restore,run,
    say:(id:string,input:string)=>command(engine,BEGIN,{id,input,actor:"lead"})};
}

test("只转述发给本人的那一条通知，不能借邻近事件补全原因",t=>{
  for(const explain of [true,false]){
    const q=queue(t);
    const notices=["class-canceled",...explain?["closure-explained"]:[]].map(tag=>({actor:"lead",channel:"notified",tag}));
    sendStoryInput(q.engine,{op:"register",request:"privacy",id:"school",definition:{id:"notice",version:1,
      size:"small",entry:"inspection",deadline:10,nodes:{
        inspection:{kind:"objective",start:0,end:1,branches:[{on:"done",tag:"building-inspection",next:"notice"}]},
        notice:{kind:"objective",start:1,end:3,branches:[{on:"done",tag:"class-canceled",observations:notices,next:"completed"}]},
      }}});
    q.engine.advanceVirtual(MINUTE);
    const {memories,timeline}=q.state(),at=q.engine.nowMs;
    const clues=rank(memories.lead!,{actor:"lead",timeline,at},"校舍安全检查",q.options.memory);
    assert.equal(clues.some(({m})=>m.text.includes("校舍安全检查")),explain);
    assert.ok(!memories.friend!.some(m=>m.text.includes("停课")));
    const [lesson]=knownBy(storyView(q.engine),"lead",at);
    sendStoryInput(q.engine,{op:"tell",request:"relay",actor:"lead",to:"friend",observation:lesson!.id});
    const heard=q.state().memories.friend!.at(-1)!.text;
    assert.match(heard,/转述.*取消/);
    assert.doesNotMatch(heard,/检查/);
  }
});

test("坏的记忆归属、私有字段、跨日证据和丢失唤醒事件都让导入整体失败",async t=>{
  const q=queue(t);
  q.say("check","你好");
  await q.run().run();
  q.engine.advanceVirtual(2*DAY_MS);
  const original=q.engine.snapshot();
  const corruptions:Record<string,(state:InteractionState)=>void>={
    owner:s=>{s.memories.lead![0]!.actor="friend";},
    privateProfile:s=>{s.turns.check!.frame!.profile[2]="幕后检查校舍";},
    invisible:s=>{
      const page=Object.values(s.pages).find(p=>p.frame.evidence.length)!;
      Object.assign(page.frame.evidence[0]!,{privateFact:"不可见"});
    },
    wrongDay:s=>{
      const [a,b]=Object.values(s.pages).filter(p=>p.actor==="lead");
      a!.frame.evidence=b!.frame.evidence;
    },
    missingDelivery:s=>{delete s.jobs["v-check"];},
  };
  for(const [issue,change] of Object.entries(corruptions)){
    const copy=structuredClone(original);
    change(copy.world.attributes[STATE] as InteractionState);
    assert.throws(()=>q.restore(copy),issue);
  }
  const events=original.world.events.filter(e=>e.id!=="interaction.calendar");
  assert.throws(()=>q.restore({...original,world:{...original.world,events}}));
  assert.ok(knownBy(storyView(q.restore()),"lead",q.engine.nowMs).length>0);
});
