import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../../src/app/town-session.ts";
import { HOUR,MINUTE } from "../../src/life/types.ts";
import { lifeActor } from "../../src/life/runtime.ts";
import { nextVirtualMidnight } from "../../src/core/clock.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { memorySources } from "../../src/interaction/memory-sources.ts";
import { command } from "../../src/interaction/runtime.ts";
import { WORK,interactionView } from "../../src/interaction/state.ts";
import { readManualRecord,writeManualSave } from "../../src/storage/schemas.ts";
import type { TimelineOrigin } from "../../src/storage/timeline.ts";
import { publishWorldFact,sendStoryInput,storyView } from "../../src/story/runtime.ts";

const branch=(n:number,parent:string|null=null,forkAt:number|null=null):TimelineOrigin=>
  ({id:"life-"+String(n).padStart(32,"0"),parent,forkAt});
const recent=(e:SimulationEngine,actor:string)=>({at:e.nowMs,actor,
  memoryCursor:interactionView(e).memories[actor]!.length,observationCursor:storyView(e).nextObservation});
function setup() {
  const town=officialTown({rSeriesContext:{recentTurns:30}}),life=town.config.life;
  town.options.claims["memory-test-notes"]="窗边的红布封面笔记";
  town.options.claims["memory-test-hidden"]="红布封面笔记夹着一枚秘密金属书签";
  town.options.claims["memory-test-witness"]="书签从红布封面笔记滑落";
  town.registry.registerBehavior({id:"test.memory-fact",run(ctx,what){
    const tag=what==="secret"?"memory-test-hidden":what==="witness"?"memory-test-witness":"memory-test-notes";
    const actor=what==="secret"?"shiori":"lead";
    publishWorldFact(ctx,life,{tag,place:lifeActor(ctx,actor).place,actors:[actor],importance:4,
      data:{public:true,notes:"此字段不授予知情，模型不能从中取词。"},
      observations:[{actor,tag,channel:what==="witness"?"witnessed":"experienced"}]},
      (c,s,first)=>town.bridge.observed(c,life,s,first));
  }});
  return town;
}

import {knownBy} from "../../src/story/ledger.ts";

function sources(t:ReturnType<typeof setup>,e:SimulationEngine,b:TimelineOrigin,actor:string,
  purpose:"association"|"practice"|"diary"|"dialogue",cut=recent(e,actor)){
  const saved=readManualRecord(writeManualSave(e.snapshot(),b));
  assert.deepEqual(saved.timeline,b);
  return memorySources({snapshot:saved.snapshot,timeline:b},{...cut,branch:b.id,purpose},t.config.life,t.options);
}

test("同一事的转述和日记只有一个根，重复发生的新事件才是独立经验",()=>{
  const t=setup(),e=t.start(19),b=branch(6);
  e.advanceVirtual(HOUR);
  e.runBehavior("test.memory-fact","own");
  const first=knownBy(storyView(e),"lead",e.nowMs).find(o=>o.tag==="memory-test-notes")!;
  assert.match(first.id,/^k-/);
  sendStoryInput(e,{op:"tell",request:"share-the-same-notes",actor:"lead",to:"chinatsu",observation:first.id});
  e.advanceVirtual(MINUTE);
  e.runBehavior("test.memory-fact","own");
  e.advanceVirtual(nextVirtualMidnight(e.nowMs)-e.nowMs);
  const s=interactionView(e), [pageId,page]=Object.entries(s.pages).find(([,p])=>p.actor==="lead")!;
  const original=s.memories.lead!.find(m=>m.at===first.learnedAt&&m.text.includes("红布封面"))!;
  assert.ok(page.frame.evidence.some(r=>r.ref===original.ref));
  const task={id:pageId,task:"daily",timeline:s.timeline};
  command(e,WORK,{...task,op:"claim",attempt:0,refs:[original.ref]});
  const fabricated="把笔记改写成亲手造了一艘船。";
  command(e,WORK,{...task,op:"result",attempt:1,mode:"model",
    value:{diary:"看见了红布封面。",refs:[original.ref],summaries:[{text:fabricated,refs:[original.ref]}]}});
  const entries=(actor:string,purpose:"diary"|"practice")=>
    sources(t,e,b,actor,purpose).items.filter(x=>x.text.includes("红布封面"));
  const own=entries("lead","diary"),told=entries("chinatsu","diary").find(item=>item.channel==="told")!;
  assert.equal(own.length,3);
  assert.equal(own[0]!.detail,"gist");
  assert.equal(own[2]!.channel,"derived");
  for(const other of [told,own[2]!])assert.deepEqual(other.roots,own[0]!.roots);
  assert.notDeepEqual(own[1]!.roots,own[0]!.roots);
  assert.ok(own.every(item=>!item.text.includes(fabricated)&&!item.utterance));
  assert.deepEqual(entries("chinatsu","practice"),[]);
});
