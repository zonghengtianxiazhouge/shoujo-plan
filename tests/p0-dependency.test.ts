import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import type { Json } from "../src/core/json.ts";
import { mechanismTown } from "./fixtures/mechanism-town.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { meetVoice } from "./fixtures/lived-stories.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { interactionLife, interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { MINUTE } from "../src/life/types.ts";
import { command, createInteractionRegistry, startInteractionWorld } from "../src/interaction/runtime.ts";
import { BEGIN, WORK, STATE, interactionView as view } from "../src/interaction/state.ts";
import { confideTopic, shareTopic } from "../src/interaction/relationship.ts";
import type { Choice, InteractionState } from "../src/interaction/types.ts";
import { packet } from "../src/interaction/work.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { mockSettings } from "../src/model/tasks.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { storyView } from "../src/story/runtime.ts";
import { forkSave, rejectEdits } from "./fixtures/world-contract.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

const town = mechanismTown(), opening = town.start(20261206).snapshot();
const beforeInitiative = (23 * 60 + 10) * MINUTE;
function townAxes(trust: number, dependency: number) {
  const snap = structuredClone(opening), state = snap.world.attributes[STATE] as InteractionState;
  state.trust.lead = trust; state.dependency.lead = dependency;
  return town.restore(snap);
}
function begin(engine: SimulationEngine, id: string, input: string, choice: Choice | null = null) {
  command(engine,BEGIN,{id,actor:"lead",input,choice});
}
function contact(engine: SimulationEngine) {
  command(engine,WORK,{op:"contact",actor:"lead",timeline:view(engine).timeline});
}
async function knownListener(trust:number,dep:number){
  const e=townAxes(trust,dep),until=e.nowMs+beforeInitiative,session=bindMioSession(e,town);
  try{await meetVoice(e,session);}finally{session.close();}
  assert.equal(view(e).trust.lead,trust);
  assert.equal(view(e).dependency.lead,dep);
  e.advanceVirtual(until-e.nowMs);
  return e;
}
async function deliver(engine: SimulationEngine, config = town.options, port: TaskPort = townInteractionMock) {
  const runner = new InteractionRunner(engine,config,{defaults:mockSettings},{mock:port},1,
    {contact:false,accepts:j => j.actor === "lead" && (j.task === "express" || j.task === "understand")});
  try { await runner.run(); } finally { runner.close(); }
}
const fixture = { startMs: Date.UTC(2026,11,7,7), seed: 19 };
function lab(trust: number, dep: number, threshold = 14) {
  const life = interactionLife(), config = interactionOptions();
  life.actors.lead!.traits.trust = trust;
  config.dependency.initial = dep;
  const draft = config.offers.read as {nodes:{ask:{score:{weight:number;threshold:number}}}};
  draft.nodes.ask.score.weight = 0; draft.nodes.ask.score.threshold = threshold;
  const registry = createInteractionRegistry(life,campusStories(),config);
  return {life,config,registry,engine:startInteractionWorld(registry,fixture)};
}

function resume(engine:SimulationEngine) {
  return forkSave(engine,snapshot=>town.restore(snapshot));
}
function axes(engine:SimulationEngine) {
  const state=view(engine);
  return [state.trust.lead,state.dependency.lead];
}

test("信任与依赖的四象限：只改变本人的语气和主动话题，日记与来信不得带内部数值和他人私事", async () => {
  for (const [trust,dep] of [[5,5],[5,75],[75,5],[75,75]] as const) {
    const engine = await knownListener(trust,dep);
    const topic = dep===75 ? confideTopic : shareTopic;
    assert.equal(view(engine).intents.lead!.topic,topic);
    contact(engine);
    const s = view(engine);
    const turn = Object.values(s.turns).find(t=>t.actor==="lead" && t.input===null)!;
    assert.equal(turn.topic,topic);
    const diary = Object.values(s.jobs).find(j=>j.task==="daily" && j.actor==="lead")!;
    for (const job of [s.jobs["v-"+turn.id]!,diary]) {
      const {data} = packet(s,town.options,job);
      const relation = (data.profile as string[])[8]!;
      assert.match(relation,trust===75 ? /相信承诺/ : /还不太相信承诺/);
      if (trust===75) assert.doesNotMatch(relation,/还不太相信承诺/);
      assert.match(relation,dep===75 ? /向对方倾诉或求助/ : /先自己想想/);
      assert.doesNotMatch(relation,/\d/);
      assert.doesNotMatch(JSON.stringify(data),/"dependency"|"trustChange"|"dependencyChange"|有件事只有千夏知道/u);
    }
    assert.equal(s.dependency.shiori,town.options.dependency.initial);
    assert.deepEqual(axes(engine),[trust,dep]);
  }
});

test("高依赖不解锁忙时回复和转述，不奖励普通闲聊",async()=>{
  const e = townAxes(5,95);
  begin(e,"neutral","晚霞像一块草莓布丁。");
  assert.equal(view(e).jobs["u-neutral"]!.status,"waiting");
  e.advanceVirtual(55*MINUTE);
  await deliver(e);
  const {trustChange,dependencyChange} = view(e).turns.neutral!.receipt!;
  assert.deepEqual([trustChange,dependencyChange],[0,0]);
  assert.deepEqual(axes(e),[5,95]);
  const branch = resume(e), observations=storyView(branch).nextObservation;
  begin(branch,"relay","请帮我转述原话。",{type:"relay",to:"shiori",observation:"k-0"});
  await deliver(branch);
  assert.match(view(branch).turns.relay!.receipt!.disposition,/不愿转述/);
  assert.equal(storyView(branch).nextObservation,observations);
  assert.equal(view(branch).dependency.lead,95);
});

test("倾诉在送达后才可承接，过期、占有式回复、拒答和重复回执不增加依赖",async()=>{
  const e = await knownListener(75,75);
  contact(e);
  const pending = writeManualSave(e.snapshot());
  const unread = () => town.restore(readManualSave(pending));
  const early = unread();
  begin(early,"too-early","我在听。");
  await deliver(early);
  assert.equal(view(early).turns["too-early"]!.receipt!.dependencyChange,0);
  for (const closed of [{decline:"private"},{decline:"pass"},{unknown:true}]) {
    const branch = unread();
    await deliver(branch,town.options,{async respond(){return {text:JSON.stringify(closed)};}});
    begin(branch,"answer","我在听。");
    await deliver(branch);
    assert.equal(view(branch).turns.answer!.listeningTo,undefined);
    assert.equal(view(branch).dependency.lead,75);
  }
  await deliver(e);
  const source = Object.values(view(e).turns).find(t=>t.actor==="lead"&&t.input===null&&t.topic===confideTopic)!.id;
  assert.match(view(e).turns[source]!.reply!.text,/心事/);
  for (const [text,delay] of [["我在听。但你只许找我，不许和别人说。",0],["我在听。",241*MINUTE]] as const) {
    const branch=resume(e);
    branch.advanceVirtual(delay);
    begin(branch,"answer",text);
    await deliver(branch);
    assert.equal(view(branch).turns.answer!.receipt!.dependencyChange,0);
  }
  begin(e,"listen","好，慢慢说。");
  await deliver(e);
  const listened = view(e).turns.listen!;
  assert.equal(listened.listeningTo,source);
  assert.deepEqual([listened.receipt!.trustChange,listened.receipt!.dependencyChange],[0,2]);
  assert.deepEqual(axes(e),[75,77]);
  const after = resume(e);
  begin(after,"listen","好，慢慢说。");
  command(after,WORK,{op:"result",timeline:view(e).timeline,id:"u-listen",task:"understand",attempt:1,mode:"mock",value:{items:[]}});
  begin(after,"again","我愿意听你说"); await deliver(after);
  assert.equal(view(after).dependency.lead,77); assert.equal(view(after).turns.again!.receipt!.dependencyChange,0);
});

test("接受邀约不等于履约：依赖由唯一的行动凭据结算，读档重放和重复邀约不翻倍", async () => {
  const e = townAxes(75,0);
  begin(e,"support","我邀请你一起读书",{type:"offer",key:"read"}); await deliver(e);
  const before = view(e).turns.support!.receipt!;
  assert.equal(before.dependencyChange,0); assert.equal(view(e).dependency.lead,0);
  assert.match(before.disposition,/我接受/);
  assert.equal(view(e).turns.support!.completedSupport,undefined);
  const split = resume(e);
  e.advanceVirtual(DAY_MS);
  split.advanceVirtual(DAY_MS/2);
  const continued = resume(split);
  continued.advanceVirtual(DAY_MS/2);
  assert.deepEqual(continued.snapshot(),e.snapshot());
  resume(e);
  const t = view(e).turns.support!;
  assert.deepEqual(t.receipt,before);
  assert.equal(t.completedSupport!.dependencyChange,3); assert.equal(view(e).dependency.lead,3);
  assert.equal(view(e).trust.lead,75);
  const evidence = e.snapshot().journal.filter(h => h.kind === "note" && h.id === "life.action" &&
    typeof h.payload === "object" && h.payload && !Array.isArray(h.payload) &&
    h.payload.actor === "lead" && h.payload.phase === "complete" && h.payload.origin === t.receipt!.chain &&
    "a-"+h.payload.serial === t.completedSupport!.actionRef);
  assert.equal(evidence.length,1);
  begin(e,"support","我邀请你一起读书",{type:"offer",key:"read"}); await deliver(e);
  assert.equal(view(e).dependency.lead,3);
  rejectEdits(e.snapshot(),snap=>town.restore(snap),{
    "伪造行动编号": snap => {
      (snap.world.attributes[STATE] as InteractionState).turns.support!.completedSupport!.actionRef = "a-99999";
    }
  });
  const mixed = townAxes(75,1);
  begin(mixed,"mixed","只准找我；我邀请你一起读书。",{type:"offer",key:"read"}); await deliver(mixed);
  mixed.advanceVirtual(DAY_MS);
  assert.equal(view(mixed).turns.mixed!.completedSupport,undefined);
  assert.equal(view(mixed).dependency.lead,1);
});

test("建议采纳取决于信任而非依赖；承诺还需要可行的实际路线", async () => {
  for (const [trust,dep,accept] of [[5,99,false],[75,0,true],[5,0,false],[75,99,true]] as const) {
    const {engine,config,registry} = lab(trust,dep);
    begin(engine,"read","我建议一起看书。"); await deliver(engine,config,interactionMock);
    const t = view(engine).turns.read!;
    assert.match(t.receipt!.disposition,accept ? /我接受/ : /不接受/);
    const restored = forkSave(engine,s=>new SimulationEngine(registry,s));
    restored.advanceVirtual(8*60*MINUTE);
    assert.equal(storyView(restored).archive[t.receipt!.chain!]!.status,accept ? "failed" : "completed");
    assert.equal(view(restored).dependency.lead,dep);
  }
});

test("接近上限的依赖只记实际增量",async()=>{
  const engine = townAxes(75,99);
  begin(engine,"cap","我邀请你一起读书",{type:"offer",key:"read"}); await deliver(engine);
  engine.advanceVirtual(DAY_MS);
  assert.equal(view(engine).dependency.lead,100);
  assert.equal(view(engine).turns.cap!.completedSupport!.dependencyChange,1);
});

test("恢复校验每位成员的关系值与日记来源，缺失关系表不能自动补值", () => {
  const e = townAxes(75,5);
  e.advanceVirtual(beforeInitiative);
  const saved = e.snapshot();
  rejectEdits(saved,s=>town.restore(s),{
    "缺少关系表": s=>{
      const state = s.world.attributes[STATE] as Record<string,Json>;
      delete state.dependency;
    },
    "局外人": s=>{ (s.world.attributes[STATE] as InteractionState).dependency.stranger=22; },
    "夹带私人事实": s=>{ (s.world.attributes[STATE] as InteractionState).dayProfiles.lead![8]+="；私人事实"; }
  });
  for (const value of [-1,101,"5",null,undefined]) {
    const malformed = structuredClone(saved);
    const dep = (malformed.world.attributes[STATE] as InteractionState).dependency as Record<string,unknown>;
    if (value===undefined) delete dep.lead;
    else dep.lead=value;
    assert.throws(()=>town.restore(malformed));
  }
});

test("无人回复的两天不积累关系分，极端依赖值也不会改写客观世界", () => {
  const objective = (engine:SimulationEngine) =>
    Object.fromEntries(Object.entries(engine.snapshot().world.attributes).filter(([k])=>k!==STATE));
  const low = townAxes(5,0), high = townAxes(5,100);
  for (const engine of [low,high]) engine.setRate("offline",1);
  for (let i=0;i<2;i++) {
    for (const engine of [low,high]) {
      engine.catchUp(DAY_MS);
      assert.equal(Object.keys(view(engine).turns).length,0);
    }
    assert.deepEqual(axes(low),[5,0]);
    assert.deepEqual(axes(high),[5,100]);
    assert.deepEqual(objective(low),objective(high));
  }
});
