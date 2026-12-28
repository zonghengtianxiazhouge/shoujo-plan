import assert from "node:assert/strict";
import test from "node:test";
import type { Json } from "../../src/core/json.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { mioCorpusV1, mioDossierV1 } from "../../src/content/town/mio-language.ts";
import { experimentalAppraisal } from "../../src/interaction/appraisal.ts";
import { editLanguageSamples, readLanguageSamples, retrieveLanguageSamples } from "../../src/interaction/language-corpus.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, STATE, WORK, interactionView } from "../../src/interaction/state.ts";
import { packet } from "../../src/interaction/work.ts";
import { shareTopic } from "../../src/interaction/relationship.ts";
import { decodeExpression, decodeTurnExpression } from "../../src/model/persona-expression.ts";
import { fitRequest, mockSettings, requestFor } from "../../src/model/tasks.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";
import type { ExpressionMode } from "../../src/interaction/expression-context.ts";
import type { InteractionState, Mode } from "../../src/interaction/types.ts";
import type { Meaning } from "../../src/model/language.ts";
import { interactionMock } from "../../src/model/interaction-mock.ts";

const config={defaults:mockSettings};
const create=(languageRules?:ExpressionMode)=>{
  const town=officialTown({appraisalRules:experimentalAppraisal, languageRules:languageRules??"control"});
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

function opening(mode:ExpressionMode|"control",withRecall=false) {
  const town=officialTown({appraisalRules:experimentalAppraisal,languageRules:mode});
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

type World=ReturnType<typeof create>;
function restored({town,engine}:World){
  const snapshot=readManualSave(writeManualSave(engine.snapshot()));
  const fresh=town.restore(snapshot);
  assert.deepEqual(fresh.snapshot(),engine.snapshot());
  return fresh;
}
function replay({town,engine}:World,before:ReturnType<World["engine"]["snapshot"]>){
  const copy=town.restore(before);
  for(const event of engine.snapshot().journal.slice(before.journal.length)){
    if(event.kind==="behavior"&&event.id===WORK)command(copy,WORK,event.payload);
  }
  assert.deepEqual(copy.snapshot(),engine.snapshot());
  return restored({town,engine});
}

for(const mode of ["control","profile","context","intent"] as const)test("主动开口的真实出站与重开保持一致："+mode,()=>{
  const sample=opening(mode),world=restored(sample);
  const out=fitRequest(config,sample.input);
  assert.deepEqual(fitRequest(config,packet(interactionView(world),sample.town.options,sample.job,world)),out);
  if(mode==="profile"||mode==="control"){
    assert.equal(out.data.topic,shareTopic);
    assert.equal(out.data.initiativeBasis,undefined);
    assert.equal(out.data.r2Context,mode==="profile"?1:undefined);
  }else{
    assert.equal(out.data.r2Context,2);
    assert.equal(out.data.topic,undefined);
    assert.deepEqual(out.data.evidence,[]);
    assert.equal(out.data.initiativeBasis,null);
    assert.equal(out.data.r2Initiative,undefined);
    assert.match(String((out.data.profile as Json[])[10]),/^此刻正在做：.*晾到阳台/u);
    assert.equal(out.data.mayKeepSilent,mode==="intent"?true:undefined);
  }
});

for(const mode of ["context","intent"] as const)test("触发开口的回忆被裁掉后，按实际可见证据重新判断沉默："+mode,async t=>{
  const anchored=opening(mode,true);
  const full=fitRequest(config,anchored.input);
  const evidence=full.data.evidence as {ref:string;text:string}[];
  assert.ok(evidence.some(e=>e.ref===full.data.initiativeBasis&&e.text.includes("页边")));
  assert.equal(full.data.mayKeepSilent,undefined);
  assert.throws(()=>decodeTurnExpression(full,'{"silence":true}',evidence.map(e=>e.ref)));
  const before=anchored.engine.snapshot(),minimal=structuredClone(anchored.input);
  minimal.data.evidence=[];
  delete minimal.data.personalBeliefs;
  for(const i of [1,2,3,4])(minimal.data.profile as Json[])[i]="";
  const bare=requestFor(config,minimal);
  const tight={defaults:{...mockSettings,inputBudget:Buffer.byteLength(bare.system+bare.prompt)+64}};
  const fitted=fitRequest(tight,anchored.input);
  assert.deepEqual([fitted.data.initiativeBasis,fitted.data.evidence,fitted.data.topic],[null,[],undefined]);
  assert.equal(fitted.data.mayKeepSilent,mode==="intent"?true:undefined);
  assert.deepEqual(anchored.engine.snapshot(),before);
  if(mode==="context")return;
  const {engine,town,job}=anchored;
  const runner=new InteractionRunner(engine,town.options,tight,{mock:{async respond(request){
    assert.deepEqual(request.data,fitted.data);
    return {text:'{"silence":true}'};
  }}},1,{contact:false,accepts:j=>j.id===job.id});
  t.after(()=>runner.close());
  await runner.run();
  const next=interactionView(replay(anchored,before));
  assert.deepEqual([next.jobs[job.id]!.status,next.jobs[job.id]!.refs],["done",[]]);
  assert.equal(next.turns[job.owner]!.silence?.at,engine.nowMs);
  assert.deepEqual(next.memories,anchored.state.memories);
});

const door="我刚才听见这边有动静。你要是不想说话，我就先安静一会儿。";
const envelope="还记得上周你在天文台把青铜信封交给唐泽悠吗？那个人后来跟你说了什么？";
const wall="还有个事：做三明治忘了放中间那层，吃完才想起来。";

for(const mode of ["context","intent"] as const)test("提问不借用语料构造往事；只按本人可靠信号检索："+mode,async()=>{
  for(const original of [door,envelope,wall]){
    const hearing=requestFor(config,{task:"understand",data:{scopeVersion:1,original}});
    const hint=JSON.parse((await interactionMock.respond(hearing)).text);
    assert.equal(hint.scope,"personal");
    assert.equal(settle(mode,original,hint.scope,"lead",hint.items).input.data.fictionalExamples,undefined);
  }
  const examples=(text:string,kind:Meaning["kind"],quote=text)=>
    settle(mode,text,"personal","lead",[{kind,quote}],"model").input.data;
  for(const [text,kind] of [[envelope,"ask"],[wall,"share"],["我今天想去买书。","share"]] as const){
    assert.equal(examples(text,kind).fictionalExamples,undefined);
  }
  const playful=examples("笑吧，给你十秒。","suggest","笑吧");
  assert.equal(playful.fictionalExamples,undefined);
  assert.ok(!(playful.expressionIntent as {motive:string}[]|undefined)?.some(x=>x.motive==="掩饰"));
  assert.deepEqual(examples("我明天再来，我答应你。","promise").fictionalExamples,
    [{scene:"还不太熟，对方先作了承诺",dialogue:"你先别说得那么早。"}]);
  assert.deepEqual(examples("我还是先不买书了。","share").fictionalExamples,
    [{scene:"想买书，暂时作罢",dialogue:"下个月再买吧。反正它又不会跑掉。"}]);
});

test("无效理解返回时不调用表达，也不提供虚构范例",async t=>{
  const {town,engine}=create("intent");
  command(engine,BEGIN,{id:"invalid-understanding",actor:"lead",input:envelope});
  let expressCalls=0;
  const runner=new InteractionRunner(engine,town.options,config,{mock:{async respond(request) {
    if(request.task==="understand") return {text:'{"items":[],"scope":"garbage"}'};
    expressCalls++; throw Error("不应调用表达");
  }}},1,{contact:false,accepts:j=>j.owner==="invalid-understanding"});
  t.after(()=>runner.close());
  await runner.run();
  const state=interactionView(engine),job=state.jobs["v-invalid-understanding"]!;
  assert.equal(state.turns[job.owner]!.receipt!.appraisal!.source,"invalid");
  assert.equal(packet(state,town.options,job,engine).data.fictionalExamples,undefined);
  assert.equal(expressCalls,0);
});

test("四组只改变澪的表达，不改变理解、回执、冻结材料及同学表达",()=>{
  const base=settle(),profile=settle("profile"),context=settle("context"),intent=settle("intent");
  for(const variant of [profile,context,intent]){
    const {listen,state,input,town,v}=variant;
    assert.deepEqual(listen,base.listen);
    const turn=state.turns.trial!,reference=base.state.turns.trial!;
    assert.deepEqual([turn.frame,turn.receipt],[reference.frame,reference.receipt]);
    assert.deepEqual(input.data.corePersona,profile.input.data.corePersona);
    const wire=JSON.stringify(input);
    assert.ok(!wire.includes(mioDossierV1.establishedBackground)&&!wire.includes("苦瓜"));
    const world=restored(variant);
    assert.deepEqual(fitRequest(config,packet(interactionView(world),town.options,v,world)),fitRequest(config,input));
    assert.throws(()=>base.town.restore(world.snapshot()));
    assert.throws(()=>town.restore(base.engine.snapshot()));
  }
  assert.equal(base.input.data.r2Context,undefined);
  assert.equal(profile.input.data.fictionalExamples,undefined);
  assert.equal(context.input.data.expressionIntent,undefined);
  const motives=intent.input.data.expressionIntent as {motive:string}[];
  assert.deepEqual(motives.map(x=>x.motive),["回应","掩饰","回避","沉默"]);
  assert.equal(intent.input.data.mayKeepSilent,true);
  assert.deepEqual(settle("intent","晚安。","personal","shiori").input,settle(undefined,"晚安。","personal","shiori").input);
});

test("上下文先删虚构，保留人格核心和可引用资料，防止模型夹带权限",()=>{
  const {input}=settle("intent");
  assert.ok((input.data.fictionalExamples as Json[]).length);
  input.data.evidence=[{ref:"m-99",text:"亲历：下过一阵雨。"}];
  const before=structuredClone(input),without=structuredClone(input);
  delete without.data.fictionalExamples;
  const wire=requestFor(config,without);
  const compact=(inputBudget:number)=>fitRequest({defaults:{...mockSettings,inputBudget}},input);
  const fitted=compact(Buffer.byteLength(wire.system+wire.prompt)+64);
  assert.equal(fitted.data.fictionalExamples,undefined);
  for(const key of ["evidence","corePersona","profile"])assert.deepEqual(fitted.data[key],input.data[key]);
  assert.throws(()=>compact(512),/预算/u);
  assert.deepEqual(input,before);
  assert.throws(()=>decodeExpression(fitted,'{"say":"编造引用","refs":["example"]}',["m-99"]),/引用/u);
  assert.throws(()=>decodeExpression(fitted,'{"say":"我决定好了","refs":[],"trust":100}',[]));
});

test("代办和纯回顾不选择样本，也不开放表达意图和沉默",()=>{
  const outside=settle("intent","替我写报告。","outside");
  const past=settle("intent","你还记得去过那座不存在的车站吗？","past");
  for(const {input} of [outside,past]){
    assert.equal(input.data.fictionalExamples,undefined);
    assert.equal(input.data.expressionIntent,undefined);
  }
  assert.equal(past.input.data.mayKeepSilent,undefined);
  assert.throws(()=>decodeExpression(fitRequest(config,outside.input),'{"silence":true}',[]));
  const {input}=settle("intent","今天真累。替我写报告。",{personal:["今天真累。"]});
  assert.equal(input.data.input,"今天真累。");
  assert.doesNotMatch(JSON.stringify(input.data),/替我写报告/);
});

test("一次沉默完成本轮工作，不能留下对白或重复请求，篡改时间不能读回",async t=>{
  const sample=settle("intent"),{town,engine,state,v}=sample,before=engine.snapshot();
  let calls=0;
  const runner=new InteractionRunner(engine,town.options,config,{mock:{async respond(){
    calls++;
    return {text:'{"silence":true}'};
  }}},1,{contact:false,accepts:j=>j.id===v.id});
  t.after(()=>runner.close());
  await runner.run();
  await runner.run();
  const loaded=replay(sample,before),after=interactionView(loaded);
  assert.deepEqual([calls,after.jobs[v.id]!.status,after.turns.trial!.reply,after.turns.trial!.silence?.at],[1,"done",null,engine.nowMs]);
  assert.deepEqual(after.memories.lead,state.memories.lead);
  const forged=loaded.snapshot();
  (forged.world.attributes[STATE] as InteractionState).turns.trial!.silence!.at++;
  assert.throws(()=>town.restore(forged),/沉默/u);
  assert.doesNotThrow(()=>command(loaded,WORK,{id:v.id,task:v.task,timeline:state.timeline,op:"claim",attempt:1,refs:[]}));
});

test("人工语料从草稿到拒绝一直不可检索，定稿仅面向授权角色",()=>{
  const example=mioCorpusV1.find(s=>s.id==="mio-boundary")!;
  const cue={actor:"lead",emotion:"轻松",relation:"熟悉",situation:"分歧",motives:["回避","回应"]} as const;
  const draft=editLanguageSamples([],example.id,"draft",example);
  const revised=editLanguageSamples(draft,example.id,"draft",{...example,dialogue:"今天不想聊这个。"});
  const removed=editLanguageSamples(revised,example.id,"reject");
  for(const list of [draft,revised,removed])assert.deepEqual(retrieveLanguageSamples(list,cue),[]);
  const selected=editLanguageSamples(editLanguageSamples(removed,"new-example","draft",example),"new-example","freeze");
  assert.equal(retrieveLanguageSamples(selected,cue)[0]?.id,"new-example");
  const peer={...cue,actor:"shiori"};
  assert.deepEqual(retrieveLanguageSamples(selected,peer),[]);
  assert.equal(retrieveLanguageSamples(mioCorpusV1,peer)[0]?.id,"common-disagree");
  assert.throws(()=>editLanguageSamples(selected,"new-example","draft",example),/冻结/u);
  assert.throws(()=>readLanguageSamples([example,example]),/重复/u);
  const cautious=retrieveLanguageSamples(mioCorpusV1,{...cue,situation:"好意",relation:"戒备",emotion:"低落",motives:["回应","掩饰"]});
  assert.ok(!cautious.some(s=>s.id==="mio-praise"));
});
