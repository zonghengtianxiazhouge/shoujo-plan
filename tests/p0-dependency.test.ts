import assert from "node:assert/strict";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { Json } from "../src/core/json.ts";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { meetVoice } from "./fixtures/lived-stories.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { interactionLife, interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { MINUTE } from "../src/life/types.ts";
import { command, createInteractionRegistry, restoreInteractionWorld, startInteractionWorld } from "../src/interaction/runtime.ts";
import { BEGIN, WORK, STATE, interactionView as view } from "../src/interaction/state.ts";
import { confideTopic, shareTopic } from "../src/interaction/relationship.ts";
import type { Choice, InteractionState } from "../src/interaction/types.ts";
import { packet } from "../src/interaction/work.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { mockSettings } from "../src/model/tasks.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { readManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";

const town = officialTown(), opening = town.start(20261206).snapshot();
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

test("four independent relationship combinations reach actor-local expression and diary as two descriptions", async () => {
  for (const trust of [5,75]) for (const dep of [5,75]) {
    const engine = await knownListener(trust,dep);
    const intent = view(engine).intents.lead!;
    assert.equal(intent.topic,dep === 75 ? confideTopic : shareTopic);
    contact(engine);
    const s = view(engine), turn = Object.values(s.turns).find(t => t.actor === "lead" && t.input===null)!;
    assert.equal(turn.topic,intent.topic);
    const expression = packet(s,town.options,s.jobs["v-"+turn.id]!);
    const diary = Object.values(s.jobs).find(j => j.task === "daily" && j.actor === "lead")!;
    for (const req of [expression,packet(s,town.options,diary)]) {
      const relation = (req.data.profile as string[])[8]!;
      assert.match(relation,trust === 75 ? /相信承诺/ : /还不太相信承诺/);
      assert.match(relation,dep === 75 ? /向对方倾诉或求助/ : /先自己想想/);
      assert.doesNotMatch(relation,/\d/);
      assert.doesNotMatch(JSON.stringify(req.data),/"dependency"|"trustChange"|"dependencyChange"|有件事只有千夏知道/u);
    }
    assert.equal(s.dependency.shiori,town.options.dependency.initial);
  }
});

test("plain chat leaves both axes alone, high dependency neither advances a busy reply nor grants a relay", async () => {
  const e = townAxes(5,95);
  begin(e,"neutral","晚霞像一块草莓布丁。");
  assert.equal(view(e).jobs["u-neutral"]!.status,"waiting");
  e.advanceVirtual(55*MINUTE); await deliver(e);
  assert.equal(view(e).turns.neutral!.receipt!.trustChange,0);
  assert.equal(view(e).turns.neutral!.receipt!.dependencyChange,0);
  begin(e,"relay","请帮我转述原话。",{type:"relay",to:"shiori",observation:"k-0"});
  const observations = storyView(e).nextObservation;
  await deliver(e);
  assert.match(view(e).turns.relay!.receipt!.disposition,/不愿转述/);
  assert.equal(storyView(e).nextObservation,observations);
  assert.equal(view(e).dependency.lead,95);
});

test("only the first grounded reply to a delivered, still-relevant confidence earns reliance, including across reloads", async () => {
  const e = await knownListener(75,75); contact(e);
  const pending = e.snapshot();
  await deliver(e);
  const snap = e.snapshot(), source = Object.values(view(e).turns).find(t=>t.actor==="lead"&&t.input===null&&t.topic===confideTopic)!.id;
  assert.match(view(e).turns[source]!.reply!.text,/心事/);
  begin(e,"listen","好，慢慢说。"); await deliver(e);
  const receipt = view(e).turns.listen!.receipt!;
  assert.equal(view(e).turns.listen!.listeningTo,source);
  assert.equal(receipt.dependencyChange,2); assert.equal(receipt.trustChange,0);
  assert.equal(view(e).dependency.lead,77);
  const after = town.restore(e.snapshot());
  begin(after,"listen","好，慢慢说。");
  command(after,WORK,{op:"result",timeline:view(e).timeline,id:"u-listen",task:"understand",attempt:1,mode:"mock",value:{items:[]}});
  begin(after,"again","我愿意听你说"); await deliver(after);
  assert.equal(view(after).dependency.lead,77); assert.equal(view(after).turns.again!.receipt!.dependencyChange,0);

  for (const [text,elapsed] of [["我在听。但你只许找我，不许和别人说。",0],["我在听。",241*MINUTE]] as const) {
    const branch = town.restore(snap); branch.advanceVirtual(elapsed);
    begin(branch,"answer",text); await deliver(branch);
    assert.equal(view(branch).turns.answer!.receipt!.dependencyChange,0);
  }
  for (const closed of [{decline:"private"},{decline:"pass"},{unknown:true}]) {
    const branch = town.restore(pending);
    await deliver(branch,town.options,{async respond() { return {text:JSON.stringify(closed)}; }});
    begin(branch,"answer","我在听。"); await deliver(branch);
    assert.equal(view(branch).turns.answer!.listeningTo,undefined);
    assert.equal(view(branch).dependency.lead,75);
  }
  const notDelivered = town.restore(pending);
  begin(notDelivered,"too-early","我在听。"); await deliver(notDelivered);
  assert.equal(view(notDelivered).turns["too-early"]!.receipt!.dependencyChange,0);
});

test("real completion of a registered voluntary support offer grows reliance from zero and replays once", async () => {
  const e = townAxes(75,0);
  begin(e,"support","我邀请你一起读书",{type:"offer",key:"read"}); await deliver(e);
  const before = view(e).turns.support!.receipt!;
  assert.equal(before.dependencyChange,0); assert.equal(view(e).dependency.lead,0);
  assert.match(before.disposition,/我接受/);
  assert.equal(view(e).turns.support!.completedSupport,undefined);
  const split = town.restore(e.snapshot());
  e.advanceVirtual(DAY_MS);
  split.advanceVirtual(DAY_MS/2); split.advanceVirtual(DAY_MS/2);
  assert.deepEqual(split.snapshot(),e.snapshot()); assert.deepEqual(town.restore(e.snapshot()).snapshot(),e.snapshot());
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
  const wrong = e.snapshot();
  (wrong.world.attributes[STATE] as InteractionState).turns.support!.completedSupport!.actionRef = "a-99999";
  assert.throws(()=>town.restore(wrong));

  const mixed = townAxes(75,1);
  begin(mixed,"mixed","只准找我；我邀请你一起读书。",{type:"offer",key:"read"}); await deliver(mixed);
  mixed.advanceVirtual(DAY_MS);
  assert.equal(view(mixed).turns.mixed!.completedSupport,undefined);
  assert.equal(view(mixed).dependency.lead,1);
});

test("trust can tip a marginal player's proposal, dependency cannot force it, and scores stay bounded", async () => {
  for (const [trust,dep,accept] of [[5,99,false],[75,0,true]] as const) {
    const {engine,config} = lab(trust,dep);
    begin(engine,"read","我建议一起看书。"); await deliver(engine,config,interactionMock);
    const t = view(engine).turns.read!;
    assert.match(t.receipt!.disposition,accept ? /我接受/ : /不接受/);
    engine.advanceVirtual(8*60*MINUTE);
    // Even the accepted Monday lab appointment is blocked later by travel.
    assert.equal(storyView(engine).archive[t.receipt!.chain!]!.status,accept ? "failed" : "completed");
    assert.equal(view(engine).dependency.lead,dep);
  }
  const engine = townAxes(75,99);
  begin(engine,"cap","我邀请你一起读书",{type:"offer",key:"read"}); await deliver(engine);
  engine.advanceVirtual(DAY_MS);
  assert.equal(view(engine).dependency.lead,100);
  assert.equal(view(engine).turns.cap!.completedSupport!.dependencyChange,1);
});

test("legacy saves seed only today's independent metric; malformed maps and private text reject the whole import", () => {
  const raw = gunzipSync(Buffer.from(readFileSync(new URL("./fixtures/p4-0cb9d5e.save.gz.b64",import.meta.url),"utf8"),"base64")).toString();
  const snapshot = readManualSave(raw), life = interactionLife(), config = interactionOptions();
  const registry = createInteractionRegistry(life,campusStories(),config);
  const restored = restoreInteractionWorld(registry,life,config,snapshot);
  const old = snapshot.world.attributes[STATE] as Record<string,Json>, newer = view(restored);
  assert.equal(old.version,1); assert.ok(!("dependency" in old)); assert.equal(newer.version,2);
  assert.deepEqual(newer.dependency,{lead:config.dependency.initial,friend:config.dependency.initial});
  assert.deepEqual(newer.turns,old.turns); assert.deepEqual(newer.pages,old.pages); assert.deepEqual(newer.dayProfiles,old.dayProfiles);
  const modern = townAxes(75,5).snapshot();
  const legacy = structuredClone(modern), legacyState = legacy.world.attributes[STATE] as Record<string,Json>;
  legacyState.version = 1; delete legacyState.dependency;
  assert.equal(view(town.restore(legacy)).dependency.lead,town.options.dependency.initial);
  for (const v of [-1,101,"5",null,undefined]) {
    const bad = structuredClone(modern), d = (bad.world.attributes[STATE] as InteractionState).dependency as Record<string,unknown>;
    if (v === undefined) delete d.lead; else d.lead = v;
    assert.throws(()=>town.restore(bad));
  }
  const extra = structuredClone(modern); (extra.world.attributes[STATE] as InteractionState).dependency.stranger = 22;
  assert.throws(()=>town.restore(extra));
  const neutral = townAxes(75,5); neutral.advanceVirtual(beforeInitiative);
  const bad = neutral.snapshot(), state = bad.world.attributes[STATE] as InteractionState;
  state.dayProfiles.lead![8] += "；私人事实";
  assert.throws(()=>town.restore(bad));
});

test("offline time alone changes neither relationship and equal worlds have equal life and story outcomes", () => {
  const two = [townAxes(5,0),townAxes(5,100)];
  for (const engine of two) {
    engine.setRate("offline",1); engine.catchUp(2*DAY_MS);
    assert.equal(view(engine).trust.lead,5);
    assert.equal(Object.keys(view(engine).turns).length,0);
  }
  assert.deepEqual(two.map(e=>view(e).dependency.lead),[0,100]);
  const objective = (engine:SimulationEngine) => Object.fromEntries(Object.entries(engine.snapshot().world.attributes).filter(([k])=>k!==STATE));
  assert.deepEqual(objective(two[0]!),objective(two[1]!));
});
