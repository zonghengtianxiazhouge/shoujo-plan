import {knownBy} from "../../src/story/ledger.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../../src/app/town-session.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { json } from "../../src/core/json.ts";
import { assessedEvent } from "../../src/interaction/lived-appraisal.ts";
import { HOUR } from "../../src/life/types.ts";
import type { Fact } from "../../src/life/types.ts";
import { localLifeMechanisms,localMindKey } from "../../src/r3/local-life.ts";
import type { LocalLifeMechanism,LocalMind } from "../../src/r3/local-life.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { publishWorldFact,sendStoryInput,storyView } from "../../src/story/runtime.ts";

type Decision={actor:string;triggers:string[];chosen:{action:string;source:string}[]};
type Transition={actor:string;id:string;to:string;basis:string|null;action:string|null;serial:number|null;strength:number};
const actors=["lead","chinatsu","rina","shiori"];
const notes=<T>(e:SimulationEngine,id:string)=>e.historyBetween(0,e.nowMs,new Set([id])).filter(n=>n.kind==="note")
  .map(n=>({at:n.atMs,p:n.payload as T}));
const mind=(e:SimulationEngine,actor:string)=>e.attribute(localMindKey(actor)) as LocalMind;
const townFor=(rSeriesLife?:readonly LocalLifeMechanism[])=>officialTown({rSeriesAppraisal:true,...(rSeriesLife?{rSeriesLife}:{})});
const effects=new Set(["life.action","life.decision","life.schedule","life.wake","life.decide"]);

const selected=(e:SimulationEngine)=>notes<Decision>(e,"life.decision");
const pairedChoice=(main:SimulationEngine,control:SimulationEngine)=>{
  const choice=selected(main).find(d=>d.p.chosen.some(c=>c.source.startsWith("r3-intent:")))!;
  const sibling=selected(control).find(d=>d.at===choice.at&&d.p.actor===choice.p.actor)!;
  assert.deepEqual(choice.p.triggers,sibling.p.triggers);
  const alternatives=[choice,sibling].map(d=>d.p.chosen.map(c=>c.action));
  assert.notDeepEqual(alternatives[0],alternatives[1]);
  return {at:choice.at,actor:choice.p.actor,alternatives};
};

test("同种子三路七天：感知不额外唤醒，实际选择要有完整行动和本人流水",()=>{
  const run=(rules?:readonly LocalLifeMechanism[])=>{
    const e=townFor(rules).start(19);
    e.advanceVirtual(7*24*HOUR);
    return e;
  };
  const plain=run(),sensing=run(["needs","attention"]),life=run(localLifeMechanisms);
  assert.deepEqual(plain.historyBetween(0,plain.nowMs,effects),sensing.historyBetween(0,sensing.nowMs,effects));
  pairedChoice(life,sensing);
  const facts=notes<Fact>(life,"life.action"),trace=notes<Transition>(life,"r3.local-intention");
  const needs=new Set(actors.map(id=>JSON.stringify(mind(life,id).needs)));
  assert.equal(needs.size,4);
  for(const [who,required,blocked] of [["lead",["read"],null],["chinatsu",["homework","park-run"],null],
    ["rina",["park-run"],"homework"],["shiori",["homework"],"park-run"]] as const){
    const personal=facts.filter(n=>n.p.actor===who&&n.p.intention);
    const done=personal.filter(n=>n.p.phase==="complete");
    for(const action of required)assert.ok(done.some(d=>d.p.action===action),who+":"+action);
    if(blocked)assert.ok(!done.some(d=>d.p.action===blocked));
    for(const {at,p} of done){
      assert.ok(personal.some(n=>n.at<at&&n.p.serial===p.serial&&n.p.phase==="start"&&n.p.intention===p.intention));
      assert.ok(trace.some(n=>n.at===at&&n.p.actor===who&&n.p.id===p.intention&&n.p.to==="completed"&&n.p.serial===p.serial));
    }
  }
  assert.equal(trace.find(n=>n.p.to==="travelling")?.p.serial,null);
  assert.ok(!facts.some(n=>n.p.intention&&n.p.action==="walk"));
  assert.ok(trace.some(n=>n.p.to==="waiting")&&trace.some(n=>n.p.to==="expired"||n.p.to==="failed"));
});

test("只观测：提议存在但不能抢走洗漱的机会",()=>{
  const config={rSeriesLife:localLifeMechanisms,rSeriesAppraisal:true,rSeriesSocial:"rebooking"} as const;
  const active=officialTown(config), observer=officialTown({...config,rSeriesLifeIntentions:"observe"});
  const normal=active.start(83,"aoniwa"), observed=observer.start(83,"aoniwa");
  for(const e of [normal,observed])e.advanceVirtual(3*HOUR);
  const {at,actor,alternatives}=pairedChoice(normal,observed);
  assert.deepEqual(alternatives,[["homework"],["wash"]]);
  const proposals=notes<Transition>(observed,"r3.local-intention");
  assert.ok(proposals.some(n=>n.at<=at&&n.p.actor===actor&&n.p.to==="considering"));
  assert.equal(notes<Fact>(observed,"life.action").filter(n=>n.p.intention).length,0);
  const saved=readManualSave(writeManualSave(observed.snapshot()));
  assert.deepEqual(observer.restore(saved).snapshot(),observed.snapshot());
  assert.throws(()=>active.restore(saved),/存档|规则/);
});

const build=(withAttention:boolean)=>{
  const t=townFor(withAttention?localLifeMechanisms:["needs","intentions"]), life=t.config.life;
  t.registry.registerBehavior({id:"test.school-lag",run(ctx){
    publishWorldFact(ctx,life,{tag:"school-lag",actors:["shiori"],place:null,data:null,importance:3,observations:[
      {actor:"shiori",tag:"school-lag",channel:"experienced"},
      {actor:"shiori",tag:"school-lag",channel:"experienced"},
    ]},(target,story,first)=>t.bridge.observed(target,life,story,first));
  }});
  const e=t.start(19);
  e.advanceVirtual(HOUR);
  e.runBehavior("test.school-lag",null);
  const own=storyView(e).observations.filter(o=>o.observer==="shiori"&&o.tag==="school-lag");
  assert.equal(own.length,2);
  const ref=knownBy(storyView(e),"shiori",e.nowMs).find(o=>o.tag==="school-lag")!;
  sendStoryInput(e,{op:"tell",request:"pass-study-note",actor:"shiori",to:"chinatsu",observation:ref.id});
  e.advanceVirtual(3*HOUR);
  const homework=notes<Fact>(e,"life.action").find(n=>n.p.actor==="shiori"&&n.p.action==="homework"&&n.p.phase==="start")!;
  return {t,e,own,homework};
};

test("同根亲历和转述：只有本人聚焦于此并提前做作业",()=>{
  const {e,t,own,homework}=build(true),baseline=build(false);
  const {id:ref,fact:root}=own[0]!;
  const report=storyView(e).observations.find(o=>o.observer==="chinatsu"&&o.source===ref)!;
  assert.equal(report.channel,"told");
  for(const actor of actors){
    const concerns=mind(e,actor).concerns.filter(c=>c.root===root||c.ref===report.id);
    assert.deepEqual(concerns.map(c=>c.ref),actor==="shiori"?[ref]:[]);
  }
  const focus=mind(e,"shiori");
  assert.deepEqual([focus.focus,mind(baseline.e,"shiori").focus],[ref,null]);
  assert.ok(homework.at<baseline.homework.at);
  const doing=notes<Transition>(e,"r3.local-intention").filter(n=>n.at===homework.at&&n.p.id===homework.p.intention&&n.p.to==="doing");
  assert.deepEqual(doing.map(r=>r.p.basis),[ref]);
  const experience=notes<{actor:string;stream:string}>(e,assessedEvent);
  assert.equal(experience.filter(n=>n.p.stream==="experience"&&n.p.actor==="shiori").length,1);
  const bad=e.snapshot();
  focus.concerns[0]!.ref=report.id;focus.focus=report.id;
  bad.world.attributes[localMindKey("shiori")]=json(focus);
  assert.throws(()=>t.restore(readManualSave(writeManualSave(bad))),/自主生活记录缺少本人依据：shiori/);
});

test("暂停时刻落盘，恢复后分段跨日追到同一个动作",()=>{
  const town=townFor(localLifeMechanisms),live=town.start(83);
  live.advanceVirtual(46*HOUR);
  live.setPaused(true);
  const before=live.snapshot();
  const restored=town.restore(readManualSave(writeManualSave(before)));
  for(const e of [live,restored]){
    assert.equal(e.advanceOnline(12*HOUR),0);
    assert.deepEqual(e.snapshot(),before);
    e.setPaused(false);
  }
  for(const n of [1,35]){
    live.advanceVirtual(n*HOUR);restored.advanceVirtual(n*HOUR);
    assert.deepEqual(restored.snapshot(),live.snapshot());
  }
  assert.throws(()=>townFor().restore(live.snapshot()),/存档/);
});
