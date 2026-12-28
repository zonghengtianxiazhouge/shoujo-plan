import assert from "node:assert/strict";
import test from "node:test";
import { campusLife, campusStories, bookstoreDraft } from "../src/content/story-lab.ts";
import { lifeLab } from "../src/content/life-lab.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { Json } from "../src/core/json.ts";
import { createLifeRegistry, lifeView, sendLifeInput, startLifeWorld } from "../src/life/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Fact, Person } from "../src/life/types.ts";
import { mockStoryProposal } from "../src/model/story-mock.ts";
import {forkSave, rejectAtomic, rejectEdits, advanceTogether} from "./fixtures/world-contract.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import { knownBy, sift, trace } from "../src/story/ledger.ts";
import { createStoryRegistry, restoreStoryWorld, sendStoryInput, startStoryWorld, STORY, STORY_DAY, STORY_TIMER, storyView } from "../src/story/runtime.ts";
import type { StoryOptions } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";

const monday = Date.UTC(2026, 11, 7, 7);
const seed = 20261201;
function world(options: StoryOptions = campusStories(), startMs = monday) {
  const life = campusLife();
  const registry = createStoryRegistry(life, options);
  const restore=(data:EngineSnapshot)=>restoreStoryWorld(registry,life,data);
  return {life, registry, restore, engine:startStoryWorld(registry,{startMs,seed})};
}
const minutes = (m: number) => m * MINUTE;
const add = (id: string, definition: Json) => ({ op: "register", request: `add-${id}`, id, definition });

function freeWindow(id: string, minute: number) {
  return add(id, { id, version: 1, deadline: 480, entry: "check", size: "small", nodes: {
    check: { kind: "objective", start: 0, end: 480,
      conditions: [{ type: "free", actor: "lead", key: "study", minute, duration: 5 }],
      branches: [{ on: "done", next: "completed", tag: "free-window" }] },
  } });
}
const ledger=(s:EngineSnapshot)=>s.world.attributes[STORY] as StoryState;
const timers=(s:EngineSnapshot,id=STORY_TIMER)=>s.world.events.filter(e=>e.id===id);

test("节点、检定和计数器不能冒用对象继承的名称",()=>{
  const {engine,restore}=world({});
  const draft=(node:string,check:string):Json=>({
    id:"decision",entry:node,version:1,deadline:10,size:"small",
    nodes:{[node]:{kind:"encounter",start:1,end:5,
      check:{id:check,actor:"lead",attribute:"knowledge",base:1,weight:0,maximum:1},
      branches:[{on:"pass",next:"completed",tag:"won"},{on:"fail",next:"failed",tag:"lost"}]}}
  });
  for (const invalid of [draft("constructor","draw"),draft("chance","constructor")])
    rejectAtomic(engine,()=>sendStoryInput(engine,add("decision",invalid)),/无效的注册 ID/);
  sendStoryInput(engine,add("decision",draft("chance","draw")));
  rejectEdits(engine.snapshot(),restore,{
    "访问次数":s=>{Object.assign(ledger(s).active.decision!.visits,{constructor:1});},
    "抽签次数":s=>{Object.assign(ledger(s).active.decision!.locks,{constructor:1});},
  },/无效的注册 ID/);
  const copy=forkSave(engine,restore);
  advanceTogether(engine,copy,MINUTE-1,1);
  const c=storyView(copy).archive.decision!;
  assert.deepEqual(c.visits,{chance:1});
  assert.equal(c.locks.draw?.attempts,1);
});

for(const channel of ["experienced","witnessed"]) test("多次冻结只推迟时间窗，结局特质依赖亲历："+channel,()=>{
    const life=campusLife();
    life.actors.lead!.weekly=[];
    life.actions.read!.auto={base:500,localOnly:true};
    const registry=createStoryRegistry(life);
    let engine=startStoryWorld(registry,{seed,startMs:monday});
    const trust=()=>lifeView(engine,life).people[0]!.traits.trust!;
    const before=trust();
    sendStoryInput(engine,add("path",{id:"path",entry:"start",version:1,deadline:6,size:"large",
      traits:[{actor:"lead",on:"completed",key:"trust",delta:2,experience:"meeting"}],nodes:{
        start:{kind:"objective",start:0,end:1,branches:[{on:"done",next:"finish",tag:"meeting",
          observations:[{actor:"lead",channel,place:"room",tag:"meeting"}]}]},
        finish:{kind:"objective",start:4,end:6,branches:[{on:"done",next:"completed",tag:"complete"}]}
      }}));
    assert.ok(storyView(engine).observations.some(o=>o.tag==="meeting"&&o.channel===channel));
    const restore=(snapshot:EngineSnapshot)=>restoreStoryWorld(registry,life,snapshot);
    let delay=0;
    for(const span of [2,3]){
      sendStoryInput(engine,{op:"pause",id:"path",request:"stop-"+span,freeze:true});
      const frozen=forkSave(engine,restore);
      delay+=minutes(span);
      advanceTogether(engine,frozen,minutes(span));
      engine=forkSave(frozen,restore);
      sendStoryInput(engine,{op:"resume",id:"path",request:"resume-"+span});
      const chain=storyView(engine).active.path!;
      assert.equal(chain.origin,monday);
      assert.equal(chain.windowOrigin,monday+delay);
      assert.equal(chain.deadline,monday+minutes(6)+delay);
      engine.advanceVirtual(MINUTE);
    }
    rejectEdits(engine.snapshot(),restore,{
      "同时挪动起始与截止":s=>{const chain=ledger(s).active.path!;chain.windowOrigin++;chain.deadline++;},
    },/冻结/);
    const copy=forkSave(engine,restore);
    advanceTogether(engine,copy,minutes(2)-1);
    assert.equal(trust(),before);
    advanceTogether(engine,copy,1);
    assert.equal(storyView(engine).archive.path?.status,"completed");
    assert.equal(trust(),before+(channel==="experienced"?2:0));
    assert.deepEqual(restore(engine.snapshot()).snapshot(),copy.snapshot());
});

test("空闲检查跨午夜保留上一晚课表，右边界不占用；两种起点都可恢复",()=>{
  const regular=world({});
  sendStoryInput(regular.engine,freeWindow("check-class",120));
  advanceTogether(regular.engine,forkSave(regular.engine,regular.restore),minutes(480));
  const life = campusLife();
  Object.assign(life.actors.lead!.weekly[0]!, { start: 23 * 60 + 50, window: 45 });
  const startMs = Date.UTC(2026, 11, 7, 20);
  const registry=createStoryRegistry(life);
  const engine=startStoryWorld(registry,{startMs,seed});
  for(const [id,offset] of [["during-class",245],["after-class",275]] as const)
    sendStoryInput(engine,freeWindow(id,offset));
  const state=storyView(forkSave(engine,s=>restoreStoryWorld(registry,life,s)));
  assert.ok(state.active["during-class"]);
  assert.equal(state.archive["after-class"]?.status, "completed");
});

test("索引字段顺序不影响读取，人物日结不能指向不存在的本人观察",()=>{
  const {engine,restore}=world();
  const initial = engine.snapshot();
  const watch = initial.world.attributes["story.watch"] as Record<string, string[]>;
  assert.ok(Object.keys(watch).length > 1);
  initial.world.attributes["story.watch"] = Object.fromEntries(Object.entries(watch).reverse());
  const loaded=restore(initial);
  advanceTogether(engine,loaded,DAY_MS);
  const saved = loaded.snapshot();
  const [report] = (saved.world.attributes[STORY] as StoryState).reports;
  const picks = report!.characters.lead!;
  assert.ok(picks.length);
  picks[0] = Object.fromEntries(Object.entries(picks[0]!).reverse()) as typeof picks[number];
  assert.deepEqual(restore(saved).snapshot(),saved);
  rejectEdits(saved,restore,{
    "无对应观察":s=>{ledger(s).reports[0]!.characters.lead![0]!.evidence=["k-999"];},
  },/人物日结/);
});

test("借还笔记跨六日：物品、信任和承诺真实结算，停课原因不自动进入转述",()=>{
  const {engine,life,restore}=world();
  const inventory=()=>lifeView(engine,life).people.map(p=>p.resources.notebook);
  engine.advanceVirtual(minutes(126));
  const live = storyView(engine);
  assert.equal(live.active["campus-loan"]?.node, "return");
  assert.equal(live.relationships.lead?.friend, 3);
  assert.deepEqual(inventory(),[0,1]);
  assert.ok(!live.facts.some(f=>f.tag==="probability-check"));
  advanceTogether(engine,forkSave(engine,restore),6*DAY_MS);
  const state = storyView(engine);
  const chain = state.archive["campus-loan"]!;
  assert.equal(chain.status, "completed");
  assert.equal(chain.locks["teacher-check"]?.attempts, 1);
  assert.equal(state.facts.filter((f) => f.tag === "traits-settled").length, 1);
  assert.equal(lifeView(engine, life).people[0]?.traits.trust, 23);
  assert.deepEqual(inventory(),[1,0]);
  const inspection = state.facts.find((f) => f.tag === "class-canceled")!;
  assert.ok(trace(state, inspection.id, "causes").some((f) => f.tag === "building-inspection"));
  const messages=(who:string,at:number)=>knownBy(storyView(engine),who,at);
  const proof=messages("lead",engine.nowMs).find(o=>o.tag==="class-canceled");
  assert.ok(proof && proof.id.startsWith("k-"));
  assert.ok(!messages("lead",engine.nowMs).some(o=>o.tag==="building-inspection"));
  const then=engine.nowMs;
  const heardBefore=messages("friend",then);
  assert.ok(!heardBefore.some(o=>o.tag==="class-canceled"));
  engine.advanceVirtual(DAY_MS);
  for(const request of ["once","repeat"])
    sendStoryInput(engine,{op:"tell",request,actor:"lead",to:"friend",observation:proof.id});
  assert.deepEqual(messages("friend",then),heardBefore);
  const told=storyView(forkSave(engine,restore));
  assert.deepEqual(knownBy(told, "friend", engine.nowMs).filter((o) => o.tag === "class-canceled").map((o) => o.channel), ["told"]);
  assert.deepEqual(Object.keys(knownBy(told, "friend", engine.nowMs).at(-1)!), ["id","learnedAt","tag","channel","from"]);
  const day = Math.floor((engine.nowMs - DAY_MS) / DAY_MS);
  const result = sift(told, day, ["lead","friend"], []);
  assert.ok(result.characters.friend!.every((c) => c.evidence.every((id) => id.startsWith("k-") &&
    knownBy(told, "friend", (day + 1) * DAY_MS - 1).some((o) => o.id === id))));
  assert.ok(state.facts.some((f) => f.tag === "bookstore-visited"));
  assert.ok(state.reports.some((r) => r.world.some((c) => c.pattern === "commitment-outcome")));
  assert.equal(state.facts.filter((f) => f.tag === "activity-result" && (f.data as { action: string }).action === "book-browse").length, 2);
});

test("外部提案校验先于登记和占位，不可越权写环境、插入脚本或走向缺失节点",()=>{
  const {engine}=world({limits:{active:1}});
  const draft=mockStoryProposal();
  const graph=(next:string,effects:Json[]=[])=>({id:"external",version:1,deadline:20,size:"small",entry:"start",
    nodes:{start:{kind:"objective",start:0,end:20,branches:[{on:"done",next,tag:"tag",effects}]}}});
  for(const [proposal,reason] of [[{...draft as object,script:"run()"} as Json,/未知字段/],
    [graph("completed",[{type:"environment",place:"school",closed:true}]),/不可直接修改/],
    [graph("missing"),/未知引用/]] as const)
    rejectAtomic(engine,()=>sendStoryInput(engine,add("reading",proposal)),reason);
  sendStoryInput(engine,add("reading",draft));
  rejectAtomic(engine,()=>sendStoryInput(engine,add("second",draft)),/容量/);
});

test("未来修订不改既往事实，冻结暂停与普通暂停的截止时间不同",()=>{
  const {engine,restore}=world({limits:{active:1}});
  const draft=mockStoryProposal();
  sendStoryInput(engine,add("reading",draft));
  engine.advanceVirtual(minutes(25));
  const committed=storyView(engine).facts;
  const revised = mockStoryProposal(true);
  sendStoryInput(engine, { op: "revise", request: "revise-reading", id: "reading", definition: revised });
  assert.deepEqual(storyView(engine).facts.slice(0,committed.length),committed);
  assert.equal(storyView(engine).active.reading?.version, 2);
  const bad = revised as { version: number; nodes: { offer: { start: number } } };
  bad.version = 3;
  bad.nodes.offer.start = 11;
  rejectAtomic(engine,()=>sendStoryInput(engine,{op:"revise",request:"rewrite",id:"reading",definition:bad}),/不可改写/);
  sendStoryInput(engine, { op: "pause", request: "pause-reading", id: "reading", freeze: true });
  assert.equal(timers(engine.snapshot()).length,0);
  advanceTogether(engine,forkSave(engine,restore),DAY_MS*2);
  sendStoryInput(engine, { op: "resume", request: "resume-reading", id: "reading" });
  advanceTogether(engine,forkSave(engine,restore),DAY_MS*2);
  assert.equal(storyView(engine).archive.reading?.status, "completed");
  assert.equal(engine.snapshot().world.events.some((e) => e.id === STORY_TIMER), false);
  assert.throws(() => sendStoryInput(engine, { ...add("reading", draft), request: "resurrect-reading" }), /不可复活/);
  const short: Json = { id: "short", version: 1, deadline: 10, size: "small", entry: "start", nodes: {
    start: { kind: "objective", start: 5, end: 10, conditions: [{ type: "fact", tag: "never-present" }],
      branches: [{ on: "done", next: "completed", tag: "unexpected" }] },
  }};
  sendStoryInput(engine, add("expires", short));
  sendStoryInput(engine, { op: "pause", request: "pause-expiry", id: "expires" });
  advanceTogether(engine,forkSave(engine,restore),minutes(11));
  assert.equal(storyView(engine).archive.expires?.status,"expired");
  assert.equal(timers(engine.snapshot()).length,0);
  assert.deepEqual(restore(engine.snapshot()).snapshot(),engine.snapshot());
});

test("降低上限只限制新建，合并失败不删旧链，成功后保留两个来源",()=>{
  const {engine,restore}=world({});
  const draft: Json = { id: "wait-for-proof", version: 1, deadline: 25, size: "small", entry: "waiting", nodes: {
    waiting: { kind: "objective", start: 10, end: 25, conditions: [{ type: "fact", tag: "missing-trigger" }],
      branches: [{ on: "done", next: "completed", tag: "never-progress" }] },
  }};
  for (let i = 0; i < 15; i++) sendStoryInput(engine, add(`pending-${i}`, draft));
  rejectAtomic(engine,()=>sendStoryInput(engine,add("extra",draft)),/容量/);
  sendStoryInput(engine, { op: "limits", request: "reduce-limit", limits: { active: 14 } });
  assert.equal(Object.keys(storyView(engine).active).length, 15);
  rejectAtomic(engine,()=>sendStoryInput(engine,{op:"replace",request:"invalid",id:"replacement",
    replaces:["pending-0","pending-1"],definition:{script:"no"}}),/未知字段/);
  sendStoryInput(engine, { op: "replace", request: "merge-plans", id: "replacement", replaces: ["pending-0","pending-1"], definition: draft });
  assert.equal(Object.keys(storyView(engine).active).length, 14);
  assert.deepEqual(storyView(engine).active.replacement?.causes, ["f-0","f-1"]);
  advanceTogether(engine,forkSave(engine,restore),minutes(25)-1,1);
  const state = storyView(engine);
  assert.equal(state.archive.replacement?.status, "expired");
  assert.ok(trace(state, state.archive.replacement!.latest!, "causes").every((f) => f.kind === "canceled"));
  assert.equal(timers(engine.snapshot()).length,0);
});

for(const [place,travelMinutes] of [["room",0],["shop",14]] as const)
  test("同刻交接先读完再赴约，最后一毫秒闭馆不得误判失败："+place,()=>{
    const life = campusLife();
    life.actors.lead!.weekly = [];
    life.actions.read!.auto = { base: 500, localOnly: true };
    if (place === "room") Object.assign(life.actions["book-browse"]!, { place, facility: "bed" });
    else life.places.shop!.opens=[0,8*60+95+travelMinutes+28]; // close at the exact end of the visit
    const registry = createStoryRegistry(life);
    const engine = startStoryWorld(registry, { seed, startMs: Date.UTC(2026, 11, 12, 8) });
    const reading = (engine.attribute("life.person.lead") as Person).active.find((r) => r.id === "read")!;
    const draft = bookstoreDraft() as { nodes: { invite: { start: number; end: number;
      offer: { actors: string[]; places: string[]; earliest: number; latest: number } };
      visit: { start: number; end: number } } };
    const start = 95 + travelMinutes;
    Object.assign(draft.nodes.invite, { start: 0, end: 20 });
    Object.assign(draft.nodes.invite.offer, { actors: ["lead"], places: [place], earliest: start, latest: start + 28 });
    Object.assign(draft.nodes.visit, { start: 1, end: start + 35 });
    sendStoryInput(engine, add("reading-boundary", draft));
    assert.equal(storyView(engine).active["reading-boundary"]?.slot?.depart, engine.nowMs + minutes(95));
    engine.advanceVirtual(minutes(95) - 1);
    assert.equal(engine.snapshot().world.events[0]?.id,STORY_TIMER);
    const pages = (engine.attribute("life.person.lead") as Person).resources.pages ?? 0;
    const resumed=forkSave(engine,s=>restoreStoryWorld(registry,life,s));
    advanceTogether(engine,resumed,1);
    const person = engine.attribute("life.person.lead") as Person;
    assert.equal(person.resources.pages, pages + 1);
    assert.equal(person.suspended.some((r) => r.serial === reading.serial), false);
    const actions = engine.snapshot().journal.filter((e) => e.id === "life.action" && e.atMs === engine.nowMs)
      .map((e) => e.payload as Fact).filter((f) => f.actor === "lead");
    assert.deepEqual(actions.filter((f) => f.serial === reading.serial).map((f) => f.phase), ["complete"]);
    assert.ok(actions.some((f) => f.origin === "reading-boundary" && f.phase === "start"));
    advanceTogether(engine,resumed,minutes(travelMinutes));
    const slot=storyView(engine).active["reading-boundary"]!.slot!;
    assert.equal(slot.stage,"actual");assert.equal(slot.start,engine.nowMs);
    assert.equal(slot.end,slot.start+minutes(28));
    assert.deepEqual(restoreStoryWorld(registry,life,engine.snapshot()).snapshot(),engine.snapshot());
    advanceTogether(engine,resumed,minutes(28)-1,1,MINUTE);
    assert.equal(storyView(engine).archive["reading-boundary"]?.status,"completed");
  });

test("答应后临时调课导致失约，不得结算为到店消费",()=>{
  const life = campusLife();
  const classPlan = life.actors.lead!.weekly[0]!;
  classPlan.days = [6];
  classPlan.start = 720;
  const registry = createStoryRegistry(life);
  const startMs = Date.UTC(2026, 11, 12, 8);
  const engine = startStoryWorld(registry, { startMs, seed });
  const raw = bookstoreDraft() as { nodes: { invite: { start: number; end: number; offer: { earliest: number; latest: number } };
    visit: { start: number; end: number } } };
  Object.assign(raw.nodes.invite, { start: 0, end: 25 });
  Object.assign(raw.nodes.invite.offer, { earliest: 115, latest: 143 });
  Object.assign(raw.nodes.visit, { start: 95, end: 161 });
  sendStoryInput(engine, add("book-after-change", raw));
  assert.equal(storyView(engine).active["book-after-change"]?.slot?.stage, "soft");
  const restore=(s:EngineSnapshot)=>restoreStoryWorld(registry,life,s);
  const unchanged=forkSave(engine,restore);
  sendLifeInput(engine, { type: "schedule", actor: "lead", id: "lesson", day: Math.floor(startMs / DAY_MS),
    override: { place: "classroom", start: 596, window: 45 } });
  advanceTogether(engine,forkSave(engine,restore),minutes(150));
  unchanged.advanceVirtual(minutes(150));
  assert.ok(storyView(unchanged).facts.some(f=>f.tag==="bookstore-visited"));
  const state = storyView(engine);
  assert.equal(state.archive["book-after-change"]?.status, "failed");
  assert.ok(state.facts.some((f) => f.tag === "bookstore-absent"));
  assert.equal(state.facts.some((f) => f.tag === "bookstore-visited"), false);
  assert.ok(lifeView(engine, life).people.every((p) => p.resources.zine === undefined));
});

test("锁定检定只在条件累计满足时解锁；前后修订均不额外消耗随机流",()=>{
  const { registry, life, engine } = world({});
  const draft = { id: "locked-test", version: 1, deadline: 180, size: "small", entry: "check", nodes: {
    check: { kind: "encounter", start: 0, end: 160, check: { id: "one-check", actor: "lead", attribute: "knowledge", base: 0,
      weight: 0, maximum: 2, unlock: { query: { type: "resource", actor: "lead", key: "coins", op: "gte", value: 0 }, delta: 2 } },
      branches: [{ on: "retry", next: "check", tag: "review-needed" }, { on: "pass", next: "finish", tag: "passed" },
      { on: "fail", next: "failed", tag: "failed-check" }] },
    finish: { kind: "objective", start: 165, end: 175, branches: [{ on: "done", next: "completed", tag: "finished" }] },
  }};
  sendStoryInput(engine, add("test-lock", draft));
  const original = engine.snapshot();
  assert.equal(storyView(engine).active["test-lock"]?.locks["one-check"]?.attempts, 1);
  const loaded=forkSave(engine,s=>restoreStoryWorld(registry,life,s));
  const revision = structuredClone(draft);
  revision.version = 2;
  revision.nodes.finish.start++;
  sendStoryInput(loaded, { op: "revise", request: "future-only", id: "test-lock", definition: revision });
  assert.deepEqual(loaded.snapshot().world.random, original.world.random);

  const bump = (id: string) => add(id, { id, version: 1, size: "small", deadline: 10, entry: "bump",
    nodes: { bump: { kind: "objective", start: 0, end: 9, branches: [{ on: "done", next: "completed", tag: id,
      effects: [{ type: "resource", actor: "lead", key: "coins", delta: 1 }] }] } } });
  for(const w of [engine,loaded]){
    sendStoryInput(w,bump("one-coin"));
    assert.deepEqual(w.snapshot().world.random,original.world.random);
    sendStoryInput(w,bump("two-coins"));
    const closed=storyView(w);
    assert.equal(closed.archive["test-lock"]?.locks["one-check"]?.attempts,2);
    assert.equal(closed.facts.filter(f=>f.tag==="probability-check").length,2);
  }
  assert.deepEqual(loaded.snapshot().world.random,engine.snapshot().world.random);
});

test("双方占位互斥，实际执行中取消可释放渠道、保留财物",()=>{
  const { engine, life, restore } = world({ limits: { newPerDay: 5 } }, Date.UTC(2026, 11, 12, 8));
  const invite = (id: string) => {
    const d = bookstoreDraft() as { id: string; nodes: { invite: { start: number; end: number; offer: { earliest: number; latest: number } };
      visit: { start: number; end: number } } };
    d.id = id;
    Object.assign(d.nodes.invite, { start: 0, end: 25 });
    Object.assign(d.nodes.invite.offer, { earliest: 115, latest: 143 });
    Object.assign(d.nodes.visit, { start: 95, end: 161 });
    return d;
  };
  sendStoryInput(engine, add("first", invite("first-invite")));
  assert.equal(storyView(engine).active.first?.slot?.stage, "soft");
  assert.equal(lifeView(engine, life).people[0]?.active.some((r) => r.origin === "first"), false);
  sendStoryInput(engine, add("second", invite("second-invite")));
  const state = storyView(engine);
  assert.equal(state.archive.second?.decision.result, "decline");
  assert.ok(state.archive.second?.decision.reasons.some((r) => r.startsWith("appointment:")));
  advanceTogether(engine,forkSave(engine,restore),minutes(116));
  assert.equal(storyView(engine).active.first?.slot?.stage, "actual");
  const coins = lifeView(engine, life).people[0]!.resources.coins;
  assert.ok(lifeView(engine, life).people[0]?.active.some((r) => r.origin === "first" && r.reserved.coins === 3));
  sendStoryInput(engine, { op: "cancel", request: "cancel-first", id: "first" });
  advanceTogether(engine,forkSave(engine,restore),minutes(45));
  assert.equal(storyView(engine).archive.first?.slot, null);
  assert.equal(lifeView(engine, life).people[0]?.active.some((r) => r.origin === "first"), false);
  assert.equal(lifeView(engine, life).people[0]!.resources.coins, coins);
  assert.equal(engine.snapshot().world.events.some((e) => e.id === STORY_TIMER), false);
});

test("恢复必须能定位每个活跃任务、唯一日界和实际生活唤醒",()=>{
  const {engine,restore}=world();
  engine.advanceVirtual(minutes(145));
  const saved=engine.snapshot();
  const loan=(s:EngineSnapshot)=>ledger(s).active["campus-loan"]!;
  const remove=(s:EngineSnapshot,id:string)=>{Object.assign(s.world,{events:s.world.events.filter(e=>e.id!==id)});};
  rejectEdits(saved,restore,{
    "删除任务":s=>remove(s,STORY_TIMER),
    "删除生活唤醒":s=>remove(s,"life.wake"),
    "定义版本":s=>{loan(s).version=666;},
    "破坏决策":s=>{Object.assign(loan(s).decision,{reasons:null});},
    "跳过一天":s=>{
      const next=ledger(s).day!;
      next.at+=DAY_MS;
      Object.assign(timers(s,STORY_DAY)[0]!,{atMs:next.at});
    },
  });
  const foreign=startLifeWorld(createLifeRegistry(lifeLab),{startMs:monday,seed});
  foreign.advanceVirtual(minutes(145));
  assert.throws(()=>restore(foreign.snapshot()));
  const broken=foreign.snapshot();
  remove(broken,"life.wake");
  assert.throws(()=>restore(broken));
  assert.deepEqual(restore(saved).snapshot(),saved);
});

test("买不起的事件不产生成功标记，重复日界不能进档或吞掉明天的结算",()=>{
  const {engine,restore}=world({});
  sendStoryInput(engine, add("too-expensive", { id: "unaffordable", version: 1, deadline: 5, size: "small", entry: "cost",
    nodes: { cost: { kind: "objective", start: 0, end: 5, branches: [{ on: "done", next: "completed", tag: "purchase-confirmed",
      effects: [{ type: "resource", actor: "lead", key: "coins", delta: -100 }] }] } },
  }));
  assert.equal(storyView(engine).active["too-expensive"]?.decision.reasons[0], "effect-resource-unavailable");
  advanceTogether(engine,forkSave(engine,restore),minutes(5)-1,1);
  assert.equal(storyView(engine).archive["too-expensive"]?.status, "expired");
  assert.equal(storyView(engine).facts.some((f) => f.tag === "purchase-confirmed"), false);
  assert.equal(engine.snapshot().world.events.some((e) => e.id === STORY_TIMER), false);
  const next = storyView(engine).day!.at;
  const duplicate=forkSave(engine,restore);
  duplicate.scheduleAt(next,STORY_DAY,null);
  assert.throws(()=>restore(duplicate.snapshot()),/孤立/);
  assert.throws(()=>duplicate.advanceVirtual(next-duplicate.nowMs),/日结/);
  engine.advanceVirtual(next-engine.nowMs);
  assert.equal(storyView(engine).reports.length,1);
  assert.equal(timers(engine.snapshot(),STORY_DAY).length,1);
  assert.equal(storyView(forkSave(engine,restore)).day!.at,next+DAY_MS);
});
