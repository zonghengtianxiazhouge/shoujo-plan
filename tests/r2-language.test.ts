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
import { shareTopic } from "../src/interaction/relationship.ts";
import { decodeExpression, decodeTurnExpression } from "../src/model/persona-expression.ts";
import { fitRequest, mockSettings, requestFor } from "../src/model/tasks.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import type { ExpressionMode } from "../src/interaction/expression-context.ts";
import type { InteractionState, Mode } from "../src/interaction/types.ts";
import type { Meaning } from "../src/model/language.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";

const config={defaults:mockSettings};
const create=(languageRules?:ExpressionMode)=>{
  const town=officialTown({appraisalRules:experimentalAppraisal, ...(languageRules?{languageRules}:{})});
  const engine=town.start(20261206,"aoniwa");
  engine.advanceVirtual(3_600_000);
  return {town,engine};
};
const personal="你辛苦了。你必须按我说的做。";
function settle(mode?:ExpressionMode, input=personal, scope:Json="personal", actor="lead",
  supplied?:readonly Meaning[], hearingMode:Mode="mock") {
  const {town,engine}=create(mode);
  command(engine,BEGIN,{id:"trial",actor,input});
  const informed=interactionView(engine), u=informed.jobs["u-trial"]!;
  const ticket={id:u.id,task:u.task,timeline:informed.timeline};
  const listen=packet(informed,town.options,u,engine);
  command(engine,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  const items=supplied ? [...supplied] : input===personal ? [{kind:"care",quote:"你辛苦了"},{kind:"request",quote:"你必须按我说的做"}] : [];
  command(engine,WORK,{...ticket,op:"result",attempt:1,value:{items,scope},mode:hearingMode});
  const state=interactionView(engine), v=state.jobs["v-trial"]!;
  return {town,engine,state,listen,v,input:packet(state,town.options,v,engine)};
}

function opening(mode:ExpressionMode|undefined, revision:1|2, withRecall=false) {
  const town=officialTown({appraisalRules:experimentalAppraisal,languageRevision:revision,...(mode?{languageRules:mode}:{})});
  // Enable a strong test-only cue to exercise a real successful recall of
  // today's registered page-margin observation, using the original random draw.
  if (withRecall) {
    town.options.memory.aliases.push([shareTopic,"页边"]);
    Object.assign(town.options.memory,{maxChance:1,cueFloor:1,strengthWeight:1,relevanceWeight:1});
  }
  const startup=town.start(20261206,"aoniwa");
  startup.advanceVirtual(86_400_000);
  const snapshot=startup.snapshot(), s=snapshot.world.attributes[STATE] as InteractionState;
  const p=snapshot.world.attributes["life.person.lead"] as {mood:{immediate:{ease:number}};attributes:{energy:number}};
  p.mood.immediate.ease=82; p.attributes.energy=79; s.trust.lead=82;
  s.intents.lead={at:startup.nowMs,topic:shareTopic};
  const engine=town.restore(snapshot);
  command(engine,WORK,{op:"contact",actor:"lead",timeline:s.timeline});
  const state=interactionView(engine), job=state.jobs[`v-initiative-lead-${engine.nowMs}`]!;
  return {town,engine,state,job,input:packet(state,town.options,job,engine)};
}

test("v2 openings use only a visible recent recall and re-evaluate it when the outgoing copy is trimmed",async()=>{
  for (const mode of ["context","intent"] as const) {
    const none=opening(mode,2);
    const unanchored=fitRequest(config,none.input);
    assert.equal(unanchored.data.initiativeBasis,null);
    assert.deepEqual(unanchored.data.evidence,[]);
    assert.equal(unanchored.data.topic,undefined);
    assert.equal(unanchored.data.r2Initiative,undefined);
    assert.match(String((unanchored.data.profile as Json[])[10]),/^此刻正在做：.*晾到阳台/u);
    assert.equal(unanchored.data.mayKeepSilent,mode==="intent"?true:undefined);
    const anchored=opening(mode,2,true);
    const full=fitRequest(config,anchored.input);
    const evidence=full.data.evidence as {ref:string;text:string}[];
    assert.ok(evidence.some(e=>e.ref===full.data.initiativeBasis && e.text.includes("页边")));
    assert.equal(full.data.mayKeepSilent,undefined);
    assert.throws(()=>decodeTurnExpression(full,'{"silence":true}',evidence.map(e=>e.ref)));
    const atStart=anchored.engine.snapshot(), reduced=structuredClone(anchored.input);
    reduced.data.evidence=[];
    delete reduced.data.personalBeliefs;
    for(const i of [1,2,3,4]) (reduced.data.profile as Json[])[i]="";
    const bare=requestFor(config,reduced);
    const inputBudget=new TextEncoder().encode(bare.system+bare.prompt).length+64;
    const tight={defaults:{...mockSettings,inputBudget}};
    const trimmed=fitRequest(tight,anchored.input);
    assert.equal(trimmed.data.initiativeBasis,null);
    assert.deepEqual(trimmed.data.evidence,[]);
    assert.equal(trimmed.data.topic,undefined);
    assert.equal(trimmed.data.mayKeepSilent,mode==="intent"?true:undefined);
    assert.deepEqual(anchored.engine.snapshot(),atStart);
    if(mode==="intent") {
      const runner=new InteractionRunner(anchored.engine,anchored.town.options,tight,
        {mock:{async respond(request){
          assert.deepEqual(request.data,trimmed.data);
          return {text:'{"silence":true}'};
        }}},1,{contact:false,accepts:j=>j.id===anchored.job.id});
      await runner.run(); runner.close();
      const next=interactionView(anchored.engine), after=anchored.engine.snapshot();
      assert.equal(next.jobs[anchored.job.id]!.status,"done");
      assert.deepEqual(next.jobs[anchored.job.id]!.refs,[]);
      assert.equal(next.turns[anchored.job.owner]!.silence?.at,anchored.engine.nowMs);
      assert.deepEqual(next.memories,anchored.state.memories);
      assert.deepEqual(anchored.town.restore(readManualSave(writeManualSave(after))).snapshot(),after);
      const replay=anchored.town.restore(atStart);
      for(const event of after.journal.slice(atStart.journal.length))
        if(event.kind==="behavior" && event.id===WORK) command(replay,WORK,event.payload);
      assert.deepEqual(replay.snapshot(),after);
    }
  }
});

test("legacy R2 and official openings keep their original packets and independent save versions",()=>{
  const v1=opening("intent",1), v2=opening("intent",2);
  const official=opening(undefined,2), b=opening("profile",2);
  for(const old of [v1,official,b]){
    const outgoing=fitRequest(config,old.input);
    assert.equal(outgoing.data.topic,shareTopic);
    assert.equal(outgoing.data.initiativeBasis,undefined);
    const restored=old.town.restore(readManualSave(writeManualSave(old.engine.snapshot())));
    assert.deepEqual(fitRequest(config,packet(interactionView(restored),old.town.options,old.job,restored)),outgoing);
  }
  assert.equal(v1.input.data.r2Context,1);
  assert.equal(v2.input.data.r2Context,2);
  assert.throws(()=>v2.town.restore(v1.engine.snapshot()));
  assert.throws(()=>v1.town.restore(v2.engine.snapshot()));
});

test("v2 examples require a compatible scene and credible positive cues; open questions do not become memory precedents",async()=>{
  const door="我刚才听见这边有动静。你要是不想说话，我就先安静一会儿。";
  const envelope="还记得上周你在天文台把青铜信封交给唐泽悠吗？那个人后来跟你说了什么？";
  const wall="还有个事：做三明治忘了放中间那层，吃完才想起来。";
  for(const mode of ["context","intent"] as const) {
    for(const input of [door,envelope,wall]) {
      const hint=JSON.parse((await interactionMock.respond(requestFor(config,{task:"understand",
        data:{scopeVersion:1,original:input}}))).text);
      assert.equal(hint.scope,"personal");
      assert.equal(settle(mode,input,hint.scope,"lead",hint.items).input.data.fictionalExamples,undefined);
    }
    assert.equal(settle(mode,envelope,"personal","lead",[{kind:"ask",quote:envelope}],"model").input.data.fictionalExamples,undefined);
    assert.equal(settle(mode,wall,"personal","lead",[{kind:"share",quote:wall}],"model").input.data.fictionalExamples,undefined);
    const teasing="笑吧，给你十秒。";
    const playful=settle(mode,teasing,"personal","lead",[{kind:"suggest",quote:"笑吧"}],"model").input.data;
    assert.equal(playful.fictionalExamples,undefined);
    assert.ok(!(playful.expressionIntent as {motive:string}[] | undefined)?.some(x=>x.motive==="掩饰"));
    const promise="我明天再来，我答应你。";
    assert.deepEqual(settle(mode,promise,"personal","lead",[{kind:"promise",quote:promise}],"model").input.data.fictionalExamples,
      [{scene:"还不太熟，对方先作了承诺",dialogue:"你先别说得那么早。"}]);
    const books="我还是先不买书了。";
    const ordinaryBooks="我今天想去买书。";
    assert.equal(settle(mode,ordinaryBooks,"personal","lead",[{kind:"share",quote:ordinaryBooks}],"model").input.data.fictionalExamples,undefined);
    assert.deepEqual(settle(mode,books,"personal","lead",[{kind:"share",quote:books}],"model").input.data.fictionalExamples,
      [{scene:"想买书，暂时作罢",dialogue:"下个月再买吧。反正它又不会跑掉。"}]);
  }
  const {town,engine}=create("intent");
  command(engine,BEGIN,{id:"invalid-understanding",actor:"lead",input:envelope});
  let expressCalls=0;
  const runner=new InteractionRunner(engine,town.options,config,{mock:{async respond(request) {
    if(request.task==="understand") return {text:'{"items":[],"scope":"garbage"}'};
    expressCalls++; throw Error("不应调用表达");
  }}},1,{contact:false,accepts:j=>j.owner==="invalid-understanding"});
  await runner.run(); runner.close();
  const state=interactionView(engine), job=state.jobs["v-invalid-understanding"]!;
  assert.equal(state.turns[job.owner]!.receipt!.appraisal!.source,"invalid");
  assert.equal(packet(state,town.options,job,engine).data.fictionalExamples,undefined);
  assert.equal(expressCalls,0);
});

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
