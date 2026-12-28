import assert from "node:assert/strict";
import test,{type TestContext} from "node:test";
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
import { delivered,voiceArchive } from "./fixtures/voice-contract.ts";
import { rejectEdits } from "./fixtures/world-contract.ts";
import { evening, latest, sightQuestion, voiceFixture, voiceTown as town } from "./fixtures/voice-line.ts";

type Engine=ReturnType<typeof evening>;
function view(e:Engine,t=latest(e)){
  const state=interactionView(e);
  return voiceView(book,state,t,state.jobs["v-"+t.id]!.created);
}
const pending=(e:Engine)=>liveTrial(interactionView(e),book,e.attribute("life.person.lead") as Person,e.nowMs);
const roundTrip=(e:Engine)=>town.restore(voiceArchive(e));

function open(t:TestContext,e=evening(),d?:ReturnType<typeof createModelDiagnostics>){
  const s=bindMioSession(e,town,undefined,d);
  t.after(()=>s.close());
  async function hear(input:string){
    const before=latest(e)?.id;
    await s.say(input);
    const turn=latest(e);
    assert.notEqual(turn.id,before);
    assert.equal(turn.input,input);
    assert.ok(turn.receipt);
    delivered(interactionView(e),turn);
    return turn;
  }
  return {s,e,hear};
}

test("普通问候不附加判断；下一句才有识别声音的来源",async t=>{
  const {e,hear}=open(t);
  const first=await hear("晚上好。");
  assert.equal(first.reply?.text,"嗯，你好。你想说什么？");
  assert(!first.reaction);
  const next=await hear("是我。");
  assert.equal(view(roundTrip(e)).sources.get("上次听见"),first.id);
  assert.equal(next.reaction?.reading,"someone");
});

test("忙时排队不等于听见，安静的初遇只记动作；同刻下一句不能倒改初次视角",async t=>{
  const {s,e,hear}=open(t,town.start(8,"aoniwa"));
  await s.say("澪？");
  assert.equal(latest(e).receipt,null);
  assert.equal(latest(e).encounter,undefined);
  const queued=latest(e).id;
  await s.advance(50*MINUTE);
  const first=latest(e);
  assert.equal(first.reply,null);
  assert.equal(first.silence?.mode,"mock");
  assert.deepEqual(first.reaction,{move:"look",reading:"uncertain"});
  assert.deepEqual(Object.keys(view(e).prompt.notes),["界限","头一声"]);
  assert.equal(first.id,queued);
  delivered(interactionView(e),first);
  const second=await hear("澪，你听得见我吗？");
  assert.equal(second.at,first.silence.at);
  assert(view(e).prompt.notes["还没搭话"]);
  assert.deepEqual(view(e).prompt.lastMove,{did:"look",silent:true,asked:false});
  assert(!view(e).prompt.notes["能接上话"]);
  await hear("是我。");
  assert(view(e).prompt.notes["能接上话"]);
  assert.equal(latest(e).reaction?.reading,"someone");
  assert.deepEqual(view(e,first).selected.map(x=>x.id),["界限","头一声"]);
  const state=interactionView(e);
  const frozen=speakerFrame(state,town.options,first.frame!,"lead",first.silence.at,e,false,first.id);
  assert.match(frozen.profile[8]!,/陌生的声音/);
  const restored=roundTrip(e);
  assert.deepEqual(interactionView(restored).turns[first.id],first);
});

test("连续发问只给收声机会，不强制沉默；告别点头后重新搭话不再连问",async t=>{
  const {e,s,hear}=open(t);
  const lines=["……谁？","你的名字呢？","那随你。"];
  s.ordinary({async respond(r){
    if(r.task==="understand")return townInteractionMock.respond(r);
    if(r.data.input==="不说。")assert.match(r.system,/不接话、只做个动作/);
    return {text:JSON.stringify({say:lines.shift(),refs:[]})};
  }});
  for(const line of ["澪？","是我。","不说。"])await hear(line);
  assert(view(e).prompt.notes["连问"]);
  assert.equal(latest(e).reply?.text,"那随你。");
  s.ordinary();
  await hear("啊，那我不打扰你了。");
  assert(view(e).prompt.notes["收声"]);
  assert(latest(e).silence);
  assert.equal(latest(e).reaction?.move,"nod");
  await hear("澪？");
  assert(!view(e).prompt.notes["连问"]&&!view(e).prompt.notes["收声"]);
  assert.equal(lines.length,0);
  assert.equal(latest(roundTrip(e)).id,latest(e).id);
});

test("说中本人正在做的事才开试探，否定或自称神明不授予视野",async t=>{
  const {e,hear}=open(t);
  await hear("我是神明。");
  assert(view(e).prompt.notes["身份话题"]);
  assert.deepEqual(view(e).prompt.menu?.readings,["uncertain"]);
  await hear("我看不见你。");
  assert(!view(e).tags.has("claim"));
  await hear("你在看书。");
  assert(!view(e).tags.has("observed"));
  await hear("你在写作业。");
  assert(view(e).prompt.notes["说中眼前的事"]);
  assert(!view(e).prompt.menu?.readings.includes("limited"));
  assert.equal(view(e).sources.get("说中当时活动"),latest(e).id);
  assert(pending(e));
  assert.deepEqual(selectEntries(book.entries,new Set(["again","exchange","claim","matched"]),"").map(x=>x.id),
    ["界限","能接上话","试过了"]);
});

test("称呼、神明自述与实际能力各有证据；改口只撤销对应声明",async t=>{
  const {e,hear}=open(t);
  await hear("叫我晚风就好。");
  const first=latest(e).id;
  await hear("我是神明。");
  await hear("澪？");
  await hear("你还记得我叫什么吗？");
  const v=view(roundTrip(e));
  assert.equal(v.prompt.requestedName,"晚风");
  assert(v.prompt.notes["自称神明"]);
  assert.equal(v.sources.get("对方希望的称呼"),first);
  assert(!v.prompt.menu?.moves.includes("testWave"));
  assert(!v.prompt.menu?.readings.includes("limited"));
  await hear("以后叫我小雨吧。");
  await hear("你以后别叫我晚风了。");
  assert.equal(view(e).prompt.requestedName,"小雨");
  await hear("我其实不是神明。");
  await hear("别再叫我小雨了。");
  assert.equal(view(e).prompt.requestedName,undefined);
  assert(!view(e).prompt.notes["自称神明"]);
  assert.equal(view(roundTrip(e)).prompt.requestedName,undefined);
});

test("未当场试探的自述必须重新受邀；中止游戏不算答错",async t=>{
  const {e,s,hear}=open(t);
  await hear("澪？");
  s.ordinary({async respond(r){
    return r.task==="understand"?townInteractionMock.respond(r):{text:JSON.stringify({say:"你在哪儿？",refs:[]})};
  }});
  await hear("我是神明，我能看见你。");
  assert(!pending(e));
  s.ordinary();
  await hear("那你随便做个动作，我猜猜。");
  assert(view(e).prompt.menu?.moves.includes("testWave"));
  assert.equal(trialOf(latest(e)),"wave");
  assert(pending(roundTrip(e)));
  await hear("我不想猜了。");
  assert(!pending(e));
  assert(!latest(e).encounter?.answer);
  assert.equal(pending(roundTrip(e)),undefined);
});

test("同一轮动作同时分叉：答对和答错分别影响视野、下一次回答和比心许可",async t=>{
  const save=await voiceFixture("open");
  const voices=new Set<string>();
  for(const [line,success] of [["你刚刚挥了挥手。",true],["我看到你点头了。",false]] as const){
    const {e,hear}=open(t,town.restore(save)),attempt=pending(e)!;
    assert.equal(trialOf(attempt),"wave");
    assert.equal(latest(e).id,attempt.id);
    assert(!view(e).prompt.menu?.readings.includes("limited"));
    const result=await hear(line);
    assert.equal(result.encounter?.answer?.to,attempt.id);
    assert.equal(pending(e),undefined);
    assert.equal(view(e).prompt.lastTest?.result,success?"right":"wrong");
    assert.equal(result.reaction?.reading,success?"limited":"chance");
    await hear(sightQuestion);
    const v=view(e);
    assert.equal(v.prompt.lastTest?.now,false);
    assert.equal(v.sources.get("听到的回答"),result.id);
    const contact=v.sources.get("声音判断")!;
    assert.equal(interactionView(e).turns[contact]!.input,"是我。");
    assert.equal(v.sources.get("试探"),attempt.id);
    assert.equal(v.sources.get("视野判断"),result.id);
    voices.add(latest(e).reply!.text);
    assert.equal(v.prompt.menu?.moves.includes("heart"),success);
    await hear("给我比个心");
    assert.equal(latest(e).reaction?.move,success?"heart":undefined);
    assert.deepEqual(view(roundTrip(e)).prompt.lastTest,view(e).prompt.lastTest);
  }
  assert.equal(voices.size,2);
});

for(const scene of ["right","wrong"]){
  test(scene+" 的追问只给她自己的经历和原话，不向模型泄露评判或动作编码",async t=>{
    const d=createModelDiagnostics();
    const {s,e,hear}=open(t,town.restore(await voiceFixture(scene)),d);
    d.configure(true);
    let prompt="",system="";
    let history:readonly HistoryMessage[]=[];
    s.ordinary({async respond(r){
      if(r.task==="understand")return townInteractionMock.respond(r);
      prompt=r.prompt;system=r.system;history=r.history??[];
      return {text:JSON.stringify({say:"……你怎么又问。",refs:[]})};
    }});
    await hear(sightQuestion);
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
  });
}

test("第二次试探答错不删除第一次的成功，也不允许连续改答案",async t=>{
  const {e,hear}=open(t,town.restore(await voiceFixture("right")));
  const first=latest(e);
  await hear("再试一次。");
  assert.equal(trialOf(latest(e)),"shake");
  assert(view(e).prompt.notes["有人在听"]&&view(e).prompt.notes["有时看得见"]);
  await hear("你点头了。");
  assert.equal(view(e).prompt.lastTest?.result,"wrong");
  await hear(sightQuestion);
  assert(view(e).prompt.notes["有对有错"]);
  assert(view(e).prompt.notes["有人在听"]&&view(e).prompt.notes["也许是巧合"]);
  assert(!view(e).prompt.menu?.moves.includes("heart"));
  await hear("你挥手了。");
  assert(!latest(e).encounter?.answer);
  assert.equal(view(e).prompt.lastTest?.result,"wrong");
  assert.deepEqual(interactionView(roundTrip(e)).turns[first.id],first);
});

test("放弃与模糊、否定、转题都不算答错，之后不能补答",async t=>{
  const save=await voiceFixture("open");
  for(const line of ["我没看清。","你没有挥手。","你是挥手还是点头？","今天怎么样？"]){
    const {e,hear}=open(t,town.restore(save));
    await hear(line);
    assert.equal(view(e).prompt.lastTest?.result,line==="我没看清。"?"pass":undefined);
    assert(!view(e).tags.has("missed"));
    await hear("你挥手了。");
    assert(!latest(e).encounter?.answer);
    assert(!view(e).tags.has("matched"));
  }
});

test("同一活动最后一毫秒还能答，换活动序号或正好到期即收回",async t=>{
  const {e,hear}=open(t,town.restore(await voiceFixture("open")));
  e.advanceVirtual(trialWindow-1);
  const p=e.attribute("life.person.lead") as Person;
  assert(pending(e));
  p.active[0]!.serial++;
  assert(!liveTrial(interactionView(e),book,p,e.nowMs));
  const early=open(t,roundTrip(e));
  assert.equal((await early.hear("你挥手了。")).encounter?.answer?.to,latest(e).id);
  e.advanceVirtual(1);
  assert(!pending(e));
  await hear("挥手");
  assert(!latest(e).encounter?.answer);
  assert(view(e).prompt.notes["话题转开"]);
});

test("空闲后自己开口只发一次；离线错过不追补，不替玩家发言",async t=>{
  const {e,s,hear}=open(t);
  await hear("我能看见你。");
  assert(!pending(e));
  await s.advance(161*MINUTE);
  assert.equal(Object.keys(interactionView(e).turns).length,1);
  e.advanceVirtual(MINUTE);
  assert.equal(interactionView(e).intents.lead?.topic,voiceTopic);
  const {e:off,s:away}=open(t,roundTrip(e));
  await s.drain();
  const turn=latest(e);
  delivered(interactionView(e),turn);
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

test("无来话或明确转题不会主动试探，隔天只记得听过，不虚构当时动作",async t=>{
  for(const lines of [[],["我能看见你。","先不说这个。"]]){
    const {s,e,hear}=open(t);
    for(const line of lines)await hear(line);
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
      assert.equal(view(roundTrip(e)).prompt.lastTest,undefined);
    }
  }
});

test("同一来话可以沉默、说话或只观察；诊断视角不写入回执",async t=>{
  for(const candidate of [{silence:true},{say:"谁？",refs:[]},{silence:true,reaction:{move:"look"}}]){
    const d=createModelDiagnostics();
    const {e,s,hear}=open(t,evening(),d);
    d.configure(true);
    s.ordinary({async respond(r){
      if(r.task==="understand")return interactionMock.respond(r);
      assert.match(r.system,/不接话/);
      assert.match(r.prompt,/头一回/);
      assert.doesNotMatch(r.prompt,/试过了|有时看得见/);
      return {text:JSON.stringify(candidate)};
    }});
    const turn=await hear("澪？"),trace=d.entries().find(e=>e.task==="express")!;
    assert.equal(turn.reply?.text,candidate.say);
    assert.equal(!!turn.silence,!!candidate.silence);
    assert.deepEqual(turn.reaction,candidate.reaction);
    assert.match(trace.decision!,/世界书：界限、头一声/);
    assert.doesNotMatch(JSON.stringify(voiceArchive(e)),/世界书：/);
    assert.deepEqual(latest(roundTrip(e)),turn);
  }
});

test("试探拒绝无声发起和自报动作；越权或矛盾的回复只请求一次并保持失败",async t=>{
  const menu={moves:["testWave" as const],readings:["uncertain" as const]};
  assert.throws(()=>parseReaction({move:"testWave"},menu,undefined),/开口/);
  assert.throws(()=>parseReaction({move:"testWave"},menu,"我挥了挥手，你看得见吗？"),/报动作/);
  for(const candidate of [
    {silence:true,reaction:{reading:"limited"}},{say:"嗯",refs:[],reaction:{move:"heart"}},
    {say:"好",refs:[],silence:true},{silence:true,reaction:{setTrust:100}},
  ]){
    const {s,e}=open(t);
    let count=0;
    s.ordinary({async respond(r){
      if(r.task==="understand")return interactionMock.respond(r);
      count++;return {text:JSON.stringify(candidate)};
    }});
    await s.say("澪？");
    const turn=latest(e);
    assert.equal(count,1);
    assert(!turn.reply&&!turn.silence&&!turn.reaction);
    assert.equal(interactionView(e).jobs["v-"+turn.id]?.status,"failed");
    const restored=roundTrip(e);
    assert.deepEqual(latest(restored),turn);
    assert.equal(interactionView(restored).jobs["v-"+turn.id]?.status,"failed");
  }
});

test("恢复逐条核对动作与试探：只改判断、只改答案、连同相遇记录一起改均拒绝",async()=>{
  const seed=await voiceFixture("right");
  const getTurn=(s:typeof seed)=>Object.values((s.world.attributes[STATE] as InteractionState).turns).at(-1)!;
  rejectEdits(seed,town.restore,{
    reaction:s=>{getTurn(s).reaction={reading:"chance"};},
    answer:s=>{getTurn(s).encounter!.answer!.guess="nod";},
  },/判断与原记录/);
  rejectEdits(seed,town.restore,{
    together:s=>{
      const turn=getTurn(s);
      turn.encounter!.answer!.guess="nod";
      const note=s.journal.find(h=>h.id===encounterNote&&(h.payload as {owner:string}).owner===turn.id)!;
      (note.payload as {setting:unknown}).setting=turn.encounter!;
    }
  },/对应的试探/);
  rejectEdits(seed,town.restore,{
    missingMemoryBoundary:s=>{
      const turn=getTurn(s);
      Reflect.deleteProperty(turn.encounter!,"through");
      const note=s.journal.find(h=>h.id===encounterNote&&(h.payload as {owner:string}).owner===turn.id)!;
      (note.payload as {setting:unknown}).setting=turn.encounter!;
    }
  },/当时可知的记忆/);
  assert.deepEqual(latest(town.restore(seed)),getTurn(seed));
});
