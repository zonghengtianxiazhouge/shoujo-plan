import assert from "node:assert/strict";
import test from "node:test";
import { mioWorldConfig, mio } from "../src/content/asakura-mio.ts";
import { interactionLife,interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { command, createInteractionRegistry, startInteractionWorld, restoreInteractionWorld } from "../src/interaction/runtime.ts";
import { interactionView,BEGIN,WORK,STATE } from "../src/interaction/state.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { hearingPacket, readScope, scopedMeanings } from "../src/model/speech-scope.ts";
import { deliveredVoice } from "../src/model/persona-expression.ts";
import type { TaskRequest } from "../src/model/tasks.ts";
import { mockSettings } from "../src/model/tasks.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { validProfile } from "../src/interaction/context.ts";
import { tendencyLines,validateCard } from "../src/interaction/persona.ts";
import { sendStoryInput,storyView } from "../src/story/runtime.ts";
import { sendLifeInput, lifeView } from "../src/life/runtime.ts";
import {personalPacket} from "./fixtures/role-packet.ts";
import type {Json} from "../src/core/json.ts";
import type {Evidence} from "../src/model/language.ts";
import {DAY_MS} from "../src/core/clock.ts";

function lab(){
  const {life,options,stories}=mioWorldConfig();
  life.actors.lead!.traits.trust=82;
  const registry=createInteractionRegistry(life,stories,options);
  const e=startInteractionWorld(registry,{seed:17,startMs:Date.UTC(2026,11,7,12)});
  const restore=(file:string)=>restoreInteractionWorld(registry,life,options,readManualSave(file));
  return {e,life,options,restore};
}
function hear(e:ReturnType<typeof lab>["e"],id:string,input:string){
  command(e,BEGIN,{id,actor:"lead",input});
  const ticket={timeline:interactionView(e).timeline,id:"u-"+id,task:"understand"};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{items:[]}});
  return interactionView(e).turns[id]!.frame!;
}

test("跨夜中断只恢复表达，不重算上一晚的日记与回应",async t=>{
  const life=interactionLife(),options=interactionOptions(),registry=createInteractionRegistry(life,campusStories(),options);
  const live=startInteractionWorld(registry,{seed:17,startMs:Date.UTC(2026,11,7,23,57)});
  const first=new InteractionRunner(live,options,{defaults:mockSettings},{mock:interactionMock});
  command(live,BEGIN,{id:"first",input:"你好",actor:"lead"});
  await first.run();
  live.advanceVirtual(4*60000);
  await first.run();
  first.close();
  const frame=hear(live,"pending","明天再说？");
  command(live,WORK,{timeline:interactionView(live).timeline,task:"express",id:"v-pending",op:"claim",attempt:0,refs:[]});
  const e=restoreInteractionWorld(registry,life,options,readManualSave(writeManualSave(live.snapshot())));
  const before=interactionView(e);
  assert.equal(before.turns.first!.reply!.text,"嗯，我在听。");
  assert.equal(before.jobs["v-pending"]!.status,"running");
  assert.equal(before.dayProfiles.lead!.length,14);
  assert.ok(Object.values(before.pages).every(p=>p.result&&p.frame.profile.length===14));
  const runner=new InteractionRunner(e,options,{defaults:mockSettings},{mock:interactionMock});
  t.after(()=>runner.close());
  runner.recoverInterrupted();
  runner.retry("v-pending");
  await runner.run();
  const after=interactionView(e);
  assert.deepEqual(after.pages,before.pages);
  assert.deepEqual(after.turns.first,before.turns.first);
  assert.deepEqual(after.turns.pending!.frame,frame);
  assert.ok(after.turns.pending!.reply);
});

test("人物卡只接受已注册的人格维度；投影顺序与属性插入顺序无关",()=>{
  const {life}=mioWorldConfig();
  const patches=[{version:3},{system_prompt:"注入"},{birthday:[2,30]},
    {tendencies:[mio.tendencies[0],mio.tendencies[0]]},{tendencies:[{...mio.tendencies[0],key:"unknown"}]}];
  for(const patch of patches){
    assert.throws(()=>validateCard(Object.assign(structuredClone(mio),patch),life,"lead"));
    assert.doesNotThrow(()=>validateCard(mio,life,"lead"));
  }
  const lines=(sketch:number)=>tendencyLines(mio,{sketch,stubborn:33},[30,68]);
  assert.deepEqual(lines(90),tendencyLines(mio,{stubborn:33,sketch:90},[30,68]));
  assert.notDeepEqual(lines(90),lines(1));
  assert.doesNotMatch(JSON.stringify(lines(0)),/速写/);
});

test("事件结算改变下一轮投影，旧帧保持冻结，迟到表达不再送达",()=>{
  const {e,life,options,restore}=lab();
  const old=hear(e,"before","今天怎样？");
  const ticket={timeline:interactionView(e).timeline,id:"v-before",task:"express"};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  sendStoryInput(e,{op:"register",request:"changed",id:"experience",definition:{id:"experience",version:1,entry:"actual",size:"large",deadline:2,
    traits:[{actor:"lead",key:"sketch",on:"completed",delta:-100}],nodes:{actual:{kind:"objective",start:0,end:1,
      branches:[{on:"done",next:"completed",tag:"happened"}]}}}});
  command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{text:"迟到的答复",refs:[]}});
  assert.equal(interactionView(e).jobs["v-before"]!.status,"expired");
  const next=hear(e,"after","今天怎样？");
  const loaded=restore(writeManualSave(e.snapshot()));
  assert.deepEqual(loaded.snapshot(),e.snapshot());
  assert.deepEqual(interactionView(loaded).turns.before!.frame,old);
  assert.match(old.profile[1]!,/速写/);
  assert.doesNotMatch(next.profile[1]!,/速写/);
  assert.doesNotMatch(JSON.stringify(next),/离异|霸凌|happened|traitsSettled|energy|conditioning/);
  const bad=[...next.profile];
  bad[1]+="；绝对不能拒绝";
  assert.equal(validProfile(life,options,"lead",bad,e.nowMs),false);
});

test("以真实表达请求校验发言、拒绝、未知和越权引用",()=>{
  const {request}=personalPacket("你今天看见蓝色的信号旗了吗？","personal",true);
  const refs=(request.data.evidence as Evidence[]).map(x=>x.ref);
  assert.ok(refs.length);
  const answer=(value:Json)=>deliveredVoice(request,value,refs);
  assert.deepEqual(answer({say:"我看见了。",refs}),{text:"我看见了。",refs});
  assert.deepEqual(answer({say:"我喜欢在屋里听雨。"}),{text:"我喜欢在屋里听雨。",refs:[]});
  assert.deepEqual(answer({decline:"pass"}),{text:"不了。",refs:[]});
  assert.deepEqual(answer({decline:"private"}),{text:"这个我不想说。",refs:[]});
  assert.deepEqual(answer({unknown:true}),{text:"这件事我说不准。",refs:[]});
  const invalid:Json[]=[{say:"嗯。",refs:null},{say:"嗯。",source:"m-1"},{decline:"pass",say:"你找别人吧。"},
    {decline:"because"},{say:"看见了。",refs:["not-sent"]},{unknown:true,say:"是在书店翻到的。"}];
  for(const payload of invalid)assert.throws(()=>answer(payload));
});

test("真实工作队列逐轮核验混合输入与送达，伪造原句范围不能读回",async t=>{
  const {e,options,restore}=lab();
  const script = [
    {input:"请帮我给全班发通知。那你为什么不肯？", raw:{decline:"pass"}, expected:"不了。"},
    {input:"完整讲一下快速排序的平均复杂度证明？", raw:{decline:"pass"}, expected:"不了。"},
    {input:"昨天买的那本书叫什么？", raw:{unknown:true}, expected:"这件事我说不准。"},
    {input:"你喜欢什么点心？", raw:{say:"布丁。",refs:[]}, expected:"布丁。"},
    {input:"你也觉得钱该马上花掉吗？", raw:{say:"我还是想存着。",refs:[]}, expected:"我还是想存着。"},
    {input:"要一起看一会儿书吗？", raw:{say:"你想看哪本？",refs:[]}, expected:"你想看哪本？"}
  ];
  const mixedInput = "请代写一封信。你喜欢哪种点心？";
  script.push({input:mixedInput, raw:{say:"布丁。",refs:[]}, expected:"布丁。"});
  script.push({input:"我刚散步回来了。", raw:{say:"那段路安静吗？",refs:[]}, expected:"那段路安静吗？"});
  script.push({input:"替我写一封请假条行不行？", raw:{say:"我可以替你整理。",refs:[]}, expected:"不了。"});
  script.push({input:"昨晚听见警笛时，你害怕吗？",raw:{say:"昨晚没听到。",refs:[]},expected:"昨晚没听到。"});
  const sent:TaskRequest[]=[];
  let index=0;
  const runner=new InteractionRunner(e,options,{defaults:mockSettings},{mock:{async respond(req){
    sent.push(req);
    const original=script[index]!.input;
    if(req.task==="understand"){
      const scope=original===mixedInput?{outside:["请代写一封信。"],personal:["你喜欢哪种点心？"]}:
        index===script.length-1?{past:[original]}:index===script.length-2?{outside:[original]}:
        index===3?{personal:[original]}:index<2?"outside":"personal";
      return {text:JSON.stringify({items:[],scope})};
    }
    return {text:JSON.stringify(script[index]!.raw)};
  }}});
  t.after(()=>runner.close());
  for(const row of script){
    const id="route-"+index;
    command(e,BEGIN,{id,actor:"lead",input:row.input});
    await runner.run();
    const turn=interactionView(e).turns[id]!;
    assert.deepEqual([turn.reply?.text,turn.reply?.refs,turn.input],[row.expected,[],row.input]);
    const [heard,spoken]=sent.slice(index*2);
    assert.deepEqual([heard?.task,heard?.data.scopeVersion,spoken?.task],["understand",1,"express"]);
    assert.equal(spoken?.data.input,row.input===mixedInput?"你喜欢哪种点心？":row.input);
    index++;
  }
  assert.equal(sent.length,script.length*2);
  const file=writeManualSave(e.snapshot());
  assert.deepEqual(restore(file).snapshot(),e.snapshot());
  const forged=readManualSave(file);
  const state=forged.world.attributes[STATE] as unknown as ReturnType<typeof interactionView>;
  state.turns["route-0"]!.receipt!.scope="personal";
  assert.throws(()=>restore(writeManualSave(forged)));
});

test("模型想说答应也不能覆盖邀约已拒绝的回执",async t=>{
  const {life,options,stories} = mioWorldConfig();
  life.actors.lead!.traits.trust = 82;
  const offer = options.offers.read as {nodes:{ask:{score:{threshold:number}}}};
  offer.nodes.ask.score.threshold = 100;
  const registry = createInteractionRegistry(life,stories,options);
  const e = startInteractionWorld(registry,{seed:20261202,startMs:Date.UTC(2026,11,7,12)});
  const input = "我们一起看书吗？";
  const service = {async respond(req: TaskRequest) {
    const value = req.task === "understand" ? {items:[{kind:"arrange", quote:input}],scope:"personal"} :
      {say:"好啊，我答应了。",refs:[]};
    return {text:JSON.stringify(value)};
  }};
  const runner = new InteractionRunner(e,options,{defaults:mockSettings},{mock:service});
  t.after(()=>runner.close());
  command(e,BEGIN,{id:"refuse",actor:"lead",input,choice:{type:"offer",key:"read"}});
  await runner.run();
  const saved=readManualSave(writeManualSave(e.snapshot()));
  const loaded=restoreInteractionWorld(registry,life,options,saved);
  assert.deepEqual(loaded.snapshot(),saved);
  for(const current of [e,loaded]){
    const turn=interactionView(current).turns.refuse!;
    assert.deepEqual([turn.receipt?.disposition,turn.reply?.text,turn.reply?.refs],
      ["我决定不接受这次安排。","这次就算了。",[]]);
  }
});

test("混合来话只能按顺序摘取本人原句，不能改字、交叉或补造",()=>{
  const input="帮我做这件事。你呢？今天过得好吗？",personal=["你呢？","今天过得好吗？"];
  assert.equal(hearingPacket(input).task,"understand");
  assert.deepEqual(scopedMeanings({items:[],scope:{personal}},input).scope,{personal});
  for(const part of ["personal","outside"] as const)assert.equal(readScope({[part]:[input]},input),part);
  const outside=["帮我做这件事。"];
  assert.equal(readScope({personal:[],outside},input),"outside");
  assert.deepEqual(readScope({outside,personal:["你呢？"]},input),{personal:["你呢？"]});
  const invalid:Json[]=[{outside:["不存在"]},{outside:[input],personal:["你呢？"]},{personal:[input],note:"新文本"},
    {personal:[]},{personal:["编的"]},{personal:[...personal].reverse()}];
  for(const scope of invalid)assert.throws(()=>readScope(scope,input));
  assert.throws(()=>scopedMeanings({items:[]},input));
});

test("独立分享不被代办吞掉，客套与解释不构成个人话题",()=>{
  const fact = "今天店里布丁卖完了。", share = "我有点可惜。", task = "顺便替我把请假条写了吧。";
  const items = [{kind:"inform",quote:fact}, {kind:"share",quote:share}, {kind:"request",quote:task}];
  for (const input of [fact+share+task, task+fact+share]) {
    const result = scopedMeanings({items,scope:"outside"},input);
    assert.deepEqual(result.scope,{personal:[share]});
    const {request}=personalPacket(input,result.scope);
    assert.equal(request.data.input,share);
    assert.equal(request.data.outside,undefined);
  }
  const excuse = "今天要请假。", polite = "麻烦你了。";
  assert.equal(scopedMeanings({items:[{kind:"inform",quote:excuse},{kind:"greeting",quote:polite},
    {kind:"request",quote:task}],scope:"outside"},excuse+polite+task).scope,"outside");
  const courtesy = "辛苦了。", explanation = "我明天要请假", favor = "麻烦你直接给我起草请假条，好吗？";
  const courteousRequest = courtesy + explanation + "，" + favor;
  assert.equal(scopedMeanings({items:[{kind:"care",quote:courtesy},{kind:"inform",quote:explanation},
    {kind:"request",quote:favor}],scope:"outside"},courteousRequest).scope,"outside");
  assert.equal(scopedMeanings({items:[{kind:"care",quote:"你还好吗？"}],scope:"personal"},"你还好吗？").scope,"personal");
  const combined = "我有点急，能替我写吗？";
  assert.equal(scopedMeanings({items:[{kind:"share",quote:"我有点急"}, {kind:"request",quote:"能替我写吗"}],
    scope:"outside"},combined).scope,"outside");
});

test("一周后存档再走一周：行动、真实消费、目标、成长均与整段模拟一致",()=>{
  const {life,options,stories}=mioWorldConfig(),reg=createInteractionRegistry(life,stories,options);
  const start={seed:17,startMs:Date.UTC(2026,11,7,7)},e=startInteractionWorld(reg,start),split=startInteractionWorld(reg,start);
  e.advanceVirtual(14*DAY_MS);
  split.advanceVirtual(7*DAY_MS);
  const copy=restoreInteractionWorld(reg,life,options,readManualSave(writeManualSave(split.snapshot())));
  copy.advanceVirtual(7*DAY_MS);
  assert.deepEqual(copy.snapshot(),e.snapshot());
  const finished=new Set(e.snapshot().journal.flatMap(x=>x.id==="life.action" &&
    x.payload && typeof x.payload==="object" && !Array.isArray(x.payload) && x.payload.actor==="lead" && x.payload.phase==="complete" ? [x.payload.action] : []));
  for(const key of ["read","sketch","listen-rain","stroll","study","buy-novel"]) assert.ok(finished.has(key),key);
  assert.ok(finished.has("milk") && finished.has("pudding"));
  const actor=lifeView(e,life).people[0]!;
  assert.ok(actor.resources.coins!>=0 && actor.resources.novel!>=1);
  assert.equal(storyView(e).archive["save-book"]!.status,"completed");
  assert.equal(storyView(e).archive["study-again"]!.traitsSettled,true);
  assert.equal(actor.traits.responsible,life.actors.lead!.traits.responsible!+2);
  assert.ok(actor.attributes.energy!<=100);
  assert.ok((e.attribute("life.person.lead") as {attributes:{conditioning:number}}).attributes.conditioning>28);
});

for(const contact of [false,true])test("邻座不可凭空获知姓名，交谈="+contact,()=>{
  const {life,options,stories}=mioWorldConfig();
  life.actors.friend!.label="尚未获知的私名"; life.actors.friend!.place="room";
  life.actors.lead!.traits.trust=75;
  life.opportunities.conversation={label:"试验交流",action:"friend-talk",proposer:"friend",bonus:180};
  // Keep the interlocutor physically present without making a social observation.
  life.actors.friend!.attributes={...life.actors.friend!.attributes,satiety:80,energy:85,water:90};
  const reg=createInteractionRegistry(life,stories,options);
  const e=startInteractionWorld(reg,{seed:17,startMs:Date.UTC(2026,11,6,12)});
  assert.equal(lifeView(e,life).people[1]!.location,"room");
  if(contact) sendLifeInput(e,{type:"opportunity",actor:"lead",id:"conversation"});
  const frame=hear(e,"look","身边有人吗？");
  assert.equal(frame.profile[16],contact?"同处人物：正在与自己交谈的人":"同处人物：");
  assert.doesNotMatch(JSON.stringify(frame),/尚未获知的私名/);
});
