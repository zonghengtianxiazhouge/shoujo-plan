import assert from "node:assert/strict";
import test from "node:test";
import { assembleTown, officialTown } from "../../src/app/town-session.ts";
import { interactionDefaults } from "../../src/content/interaction-defaults.ts";
import { townLife } from "../../src/content/town/life.ts";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { evaluateHeard, experimentalAppraisal, heardImpact } from "../../src/interaction/appraisal.ts";
import type { AppraisalSubject, HeardEvent } from "../../src/interaction/appraisal.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, STATE, WORK, interactionView } from "../../src/interaction/state.ts";
import { packet } from "../../src/interaction/work.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import type { Json } from "../../src/core/json.ts";
import { mockSettings, requestFor } from "../../src/model/tasks.ts";
import type { TaskPort } from "../../src/model/tasks.ts";
import type { Meaning } from "../../src/model/language.ts";
import { interactionMock } from "../../src/model/interaction-mock.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";
import { MINUTE } from "../../src/life/types.ts";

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

test("对照组：关怀与称赞不叠加，负面抵消，关系变化在边界截断",()=>{
  const meanings:Meaning[]=[{kind:"care",quote:"你辛苦了"},{kind:"praise",quote:"你辛苦了"},
    {kind:"criticize",quote:"你必须跟我走"},{kind:"ask",quote:"跟我走"}];
  for(let mask=0;mask<16;mask++){
    const items=meanings.filter((_,i)=>mask&(1<<i));
    const positive=items.some(m=>m.kind==="care"||m.kind==="praise");
    const delta=Number(positive)-Number(items.some(m=>m.kind==="criticize"));
    for(const trust of [0,7,57.25,99.5,100])for(const ease of [0,29.33,100]){
      const who={...subject,trust,ease};
      const receipt=evaluateHeard({...basic,items},who);
      const change=heardImpact(receipt,who,{moodScale:2.35,relationScale:1.7});
      assert.equal(change.mood,delta*2.35*(.55+trust/150+(100-ease)/175));
      assert.equal(change.trust,Math.max(0,Math.min(100,trust+delta*1.7))-trust);
    }
  }
});

const assess=(event:HeardEvent,patch:Partial<AppraisalSubject>={})=>
  evaluateHeard(event,{...subject,...patch},experimentalAppraisal);
test("评价只取本人状态、本人目标及当次真实原话，重复信号不加权",()=>{
  const care:HeardEvent={...basic,original:"你今天真的辛苦了。",items:[{kind:"care",quote:"你今天真的辛苦了"}]};
  const value=(who:Partial<AppraisalSubject>)=>assess(care,who).desirability;
  assert.ok(value({trust:85})>value({}));
  for(const axis of ["ease","temperament"] as const)assert.ok(value({[axis]:100})<value({[axis]:0}));
  const resistant=assess(basic,{autonomy:90});
  assert.ok(resistant.desirability<assess(basic,{autonomy:10}).desirability);
  for(const key of ["event","actor","at","source","timeline"] as const)assert.equal(resistant[key],basic[key]);
  const original="你练习画画，做得真棒。";
  const praise:HeardEvent={...basic,original,items:[{kind:"praise",quote:original}]};
  assert.ok(assess(praise,{goals:["练习画画"]}).desirability>assess(praise,{goals:["按时交作业"]}).desirability);
  assert.deepEqual(assess({...basic,items:[...basic.items,...basic.items]}),assess(basic));
});

test("冲突、引用、虚构材料与不在范围内的指令不能错误认作关怀",()=>{
  const foreign:HeardEvent={...basic,original:"「你辛苦了」是我听来的。你必须跟我走。",
    items:[{kind:"care",quote:"你辛苦了"},{kind:"request",quote:"你必须跟我走"},{kind:"praise",quote:"虚构私密经历"}]};
  const limited=assess({...foreign,scope:{personal:["「你辛苦了」是我听来的。"]}});
  assert.deepEqual(limited.evidence,[{kind:"request",quote:"你必须跟我走",via:"direct-speech"}]);
  const neutral:HeardEvent[]=[{...foreign,scope:"past"},
    {...foreign,scope:"outside",original:"请帮我写总结。"},
    {...foreign,scope:"outside",original:"听说有人说了「你必须跟我走」。"},
    {...basic,original:"辛苦了。",items:[{kind:"care",quote:"辛苦了"},{kind:"criticize",quote:"辛苦了"}]}];
  for(const event of neutral)assert.deepEqual(assess(event).evidence,[]);
  for(const n of [0,100]){
    const who={...subject,ease:n,trust:n,autonomy:n,temperament:n};
    const result=assess({...basic,items:[...basic.items,{kind:"criticize",quote:"你必须跟我走"}]},who);
    const effects=heardImpact(result,who,{moodScale:100,relationScale:100});
    assert.ok(Math.abs(result.desirability)<=1&&Math.abs(effects.mood)<=100);
    assert.ok(n+effects.trust>=0&&n+effects.trust<=100);
    assert.equal(result.rules,experimentalAppraisal);
    assert.ok(result.dimensions.conflicting);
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


const reported=[reportedIntro+"，"+quotedDemand+"。",reportedIntro+"：“"+quotedDemand+"。”","书里的反派说："+quotedDemand+"。"];
for(const report of reported)test("与角色说话还是转述："+report,()=>{
  const possibilities:Meaning[][]=[[{kind:"share",quote:report}],[{kind:"criticize",quote:quotedDemand}]];
  for(const items of possibilities){
    const {appraisal,moodChange,trustChange}=settlePressure(report,items);
    assert.deepEqual([moodChange,trustChange,appraisal.dimensions.pressure,appraisal.evidence],[0,0,0,[]]);
  }
});

for(const [line,demand] of [
  ["我看到你了。",quotedDemand],
  [reported[0]!,"不过你必须跟我走"],
  [reported[1]!,"不过你必须跟我走"]
] as const)test("混合话语中只有独立的真实命令构成压力："+line,()=>{
  const outside=demand+"。";
  const receipt=settlePressure(line+outside,[{kind:"share",quote:line}],{personal:[line],outside:[outside]});
  assert.ok(receipt.moodChange<0&&receipt.trustChange<0);
  assert.deepEqual(receipt.appraisal.evidence,[{kind:"request",quote:demand,via:"direct-speech"}]);
});

test("两组使用同一初态；评价只在实验组产生，重放和重试均不重复影响人物",()=>{
  const control=start(false),experiment=start(),player=officialTown();
  const first=control.e.snapshot(),second=experiment.e.snapshot();
  assert.notEqual(first.world.ruleset,second.world.ruleset);
  assert.deepEqual({...first,world:{...first.world,ruleset:second.world.ruleset}},second);
  for(const snap of [first,second])assert.throws(()=>player.restore(snap));
  for(const {town,e} of [control,experiment]){
    const input="你辛苦了。你必须跟我走。";
    enter(e,input);
    const ticket=claim(e),checkpoint=e.snapshot();
    const value={scope:"personal",items:[{kind:"care",quote:"你辛苦了"},{kind:"request",quote:"你必须跟我走"}]};
    const result={...ticket,op:"result",value,mode:"model"};
    command(e,WORK,result);
    const frozen=e.snapshot(),s=interactionView(e);
    const packetFor=(world:typeof e)=>{
      const state=interactionView(world);
      return requestFor({defaults:mockSettings},packet(state,town.options,state.jobs["v-talk"]!,world));
    };
    const wire=packetFor(e);
    assert.equal(wire.prompt.includes("appraisalCue"),Boolean(town.options.appraisalRules));
    assert.doesNotMatch(wire.prompt,/desirability|temperament/);
    const restored=town.restore(readManualSave(writeManualSave(frozen)));
    const replay=town.restore(checkpoint);
    command(replay,WORK,result);
    for(const candidate of [restored,replay]){
      assert.deepEqual(candidate.snapshot(),frozen);
      assert.deepEqual(packetFor(candidate),wire);
    }
    enter(e,input);
    command(e,WORK,result);
    const retried=interactionView(e);
    assert.deepEqual(retried.turns.talk,s.turns.talk);
    assert.deepEqual(retried.memories,s.memories);
    assert.deepEqual(retried.trust,s.trust);
    assert.equal(s.memories.lead!.filter(m=>m.source==="heard"&&m.original==="talk").length,1);
    if(!town.options.appraisalRules){
      assert.equal(s.turns.talk!.receipt?.appraisal,undefined);
      continue;
    }
    assert.ok(s.turns.talk!.receipt?.appraisal);
    assert.throws(()=>control.town.restore(frozen));
    assert.throws(()=>town.restore(control.e.snapshot()));
    const edited=structuredClone(frozen);
    (edited.world.attributes[STATE] as InteractionState).turns.talk!.receipt!.appraisal!.actor="shiori";
    assert.throws(()=>town.restore(edited),/事件评价/);
  }
});

type Offer={entry:string;nodes:Record<string,{score:{base:number}}>};
function score(town:ReturnType<typeof start>["town"]){
  const offer=town.options.offers.read as Offer;
  return offer.nodes[offer.entry]!.score;
}

test("未听过的事实和后置评分错误都必须回滚，修正后仍可使用同一票据",()=>{
  const {town,e}=start();
  enter(e,"辛苦了。",choose);
  const ticket=claim(e),before=e.snapshot(),target=score(town),base=target.base;
  const settle=(quote:string)=>command(e,WORK,{...ticket,op:"result",mode:"model",value:{items:[{kind:"care",quote}]}});
  for(const [quote,n,error] of [["没听见的事",base,/原话依据/],["辛苦了",101,/评分越界/]] as const){
    target.base=n;
    assert.throws(()=>settle(quote),error);
    assert.deepEqual(e.snapshot(),before);
  }
  target.base=base;
  settle("辛苦了");
  assert.ok(interactionView(e).turns.talk!.receipt);
});

for(const error of ["invalid","unavailable"] as const)test("已排约的业务错误不能替代成中性回应："+error,async t=>{
  const {town,e}=start();
  const input=error==="invalid"?"我建议一起看书。":"一起看书。";
  enter(e,input,error==="unavailable"?choose:undefined);
  if(error==="invalid")score(town).base=101;
  const runner=completed(town,e,{async respond(){
    if(error==="unavailable")throw Error("no provider");
    return {text:JSON.stringify({items:[{kind:"suggest",quote:input}],scope:"personal"})};
  }});
  t.after(()=>runner.close());
  await runner.run();
  const state=interactionView(e);
  assert.equal(state.jobs["u-talk"]!.error,error);
  assert.equal(state.turns.talk!.receipt,null);
});

for(const mode of ["unavailable","invalid","program"] as const)test("一般听取按来源记录，失败只结算一次："+mode,async t=>{
  const {town,e}=start();
  enter(e,"辛苦了。");
  let calls=0;
  const runner=completed(town,e,mode==="program"?undefined:{async respond(){
    calls++;
    if(mode==="unavailable")throw Error("no provider");
    return {text:'{"items":[{"kind":"care","quote":"凭空捏造"}],"scope":"personal"}'};
  }});
  t.after(()=>runner.close());
  await runner.run();
  await runner.run();
  const {receipt,reply}=interactionView(e).turns.talk!;
  assert.equal(receipt?.appraisal?.source,mode);
  assert.equal(reply?.mode,"mock");
  if(mode!=="program"){
    assert.deepEqual([calls,reply?.text,receipt?.appraisal?.evidence,receipt?.moodChange,receipt?.trustChange],
      [1,"我先想一想。",[],0,0]);
  }
  assert.deepEqual(town.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});
