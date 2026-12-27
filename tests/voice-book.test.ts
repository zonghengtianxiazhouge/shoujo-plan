import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townVoiceBook as book } from "../src/content/town/voice-book.ts";
import { interactionView, STATE } from "../src/interaction/state.ts";
import { speakerFrame } from "../src/interaction/speaker-knowledge.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { encounterNote, liveTrial, parseReaction, selectEntries, trialOf, trialWindow, voiceTopic, voiceView } from "../src/interaction/voice-book.ts";
import { MINUTE, type Person } from "../src/life/types.ts";
import { createModelDiagnostics } from "../src/model/diagnostics.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import type { HistoryMessage } from "../src/model/history-messages.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { evening, latest, sightQuestion, voiceFixture, voiceTown as town } from "./fixtures/voice-line.ts";

type Engine=ReturnType<typeof evening>;
function view(e:Engine,t=latest(e)){
  const state=interactionView(e);
  return voiceView(book,state,t,state.jobs["v-"+t.id]!.created);
}
const pending=(e:Engine)=>liveTrial(interactionView(e),book,e.attribute("life.person.lead") as Person,e.nowMs);
const roundTrip=(e:Engine)=>town.restore(readManualSave(writeManualSave(e.snapshot())));

test("普通问候沿用小镇原话；听见这句仍可成为后来认出声音的经历",async t=>{
  const e=evening(),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.say("晚上好。");
  const first=latest(e);
  assert.equal(first.reply?.text,"嗯，你好。你想说什么？");
  assert(!first.reaction);
  await s.say("是我。");
  assert.equal(view(e).sources.get("上次听见"),first.id);
  assert.equal(latest(e).reaction?.reading,"someone");
});

test("忙时尚未听到；初遇可以只有动作，同刻下一句才认出声音，存读不重演",async t=>{
  const e=town.start(8,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.say("澪？");
  assert.equal(latest(e).receipt,null);
  assert.equal(latest(e).encounter,undefined);
  await s.advance(50*MINUTE);
  const first=latest(e);
  assert.equal(first.reply,null);
  assert.equal(first.silence?.mode,"mock");
  assert.deepEqual(first.reaction,{move:"look",reading:"uncertain"});
  assert.deepEqual(Object.keys(view(e).prompt.notes),["界限","头一声"]);
  await s.say("澪，你听得见我吗？");
  const second=latest(e);
  assert.equal(second.at,first.silence.at);
  assert(view(e).prompt.notes["还没搭话"]);
  assert.deepEqual(view(e).prompt.lastMove,{did:"look",silent:true,asked:false});
  assert(!view(e).prompt.notes["能接上话"]);
  await s.say("是我。");
  assert(view(e).prompt.notes["能接上话"]);
  assert.equal(latest(e).reaction?.reading,"someone");
  assert.deepEqual(view(e,first).selected.map(x=>x.id),["界限","头一声"]);
  const state=interactionView(e);
  const frozen=speakerFrame(state,town.options,first.frame!,"lead",first.silence.at,e,false,first.id);
  assert.match(frozen.profile[8]!,/陌生的声音/);
  assert.deepEqual(roundTrip(e).snapshot(),e.snapshot());
});

test("连着问过可以收住，告别也能只点头；不强制沉默、不把动作试探计作连续追问",async t=>{
  const e=evening(),s=bindMioSession(e,town);
  t.after(()=>s.close());
  const lines=["……谁？","你的名字呢？","那随你。"];
  s.ordinary({unified:false,async respond(r){
    if(r.task==="understand")return townInteractionMock.respond(r);
    if(r.data.input==="不说。")assert.match(r.system,/不接话、只做个动作/);
    return {text:JSON.stringify({say:lines.shift(),refs:[]})};
  }});
  for(const line of ["澪？","是我。","不说。"])await s.say(line);
  assert(view(e).prompt.notes["连问"]);
  assert.equal(latest(e).reply?.text,"那随你。");
  s.ordinary();
  await s.say("啊，那我不打扰你了。");
  assert(view(e).prompt.notes["收声"]);
  assert(latest(e).silence);
  assert.equal(latest(e).reaction?.move,"nod");
  await s.say("澪？");
  assert(!view(e).prompt.notes["连问"]&&!view(e).prompt.notes["收声"]);
  assert.deepEqual(roundTrip(e).snapshot(),e.snapshot());
});

test("词只唤起话题；本人当时在做的事才算说中，不从自称直接放行能力",async t=>{
  const e=evening(),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.say("我是神明。");
  assert(view(e).prompt.notes["身份话题"]);
  assert.deepEqual(view(e).prompt.menu?.readings,["uncertain"]);
  await s.say("我看不见你。");
  assert(!view(e).tags.has("claim"));
  await s.say("你在看书。");
  assert(!view(e).tags.has("observed"));
  await s.say("你在写作业。");
  assert(view(e).prompt.notes["说中眼前的事"]);
  assert(!view(e).prompt.menu?.readings.includes("limited"));
  assert.equal(view(e).sources.get("说中当时活动"),latest(e).id);
  assert(pending(e));
  assert.deepEqual(selectEntries(book.entries,new Set(["again","exchange","claim","matched"]),"").map(x=>x.id),
    ["界限","能接上话","试过了"]);
});

test("称呼、自称和实际能力互不替代，改口后不沿用撤回的说法",async t=>{
  const e=evening(),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.say("叫我晚风就好。");
  const first=latest(e).id;
  await s.say("我是神明。");
  await s.say("澪？");
  await s.say("你还记得我叫什么吗？");
  const v=view(roundTrip(e));
  assert.equal(v.prompt.requestedName,"晚风");
  assert(v.prompt.notes["自称神明"]);
  assert.equal(v.sources.get("对方希望的称呼"),first);
  assert(!v.prompt.menu?.moves.includes("testWave"));
  assert(!v.prompt.menu?.readings.includes("limited"));
  await s.say("以后叫我小雨吧。");
  await s.say("你以后别叫我晚风了。");
  assert.equal(view(e).prompt.requestedName,"小雨");
  await s.say("我其实不是神明。");
  await s.say("别再叫我小雨了。");
  assert.equal(view(e).prompt.requestedName,undefined);
  assert(!view(e).prompt.notes["自称神明"]);
});

test("听到能看见但没当场试探：对方另起一句邀她做动作，才重新提供不报答案的机会",async t=>{
  const e=evening(),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.say("澪？");
  s.ordinary({unified:false,async respond(r){
    return r.task==="understand"?townInteractionMock.respond(r):{text:JSON.stringify({say:"你在哪儿？",refs:[]})};
  }});
  await s.say("我是神明，我能看见你。");
  assert(!pending(e));
  s.ordinary();
  await s.say("那你随便做个动作，我猜猜。");
  assert(view(e).prompt.menu?.moves.includes("testWave"));
  assert.equal(trialOf(latest(e)),"wave");
  assert(pending(roundTrip(e)));
  await s.say("我不想猜了。");
  assert(!pending(e));
  assert(!latest(e).encounter?.answer);
});

test("同一邀请分叉：动作和明确答案形成经历，同一句话、同一时刻出现不同判断",async t=>{
  const save=await voiceFixture("open");
  const voices=new Set<string>();
  for(const [line,success] of [["你刚刚挥了挥手。",true],["我看到你点头了。",false]] as const){
    const e=town.restore(save),s=bindMioSession(e,town),attempt=pending(e)!;
    t.after(()=>s.close());
    assert.equal(trialOf(attempt),"wave");
    assert.equal(latest(e).id,attempt.id);
    assert(!view(e).prompt.menu?.readings.includes("limited"));
    await s.say(line);
    const result=latest(e);
    assert.equal(result.encounter?.answer?.to,attempt.id);
    assert.equal(pending(e),undefined);
    assert.equal(view(e).prompt.lastTest?.result,success?"right":"wrong");
    assert.equal(result.reaction?.reading,success?"limited":"chance");
    await s.say(sightQuestion);
    const v=view(e);
    assert.equal(v.prompt.lastTest?.now,false);
    assert.equal(v.sources.get("听到的回答"),result.id);
    const contact=v.sources.get("声音判断")!;
    assert.equal(interactionView(e).turns[contact]!.input,"是我。");
    assert.equal(v.sources.get("试探"),attempt.id);
    assert.equal(v.sources.get("视野判断"),result.id);
    voices.add(latest(e).reply!.text);
    assert.equal(v.prompt.menu?.moves.includes("heart"),success);
    await s.say("给我比个心");
    assert.equal(latest(e).reaction?.move,success?"heart":undefined);
    assert.deepEqual(roundTrip(e).snapshot(),e.snapshot());
  }
  assert.equal(voices.size,2);
});

test("追问不发判断题：只给澪亲历的动作、可听的来话与日常处境，不发命中标签、分数或示范答案",async t=>{
  for(const scene of ["right","wrong"]){
    const e=town.restore(await voiceFixture(scene)),d=createModelDiagnostics(),s=bindMioSession(e,town,undefined,d);
    t.after(()=>s.close());
    d.configure(true);
    let prompt="",system="";
    let history:readonly HistoryMessage[]=[];
    s.ordinary({unified:false,async respond(r){
      if(r.task==="understand")return townInteractionMock.respond(r);
      prompt=r.prompt;system=r.system;history=r.history??[];
      return {text:JSON.stringify({say:"……你怎么又问。",refs:[]})};
    }});
    await s.say(sightQuestion);
    const {input,voiceBook}=JSON.parse(prompt);
    assert.deepEqual(history.map(h=>h.role),Array(5).fill(["user","assistant"]).flat());
    assert.equal(JSON.parse(history[0]!.content).input,"澪？");
    assert.equal(JSON.parse(history[1]!.content).silence,true);
    assert(history.every(m=>!Object.hasOwn(JSON.parse(m.content),"now")));
    assert(!view(e).prompt.notes["连问"]);
    assert.equal(input,sightQuestion);
    assert.equal(typeof voiceBook,"string");
    assert.match(voiceBook,/你挥了挥手/);
    assert.equal(JSON.parse(history.at(-2)!.content).input,scene==="right"?"你挥手了。":"你点头了。");
    const previous=Object.values(interactionView(e).turns).at(-2)!;
    assert.equal(JSON.parse(history.at(-1)!.content).say,previous.reply?.text);
    assert.doesNotMatch(system+prompt+history.map(h=>h.content).join(""),/lastTest|lastMove|"result"|"guess"|"reading"|testWave|说中了|没猜中|正确|错误|还不信|我不可能信你的/);
    assert.equal(latest(e).reply?.text,"……你怎么又问。");
    const trace=d.entries().find(r=>r.task==="express")!;
    assert.match(trace.decision!,scene==="right"?/试过了/:/没猜中/);
  }
});

test("重复试探不覆写对声音的认识；后来的反例和之前的成功都留得住",async t=>{
  const e=town.restore(await voiceFixture("right")),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.say("再试一次。");
  assert.equal(trialOf(latest(e)),"shake");
  assert(view(e).prompt.notes["有人在听"]&&view(e).prompt.notes["有时看得见"]);
  await s.say("你点头了。");
  assert.equal(view(e).prompt.lastTest?.result,"wrong");
  await s.say(sightQuestion);
  assert(view(e).prompt.notes["有对有错"]);
  assert(view(e).prompt.notes["有人在听"]&&view(e).prompt.notes["也许是巧合"]);
  assert(!view(e).prompt.menu?.moves.includes("heart"));
  await s.say("你挥手了。");
  assert(!latest(e).encounter?.answer);
  assert.equal(view(e).prompt.lastTest?.result,"wrong");
});

test("弃答不是答错；否定、含混、换话题、过时或中途换活动不结算",async t=>{
  const save=await voiceFixture("open");
  for(const line of ["我没看清。","你没有挥手。","你是挥手还是点头？","今天怎么样？"]){
    const e=town.restore(save),s=bindMioSession(e,town);
    t.after(()=>s.close());
    await s.say(line);
    assert.equal(view(e).prompt.lastTest?.result,line==="我没看清。"?"pass":undefined);
    assert(!view(e).tags.has("missed"));
    await s.say("你挥手了。");
    assert(!latest(e).encounter?.answer);
    assert(!view(e).tags.has("matched"));
  }
  const e=town.restore(save),s=bindMioSession(e,town);
  t.after(()=>s.close());
  e.advanceVirtual(trialWindow-1);
  const p=e.attribute("life.person.lead") as Person;
  assert(pending(e));
  p.active[0]!.serial++;
  assert(!liveTrial(interactionView(e),book,p,e.nowMs));
  e.advanceVirtual(1);
  assert(!pending(e));
  await s.say("挥手");
  assert(!latest(e).encounter?.answer);
  assert(view(e).prompt.notes["话题转开"]);
});

test("本人主动：换到独处活动时才可能叫住声音；不追加玩家发言，不重复发起，离线过境不追问",async t=>{
  const e=evening(),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.say("我能看见你。");
  assert(!pending(e));
  await s.advance(161*MINUTE);
  assert.equal(Object.keys(interactionView(e).turns).length,1);
  e.advanceVirtual(MINUTE);
  assert.equal(interactionView(e).intents.lead?.topic,voiceTopic);
  const off=roundTrip(e),away=bindMioSession(off,town);
  t.after(()=>away.close());
  await s.drain();
  const turn=latest(e);
  assert.equal(turn.input,null);
  assert.equal(turn.topic,voiceTopic);
  assert.equal(turn.encounter?.stage?.action,"idle");
  assert(view(e).prompt.notes["一个人时的好奇"]);
  assert.equal(pending(e)?.id,turn.id);
  await s.drain();
  assert.equal(latest(e).id,turn.id);
  assert.equal(pending(roundTrip(e))?.id,turn.id);
  await away.advance(50*MINUTE);
  assert.equal(Object.keys(interactionView(off).turns).length,1);
  assert(!pending(off));
});

test("无干预或已经转开话题时不主动；跨日记得听过而不虚构动作",async t=>{
  for(const lines of [[],["我能看见你。","先不说这个。"]]){
    const e=evening(),s=bindMioSession(e,town);
    t.after(()=>s.close());
    for(const line of lines)await s.say(line);
    assert(!pending(e));
    await s.advance(162*MINUTE);
    assert.equal(Object.keys(interactionView(e).turns).length,lines.length);
    if(lines.length){
      await s.advance(20*60*MINUTE);
      await s.say("澪？");
      if(!latest(e).receipt)await s.advance(50*MINUTE);
      assert(view(e).prompt.notes["隔了一阵"]);
      assert.equal(view(e).prompt.lastMove,undefined);
      assert.equal(view(e).prompt.lastTest,undefined);
      assert.deepEqual(roundTrip(e).snapshot(),e.snapshot());
    }
  }
});

test("同一轮可沉默、可只开口、可观察；诊断按本人角度展示依据，不入档",async t=>{
  for(const candidate of [{silence:true},{say:"谁？",refs:[]},{silence:true,reaction:{move:"look"}}]){
    const e=evening(),d=createModelDiagnostics(),s=bindMioSession(e,town,undefined,d);
    t.after(()=>s.close());
    d.configure(true);
    s.ordinary({unified:false,async respond(r){
      if(r.task==="understand")return interactionMock.respond(r);
      assert.match(r.system,/不接话/);
      assert.match(r.prompt,/头一回/);
      assert.doesNotMatch(r.prompt,/试过了|有时看得见/);
      return {text:JSON.stringify(candidate)};
    }});
    await s.say("澪？");
    const turn=latest(e),trace=d.entries().find(e=>e.task==="express")!;
    assert.equal(turn.reply?.text,candidate.say);
    assert.equal(!!turn.silence,!!candidate.silence);
    assert.deepEqual(turn.reaction,candidate.reaction);
    assert.equal(interactionView(e).jobs["v-"+turn.id]?.status,"done");
    assert.match(trace.decision!,/世界书：界限、头一声/);
    assert(!writeManualSave(e.snapshot()).includes("世界书："));
    assert.deepEqual(roundTrip(e).snapshot(),e.snapshot());
  }
});

test("无依据的认知、越权动作、报出答案和同时说话沉默都不能送达，也不触发再请求",async t=>{
  const menu={moves:["testWave" as const],readings:["uncertain" as const]};
  assert.throws(()=>parseReaction({move:"testWave"},menu,undefined),/开口/);
  assert.throws(()=>parseReaction({move:"testWave"},menu,"我挥了挥手，你看得见吗？"),/报动作/);
  for(const candidate of [
    {silence:true,reaction:{reading:"limited"}},{say:"嗯",refs:[],reaction:{move:"heart"}},
    {say:"好",refs:[],silence:true},{silence:true,reaction:{setTrust:100}},
  ]){
    const e=evening(),s=bindMioSession(e,town);
    t.after(()=>s.close());
    let count=0;
    s.ordinary({unified:false,async respond(r){
      if(r.task==="understand")return interactionMock.respond(r);
      count++;return {text:JSON.stringify(candidate)};
    }});
    await s.say("澪？");
    const turn=latest(e);
    assert.equal(count,1);
    assert(!turn.reply&&!turn.silence&&!turn.reaction);
    assert.equal(interactionView(e).jobs["v-"+turn.id]?.status,"failed");
    assert.deepEqual(roundTrip(e).snapshot(),e.snapshot());
  }
});

test("存档不能私改本人选择，也不能把上轮的明确回答改作别的动作",async()=>{
  const save=await voiceFixture("right");
  const state=save.world.attributes[STATE] as InteractionState;
  const turn=Object.values(state.turns).at(-1)!;
  const old=turn.reaction!;
  turn.reaction={reading:"chance"};
  assert.throws(()=>town.restore(save),/判断与原记录/);
  turn.reaction=old;
  turn.encounter!.answer!.guess="nod";
  assert.throws(()=>town.restore(save),/判断与原记录/);
  const note=save.journal.find(h=>h.id===encounterNote&&(h.payload as {owner:string}).owner===turn.id)!;
  (note.payload as {setting:unknown}).setting=turn.encounter!;
  assert.throws(()=>town.restore(save),/对应的试探/);
});
