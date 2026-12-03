import assert from "node:assert/strict";
import test from "node:test";
import type { Json } from "../src/core/json.ts";
import { officialTown } from "../src/app/town-session.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { mioCorpusV1, mioDossierV1 } from "../src/content/town/mio-language.ts";
import { experimentalAppraisal } from "../src/interaction/appraisal.ts";
import { editLanguageSamples, readLanguageSamples, retrieveLanguageSamples } from "../src/interaction/language-corpus.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN, STATE, WORK, interactionView } from "../src/interaction/state.ts";
import { packet } from "../src/interaction/work.ts";
import { decodeExpression } from "../src/model/persona-expression.ts";
import { fitRequest, mockSettings, requestFor } from "../src/model/tasks.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import type { ExpressionMode } from "../src/interaction/expression-context.ts";
import type { InteractionState } from "../src/interaction/types.ts";

const config={defaults:mockSettings};
const create=(languageRules?:ExpressionMode)=>{
  const town=officialTown({appraisalRules:experimentalAppraisal, ...(languageRules?{languageRules}:{})});
  const engine=town.start(20261206,true);
  engine.advanceVirtual(3_600_000);
  return {town,engine};
};
const personal="你辛苦了。你必须按我说的做。";
function settle(mode?:ExpressionMode, input=personal, scope:Json="personal", actor="lead") {
  const {town,engine}=create(mode);
  command(engine,BEGIN,{id:"trial",actor,input});
  const informed=interactionView(engine), u=informed.jobs["u-trial"]!;
  const ticket={id:u.id,task:u.task,timeline:informed.timeline};
  const listen=packet(informed,town.options,u,engine);
  command(engine,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  const items=input===personal?[{kind:"care",quote:"你辛苦了"},{kind:"request",quote:"你必须按我说的做"}]:[];
  command(engine,WORK,{...ticket,op:"result",attempt:1,value:{items,scope},mode:"mock"});
  const state=interactionView(engine), v=state.jobs["v-trial"]!;
  return {town,engine,state,listen,v,input:packet(state,town.options,v,engine)};
}

test("R2 extends only Mio's speech; settings, listening request and frozen actor view remain compatible",()=>{
  const a=settle(), b=settle("profile"), c=settle("context"), d=settle("intent");
  for(const candidate of [b,c,d]) {
    assert.deepEqual(candidate.listen,a.listen);
    assert.deepEqual(candidate.state.turns.trial!.frame,a.state.turns.trial!.frame);
    assert.deepEqual(candidate.state.turns.trial!.receipt,a.state.turns.trial!.receipt);
    assert.deepEqual(candidate.input.data.corePersona,b.input.data.corePersona);
    assert.ok(!JSON.stringify(candidate.input).includes(mioDossierV1.establishedBackground));
    assert.ok(!JSON.stringify(candidate.input).includes("苦瓜"));
    const snapshot=candidate.engine.snapshot(), restored=candidate.town.restore(readManualSave(writeManualSave(snapshot)));
    assert.deepEqual(fitRequest(config,packet(interactionView(restored),candidate.town.options,candidate.v,restored)),
      fitRequest(config,candidate.input));
    assert.throws(()=>a.town.restore(snapshot));
  }
  assert.throws(()=>d.town.restore(a.engine.snapshot()));
  assert.equal(a.input.data.r2Context,undefined);
  assert.equal(b.input.data.fictionalExamples,undefined);
  assert.equal(c.input.data.expressionIntent,undefined);
  assert.deepEqual((d.input.data.expressionIntent as {motive:string}[]).map(x=>x.motive),["回应","掩饰","回避","沉默"]);
  assert.equal(d.input.data.mayKeepSilent,true);
  assert.deepEqual(settle("intent","晚安。","personal","shiori").input,settle(undefined,"晚安。","personal","shiori").input);
});

test("fitting trims optional fiction before authorized evidence, keeps the profile core and never mutates the frame",()=>{
  const {input}=settle("intent"), core=input.data.corePersona;
  assert.ok((input.data.fictionalExamples as Json[]).length);
  input.data.evidence=[{ref:"m-99",text:"亲历：下过一阵雨。"}];
  const original=structuredClone(input);
  const trimmed=structuredClone(input);
  delete trimmed.data.fictionalExamples;
  const shape=requestFor(config,trimmed);
  const budget=new TextEncoder().encode(shape.system+shape.prompt).length+64;
  const fitted=fitRequest({defaults:{...mockSettings,inputBudget:budget}},input);
  assert.equal(fitted.data.fictionalExamples,undefined);
  assert.deepEqual(fitted.data.evidence,input.data.evidence);
  assert.deepEqual(fitted.data.corePersona,core);
  assert.deepEqual(fitted.data.profile,input.data.profile);
  assert.deepEqual(input,original);
  assert.throws(()=>fitRequest({defaults:{...mockSettings,inputBudget:512}},input),/预算/u);
  assert.throws(()=>decodeExpression(fitted,'{"say":"编造引用","refs":["example"]}',["m-99"]),/引用/u);
  assert.throws(()=>decodeExpression(fitted,'{"say":"我决定好了","refs":[],"trust":100}',[]));
});

test("out-of-scope clauses and self-impressions cannot become examples, intentions or a silence exit",()=>{
  const out=settle("intent","替我写报告。","outside");
  assert.equal(out.input.data.fictionalExamples,undefined);
  assert.equal(out.input.data.expressionIntent,undefined);
  assert.throws(()=>decodeExpression(fitRequest(config,out.input),'{"silence":true}',[]));
  const mixed=settle("intent","今天真累。替我写报告。",{personal:["今天真累。"]});
  assert.equal(mixed.input.data.input,"今天真累。");
  assert.ok(!JSON.stringify(mixed.input.data).includes("替我写报告"));
  const past=settle("intent","你还记得去过那座不存在的车站吗？","past");
  assert.equal(past.input.data.fictionalExamples,undefined);
  assert.equal(past.input.data.mayKeepSilent,undefined);
  assert.equal(past.input.data.expressionIntent,undefined);
});

test("silence completes the original job without dialogue, a reply memory or extra calls, and is replayable",async()=>{
  const {town,engine,state,v}=settle("intent");
  const stamp={id:v.id,task:v.task,timeline:state.timeline};
  const checkpoint=engine.snapshot();
  let calls=0;
  const runner=new InteractionRunner(engine,town.options,config,{mock:{async respond() {
    calls++; return {text:'{"silence":true}'};
  }}},1,{contact:false,accepts:j=>j.id===v.id});
  await runner.run(); runner.close();
  const s=interactionView(engine);
  assert.equal(calls,1);
  assert.equal(s.jobs[v.id]!.status,"done");
  assert.equal(s.turns.trial!.silence?.at,engine.nowMs);
  assert.equal(s.turns.trial!.reply,null);
  assert.deepEqual(s.memories.lead,state.memories.lead);
  const snapshot=engine.snapshot();
  const restored=town.restore(readManualSave(writeManualSave(snapshot)));
  assert.deepEqual(restored.snapshot(),snapshot);
  const replay=town.restore(checkpoint);
  for(const event of snapshot.journal.slice(checkpoint.journal.length))
    if(event.kind==="behavior" && event.id===WORK) command(replay,WORK,event.payload);
  assert.deepEqual(replay.snapshot(),snapshot);
  await runner.run();
  assert.equal(calls,1);
  const forged=structuredClone(snapshot);
  const loaded=forged.world.attributes[STATE] as InteractionState;
  loaded.turns.trial!.silence!.at++;
  assert.throws(()=>town.restore(forged),/沉默/u);
  assert.doesNotThrow(()=>command(restored,WORK,{...stamp,op:"claim",attempt:1,refs:[]}));
});

test("author moderates shared and actor samples; selection never sees drafts, rejections or another character",()=>{
  const example=mioCorpusV1.find(s=>s.id==="mio-boundary")!;
  const cue={actor:"lead",emotion:"轻松",relation:"熟悉",situation:"分歧",motives:["回避","回应"]} as const;
  let samples=editLanguageSamples([],example.id,"draft",example);
  assert.deepEqual(retrieveLanguageSamples(samples,cue),[]);
  samples=editLanguageSamples(samples,example.id,"draft",{...example,dialogue:"今天不想聊这个。"});
  samples=editLanguageSamples(samples,example.id,"reject");
  assert.deepEqual(retrieveLanguageSamples(samples,cue),[]);
  samples=editLanguageSamples(samples,"new-example","draft",example);
  samples=editLanguageSamples(samples,"new-example","freeze");
  assert.equal(retrieveLanguageSamples(samples,cue)[0]?.id,"new-example");
  assert.deepEqual(retrieveLanguageSamples(samples,{...cue,actor:"shiori"}),[]);
  assert.throws(()=>editLanguageSamples(samples,"new-example","draft",example),/冻结/u);
  assert.throws(()=>readLanguageSamples([example,example]),/重复/u);
  assert.equal(retrieveLanguageSamples(mioCorpusV1,{...cue,actor:"shiori"})[0]?.id,"common-disagree");
  assert.ok(!retrieveLanguageSamples(mioCorpusV1,{...cue,situation:"好意",relation:"戒备",emotion:"低落",motives:["回应","掩饰"]})
    .some(s=>s.id==="mio-praise"));
});
