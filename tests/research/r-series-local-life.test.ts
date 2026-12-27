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

test("不另唤醒；在原动作引擎同一次选择，四个本人确实开始、完成或放下各自的事",()=>{
  const a=townFor().start(19), watch=townFor(["needs","attention"]).start(19), acting=townFor(localLifeMechanisms).start(19);
  for(const e of [a,watch,acting])e.advanceVirtual(7*24*HOUR);
  assert.deepEqual(watch.historyBetween(0,watch.nowMs,effects),a.historyBetween(0,a.nowMs,effects));
  const facts=notes<Fact>(acting,"life.action"), decisions=notes<Decision>(acting,"life.decision"), control=notes<Decision>(watch,"life.decision");
  const trace=notes<Transition>(acting,"r3.local-intention");
  const first=decisions.find(n=>n.p.chosen.some(c=>c.source.startsWith("r3-intent:")))!;
  const sameWake=control.find(n=>n.at===first.at&&n.p.actor===first.p.actor)!;
  assert.deepEqual(sameWake.p.triggers,first.p.triggers);
  assert.notDeepEqual(sameWake.p.chosen.map(c=>c.action),first.p.chosen.map(c=>c.action));
  assert.equal(new Set(actors.map(id=>JSON.stringify(mind(acting,id).needs))).size,actors.length);
  const outcomes=actors.map(actor=>{
    const completed=facts.filter(n=>n.p.actor===actor&&n.p.intention&&n.p.phase==="complete");
    assert.ok(completed.length);
    for(const {at,p} of completed) {
      assert.ok(facts.some(n=>n.at<at&&n.p.actor===actor&&n.p.serial===p.serial&&n.p.phase==="start"&&n.p.intention===p.intention));
      assert.ok(trace.some(n=>n.at===at&&n.p.actor===actor&&n.p.id===p.intention&&n.p.to==="completed"&&n.p.serial===p.serial));
    }
    return new Set(completed.map(n=>n.p.action));
  });
  assert.ok(outcomes[0]!.has("read")&&outcomes[1]!.has("homework")&&outcomes[1]!.has("park-run"));
  assert.ok(outcomes[2]!.has("park-run")&&!outcomes[2]!.has("homework")&&outcomes[3]!.has("homework")&&!outcomes[3]!.has("park-run"));
  const travel=trace.find(n=>n.p.to==="travelling")!;
  assert.equal(travel.p.serial,null);
  assert.ok(!facts.some(n=>n.p.intention&&n.p.action==="walk"));
  assert.ok(trace.some(n=>n.p.to==="waiting")&&trace.some(n=>n.p.to==="expired"||n.p.to==="failed"));
});

test("只观测本人意愿时保留感知和提议，不把提议加入原动作竞争",()=>{
  const config={rSeriesLife:localLifeMechanisms,rSeriesAppraisal:true,rSeriesSocial:"rebooking"} as const;
  const active=officialTown(config), observer=officialTown({...config,rSeriesLifeIntentions:"observe"});
  const normal=active.start(83,"aoniwa"), observed=observer.start(83,"aoniwa");
  for(const e of [normal,observed])e.advanceVirtual(3*HOUR);
  const first=notes<Decision>(normal,"life.decision").find(n=>n.p.chosen.some(c=>c.source.startsWith("r3-intent:")))!;
  const comparison=notes<Decision>(observed,"life.decision").find(n=>n.p.actor===first.p.actor&&n.at===first.at)!;
  assert.deepEqual(comparison.p.triggers,first.p.triggers);
  assert.deepEqual(first.p.chosen.map(c=>c.action),["homework"]);
  assert.deepEqual(comparison.p.chosen.map(c=>c.action),["wash"]);
  assert.ok(notes<Transition>(observed,"r3.local-intention").some(n=>n.at<=first.at&&n.p.actor===first.p.actor&&n.p.to==="considering"));
  assert.ok(!notes<Fact>(observed,"life.action").some(n=>n.p.intention));
  assert.deepEqual(observer.restore(readManualSave(writeManualSave(observed.snapshot()))).snapshot(),observed.snapshot());
  assert.throws(()=>active.restore(observed.snapshot()),/存档|规则/u);
});

test("本人心事有真实来源；同根两次只记一次，传闻不替听者造动机；移除注意后的实际动作变晚",()=>{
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
    sendStoryInput(e,{op:"tell",request:"pass-study-note",actor:"shiori",to:"chinatsu",observation:own[0]!.id});
    e.advanceVirtual(3*HOUR);
    const homework=notes<Fact>(e,"life.action").find(n=>n.p.actor==="shiori"&&n.p.action==="homework"&&n.p.phase==="start")!;
    return {t,e,own,homework};
  };
  const {t,e,own,homework}=build(true), without=build(false);
  const root=own[0]!.fact, ref=own[0]!.id;
  const told=storyView(e).observations.find(o=>o.observer==="chinatsu"&&o.source===ref)!;
  assert.equal(told.channel,"told");
  assert.deepEqual(mind(e,"shiori").concerns.filter(c=>c.root===root).map(c=>c.ref),[ref]);
  for(const actor of actors.filter(a=>a!=="shiori"))assert.ok(!mind(e,actor).concerns.some(c=>c.root===root||c.ref===told.id));
  assert.equal(mind(e,"shiori").focus,ref);
  assert.equal(mind(without.e,"shiori").focus,null);
  assert.ok(homework.at<without.homework.at);
  const choice=notes<Transition>(e,"r3.local-intention").find(n=>n.at===homework.at&&n.p.id===homework.p.intention&&n.p.to==="doing")!;
  assert.equal(choice.p.basis,ref);
  const bank=notes<{actor:string;ref:string;stream:string}>(e,assessedEvent);
  assert.equal(bank.filter(n=>n.p.stream==="experience"&&n.p.actor==="shiori").length,1);
  const snapshot=e.snapshot(), foreign=mind(e,"shiori");
  foreign.concerns[0]!.ref=told.id;
  foreign.focus=told.id;
  snapshot.world.attributes[localMindKey("shiori")]=json(foreign);
  assert.throws(()=>t.restore(readManualSave(writeManualSave(snapshot))),/自主生活记录缺少本人依据：shiori/u);
});

test("暂停不推进思考；跨日存读后意愿、活动和原世界结算完全等同",()=>{
  const t=townFor(localLifeMechanisms), e=t.start(83);
  e.advanceVirtual(46*HOUR);
  e.setPaused(true);
  const snapshot=e.snapshot();
  assert.equal(e.advanceOnline(12*HOUR),0);
  assert.deepEqual(e.snapshot(),snapshot);
  const reopened=t.restore(readManualSave(writeManualSave(snapshot)));
  assert.deepEqual(reopened.snapshot(),snapshot);
  for(const active of [e,reopened]) {active.setPaused(false);active.advanceVirtual(36*HOUR);}
  assert.deepEqual(reopened.snapshot(),e.snapshot());
  assert.throws(()=>townFor().restore(e.snapshot()),/请选择当前正式小镇存档/u);
});
