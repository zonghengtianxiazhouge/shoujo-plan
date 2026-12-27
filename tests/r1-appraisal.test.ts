import assert from "node:assert/strict";
import test from "node:test";
import { assembleTown, officialTown } from "../src/app/town-session.ts";
import { interactionDefaults } from "../src/content/interaction-defaults.ts";
import { townLife } from "../src/content/town/life.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { evaluateHeard, experimentalAppraisal, heardImpact } from "../src/interaction/appraisal.ts";
import type { AppraisalSubject, HeardEvent } from "../src/interaction/appraisal.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN, STATE, WORK, interactionView } from "../src/interaction/state.ts";
import { packet } from "../src/interaction/work.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import type { Json } from "../src/core/json.ts";
import { mockSettings, requestFor } from "../src/model/tasks.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import type { Meaning } from "../src/model/language.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { MINUTE } from "../src/life/types.ts";

const start = (enhanced = true) => {
  // Both arms are isolated studies. An empty officialTown() would instead
  // install the full school, travel and mind systems only in the control.
  const life = townLife();
  life.id += ".appraisal-study";
  const town = assembleTown(life,interactionDefaults(),enhanced ? {appraisalRules:experimentalAppraisal} : {});
  const e = town.start(undefined,"aoniwa");
  e.advanceVirtual(60*MINUTE);
  return {town,e};
};
const subject: AppraisalSubject = {trust:12,ease:32,temperament:30,autonomy:67,goals:[]};
const basic: HeardEvent = {event:"talk",actor:"lead",timeline:"one-line",at:4050,original:"你辛苦了，但你必须跟我走。",source:"model",
  items:[{kind:"care",quote:"你辛苦了"},{kind:"request",quote:"你必须跟我走"}],scope:"personal"};
const choose = {type:"offer",key:"read"} as const;
const enter = (e: ReturnType<typeof start>["e"], input: string, choice?: typeof choose) =>
  command(e,BEGIN,{id:"talk",actor:"lead",input,...(choice ? {choice} : {})});
function claim(e: ReturnType<typeof start>["e"], id = "u-talk", task = "understand") {
  const ticket = {id,task,timeline:interactionView(e).timeline};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  return {...ticket,attempt:1};
}
function completed(town: ReturnType<typeof start>["town"], e: ReturnType<typeof start>["e"], port?: TaskPort) {
  return new InteractionRunner(e,town.options,{defaults:port === undefined ? mockSettings :
    {...mockSettings,provider:"compatible",baseURL:"https://example.test/v1"}},port === undefined ? {mock:interactionMock} :
    {compatible:port},1,{contact:false,accepts:j=>j.owner==="talk"});
}

test("legacy mood, trust and clipping use the exact old formula for all sign patterns",()=>{
  const all: Meaning[] = [{kind:"care",quote:"你辛苦了"},{kind:"praise",quote:"你辛苦了"},{kind:"criticize",quote:"你必须跟我走"},
    {kind:"ask",quote:"跟我走"}];
  for (const trust of [0,7,57.25,99.5,100]) for(const ease of [0,29.33,100]) for(let mask=0;mask<16;mask++){
    const items = all.filter((_,i)=>mask & 1<<i);
    const p = {...subject,trust,ease}, scales={moodScale:2.35,relationScale:1.7};
    const old = Number(Boolean(mask&3))-Number(Boolean(mask&4));
    const v=evaluateHeard({...basic,items},p);
    assert.deepEqual(heardImpact(v,p,scales),{
      mood:old*2.35*(.55+trust/150+(100-ease)/175),
      trust:Math.max(0,Math.min(100,trust+old*1.7))-trust});
  }
});

test("recipient state, temperament and sender relationship contribute independently",()=>{
  const scene = {...basic,original:"你今天真的辛苦了。",items:[{kind:"care",quote:"你今天真的辛苦了"}] as Meaning[]};
  const read = (p:AppraisalSubject) => evaluateHeard(scene,p,experimentalAppraisal).desirability;
  assert.ok(read({...subject,trust:85})>read(subject));
  assert.ok(read({...subject,ease:100})<read({...subject,ease:0}));
  assert.ok(read({...subject,temperament:100})<read({...subject,temperament:0}));
  const pressure = (autonomy:number) => evaluateHeard(basic,{...subject,autonomy},experimentalAppraisal);
  assert.ok(pressure(90).desirability<pressure(10).desirability);
  assert.equal(pressure(90).event,"talk");assert.equal(pressure(90).actor,"lead");
  assert.equal(pressure(90).at,4050);assert.equal(pressure(90).source,"model");assert.equal(pressure(90).timeline,"one-line");
});

test("reporting, excluded clauses and personal goals respect evidence boundaries",()=>{
  const foreign: HeardEvent={...basic,original:"「你辛苦了」是我听来的。你必须跟我走。",
    items:[{kind:"care",quote:"你辛苦了"},{kind:"request",quote:"你必须跟我走"},{kind:"praise",quote:"虚构私密经历"}]};
  const read = (event:HeardEvent,p=subject) => evaluateHeard(event,p,experimentalAppraisal);
  assert.deepEqual(read({...foreign,scope:{personal:["「你辛苦了」是我听来的。"]}}).evidence,
    [{kind:"request",quote:"你必须跟我走",via:"direct-speech"}]);
  assert.deepEqual(read({...foreign,scope:"past"}).evidence,[]);
  assert.deepEqual(read({...foreign,scope:"outside",original:"请帮我写总结。"}).evidence,[]);
  assert.deepEqual(read({...foreign,scope:"outside",original:"听说有人说了「你必须跟我走」。"}).evidence,[]);
  assert.deepEqual(read({...basic,original:"辛苦了。",items:[{kind:"care",quote:"辛苦了"},{kind:"criticize",quote:"辛苦了"}]}).evidence,[]);
  const original="你练习画画，做得真棒。";
  const event:HeardEvent={...basic,original,items:[{kind:"praise",quote:original}]};
  const relevant=read(event,{...subject,goals:["练习画画"]}), irrelevant=read(event,{...subject,goals:["按时交作业"]});
  assert.ok(relevant.desirability>irrelevant.desirability);
  assert.deepEqual(read({...basic,items:[...basic.items,...basic.items]}),read(basic));
  for(const n of [0,100]){
    const p={...subject,ease:n,trust:n,autonomy:n,temperament:n};
    const a=read({...basic,items:[...basic.items,{kind:"criticize",quote:"你必须跟我走"}]},p);
    const effects=heardImpact(a,p,{moodScale:100,relationScale:100});
    assert.ok(a.desirability>=-1 && a.desirability<=1 && Math.abs(effects.mood)<=100);
    assert.ok(n+effects.trust>=0 && n+effects.trust<=100);
    assert.equal(a.rules,experimentalAppraisal);
    if(a.rules===experimentalAppraisal) assert.ok(a.dimensions.conflicting);
  }
});

const reportedIntro = "我给你念一句书里反派说的话";
const quotedDemand = "你必须照我说的做";
function settlePressure(input:string, items:Meaning[], scope:Json = "personal") {
  const {town,e}=start();
  enter(e,input);
  const ticket=claim(e), before=e.snapshot();
  const result={...ticket,op:"result",mode:"model",value:{scope,items}};
  command(e,WORK,result);
  const receipt=interactionView(e).turns.talk!.receipt!;
  assert.ok(receipt.appraisal);
  const snapshot=e.snapshot(), replay=town.restore(before);
  command(replay,WORK,result);
  assert.deepEqual(replay.snapshot(),snapshot);
  assert.deepEqual(town.restore(readManualSave(writeManualSave(snapshot))).snapshot(),snapshot);
  return {...receipt,appraisal:receipt.appraisal};
}

test("attributed speech does not reduce mood or trust, with or without quotation marks",()=>{
  for(const input of [
    reportedIntro+"，"+quotedDemand+"。",
    reportedIntro+"：“"+quotedDemand+"。”",
    "书里的反派说："+quotedDemand+"。"
  ]) {
    for(const items of [[{kind:"share",quote:input}], [{kind:"criticize",quote:quotedDemand}]] satisfies Meaning[][]) {
      const {appraisal,moodChange,trustChange}=settlePressure(input,items);
      assert.equal(moodChange,0,input);
      assert.equal(trustChange,0,input);
      assert.equal(appraisal.dimensions.pressure,0,input);
      assert.deepEqual(appraisal.evidence,[],input);
    }
  }
});

test("an actual demand can still be felt even when the parser excludes it from the reply",()=>{
  const personal="我看到你了。", excluded=quotedDemand+"。";
  const {appraisal,moodChange,trustChange}=settlePressure(personal+excluded,
    [{kind:"share",quote:personal}],{personal:[personal],outside:[excluded]});
  assert.ok(moodChange<0 && trustChange<0);
  assert.deepEqual(appraisal.evidence,[{kind:"request",quote:quotedDemand,via:"direct-speech"}]);
});

test("a separate real demand after attributed speech is the only pressure evidence",()=>{
  const realDemand="你必须跟我走";
  for(const report of [reportedIntro+"，"+quotedDemand+"。",reportedIntro+"：“"+quotedDemand+"。”"]){
    const actual="不过"+realDemand+"。";
    const {appraisal,moodChange,trustChange}=settlePressure(report+actual,
      [{kind:"share",quote:report}],{personal:[report],outside:[actual]});
    assert.ok(moodChange<0 && trustChange<0);
    assert.deepEqual(appraisal.evidence,[{kind:"request",quote:"不过"+realDemand,via:"direct-speech"}]);
  }
});

test("only experiment saves carry appraisal, scoped dialogue is frozen and work replay applies once",()=>{
  const old = start(false), experiment=start();
  const a=old.e.snapshot(), b=experiment.e.snapshot();
  assert.notEqual(a.world.ruleset,b.world.ruleset);
  assert.deepEqual({...a,world:{...a.world,ruleset:b.world.ruleset}},b);
  const player=officialTown();
  for (const snapshot of [a,b]) assert.throws(()=>player.restore(snapshot),/规则集|存档/);
  const input="你辛苦了。你必须跟我走。";
  for(const {town,e} of [old,experiment]){
    enter(e,input);
    const t=claim(e), checkpoint=e.snapshot();
    const value={scope:"personal",items:[{kind:"care",quote:"你辛苦了"},{kind:"request",quote:"你必须跟我走"}]};
    const result = {...t,op:"result",value,mode:"model"};
    command(e,WORK,result);
    const s=interactionView(e), turn=s.turns.talk!, j=s.jobs["v-talk"]!;
    const wire = requestFor({defaults:mockSettings},packet(s,town.options,j,e));
    assert.equal(wire.prompt.includes("appraisalCue"),Boolean(town.options.appraisalRules));
    assert.ok(!wire.prompt.includes("desirability") && !wire.prompt.includes("temperament"));
    const frozen=e.snapshot(), restored=town.restore(readManualSave(writeManualSave(frozen)));
    const next=interactionView(restored);
    const restoredWire=requestFor({defaults:mockSettings},packet(next,town.options,next.jobs[j.id]!,restored));
    assert.equal(restoredWire.prompt,wire.prompt);assert.equal(restoredWire.system,wire.system);
    assert.deepEqual(restored.snapshot(),frozen);
    const replay=town.restore(checkpoint);command(replay,WORK,result);
    assert.deepEqual(replay.snapshot(),frozen);
    let after;
    enter(e,input);command(e,WORK,result);after=interactionView(e);
    assert.deepEqual(after.turns.talk,turn);assert.deepEqual(after.memories,s.memories);assert.deepEqual(after.trust,s.trust);
    assert.equal(s.memories.lead!.filter(m=>m.source==="heard" && m.original==="talk").length,1);
    if(town.options.appraisalRules){
      assert.ok(turn.receipt?.appraisal);
      assert.throws(()=>old.town.restore(frozen),/规则集|存档/);
      assert.throws(()=>town.restore(old.e.snapshot()),/规则集|存档/);
      const edited=structuredClone(frozen);
      (edited.world.attributes[STATE] as InteractionState).turns.talk!.receipt!.appraisal!.actor="shiori";
      assert.throws(()=>town.restore(edited),/事件评价/);
    }else assert.equal(turn.receipt?.appraisal,undefined);
  }
});

test("invalid facts cannot commit, and a late failure rolls back staged mood and trust",async()=>{
  const {town,e}=start();enter(e,"辛苦了。",choose);
  const t=claim(e), before=e.snapshot();
  const settle=(value: {items:Meaning[]})=>command(e,WORK,{...t,op:"result",mode:"model",value});
  assert.throws(()=>settle({items:[{kind:"care",quote:"没听见的事"}]}),/原话依据/);
  assert.deepEqual(e.snapshot(),before);
  const offer=town.options.offers.read as {entry:string;nodes:Record<string,{score:{base:number}}>};
  const score=offer.nodes[offer.entry]!.score, base=score.base;
  score.base=101;
  assert.throws(()=>settle({items:[{kind:"care",quote:"辛苦了"}]}),/评分越界/);
  score.base=base;
  assert.deepEqual(e.snapshot(),before);
  settle({items:[{kind:"care",quote:"辛苦了"}]});
  assert.ok(interactionView(e).turns.talk!.receipt);

  const second=start(), draft=second.town.options.offers.read as typeof offer;
  const input="我建议一起看书。";
  enter(second.e,input);
  draft.nodes[draft.entry]!.score.base=101;
  const runner=completed(second.town,second.e,{async respond(){
    return {text:JSON.stringify({items:[{kind:"suggest",quote:input}],scope:"personal"})};
  }});
  await runner.run();runner.close();
  const s=interactionView(second.e);
  assert.equal(s.jobs["u-talk"]!.error,"invalid");
  assert.equal(s.turns.talk!.receipt,null);
});

test("provider failure and invalid semantic schema settle neutrally once; offline program still works", async()=>{
  for(const fail of ["unavailable","invalid","program"] as const) {
    const {town,e}=start();enter(e,"辛苦了。");
    let calls=0;
    const local = completed(town,e,fail==="program" ? undefined : {async respond(){
      calls++;if(fail==="unavailable") throw Error("no provider");
      return {text:'{"items":[{"kind":"care","quote":"凭空捏造"}],"scope":"personal"}'};
    }});
    await local.run();local.close();
    const s=interactionView(e), t=s.turns.talk!;
    assert.equal(t.receipt?.appraisal?.source,fail);
    assert.equal(t.reply?.mode,"mock");
    if(fail!=="program"){
      assert.equal(calls,1);assert.equal(t.reply?.text,"我先想一想。");
      assert.deepEqual(t.receipt?.appraisal?.evidence,[]);
      assert.equal(t.receipt?.moodChange,0); assert.equal(t.receipt?.trustChange,0);
    }
    assert.deepEqual(town.restore(e.snapshot()).snapshot(),e.snapshot());
  }
  const {town,e}=start();
  enter(e,"一起看书。",choose);
  const runner=completed(town,e,{async respond(){throw Error("no provider");}});
  await runner.run();runner.close();
  const s=interactionView(e);
  assert.equal(s.jobs["u-talk"]!.error,"unavailable");
  assert.equal(s.turns.talk!.receipt,null);
});
