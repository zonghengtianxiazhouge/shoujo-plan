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
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { knownBy, sift, trace } from "../src/story/ledger.ts";
import { createStoryRegistry, restoreStoryWorld, sendStoryInput, startStoryWorld, STORY, STORY_DAY, STORY_TIMER, storyView } from "../src/story/runtime.ts";
import type { StoryOptions } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";

const monday = Date.UTC(2026, 11, 7, 7);
const seed = 20261201;
function world(options: StoryOptions = campusStories(), startMs = monday) {
  const life = campusLife();
  const registry = createStoryRegistry(life, options);
  return { life, registry, engine: startStoryWorld(registry, { startMs, seed }) };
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

test("故事节点、检定与读回计数只认合法的自有标识", () => {
  const {engine,registry,life}=world({});
  const draft=(node:string,check:string):Json=>({
    id:"decision",entry:node,version:1,deadline:10,size:"small",
    nodes:{[node]:{kind:"encounter",start:1,end:5,
      check:{id:check,actor:"lead",attribute:"knowledge",base:1,weight:0,maximum:1},
      branches:[{on:"pass",next:"completed",tag:"won"},{on:"fail",next:"failed",tag:"lost"}]}}
  });
  const before=engine.snapshot();
  for (const invalid of [draft("constructor","draw"),draft("chance","constructor")])
    assert.throws(()=>sendStoryInput(engine,add("decision",invalid)),/无效的注册 ID/);
  assert.deepEqual(engine.snapshot(),before);
  sendStoryInput(engine,add("decision",draft("chance","draw")));
  for (const table of ["visits","locks"] as const) {
    const broken=engine.snapshot();
    const c=(broken.world.attributes[STORY] as StoryState).active.decision!;
    Object.assign(c[table],{constructor:1});
    assert.throws(()=>restoreStoryWorld(registry,life,broken),/无效的注册 ID/);
  }
  engine.advanceVirtual(MINUTE);
  const loaded=restoreStoryWorld(registry,life,engine.snapshot()),c=storyView(loaded).archive.decision!;
  assert.deepEqual(c.visits,{chance:1});
  assert.equal(c.locks.draw?.attempts,1);
});

test("冻结只延后时窗：多次冻结与读回不丢亲历，也不把目击当亲历", () => {
  for (const channel of ["experienced","witnessed"]) {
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
    for (const span of [2,3]) {
      sendStoryInput(engine,{op:"pause",id:"path",request:"stop-"+span,freeze:true});
      engine.advanceVirtual(minutes(span));
      engine=restoreStoryWorld(registry,life,readManualSave(writeManualSave(engine.snapshot())));
      sendStoryInput(engine,{op:"resume",id:"path",request:"resume-"+span});
      engine.advanceVirtual(MINUTE);
    }
    const changed=engine.snapshot(),c=(changed.world.attributes[STORY] as StoryState).active.path!;
    assert.equal(c.origin,monday);
    assert.equal(c.windowOrigin,monday+minutes(5));
    assert.equal(c.deadline,monday+minutes(11));
    c.windowOrigin++; c.deadline++;
    assert.throws(()=>restoreStoryWorld(registry,life,changed),/冻结/);
    engine.advanceVirtual(minutes(2)-1);
    assert.equal(trust(),before);
    engine.advanceVirtual(1);
    assert.equal(storyView(engine).archive.path?.status,"completed");
    assert.equal(trust(),before+(channel==="experienced"?2:0));
    assert.deepEqual(restoreStoryWorld(registry,life,engine.snapshot()).snapshot(),engine.snapshot());
  }
});

test("a registered free-time condition round-trips through the v1 manual save", () => {
  const { engine, registry, life } = world({});
  sendStoryInput(engine, freeWindow("check-class", 120));
  const snapshot = engine.snapshot();
  const loaded = restoreStoryWorld(registry, life, readManualSave(writeManualSave(snapshot)));
  assert.deepEqual(loaded.snapshot(), snapshot);
  engine.advanceVirtual(minutes(480));
  loaded.advanceVirtual(minutes(480));
  assert.deepEqual(loaded.snapshot(), engine.snapshot());
});

test("restore accepts reordered JSON object fields and still rejects changed private evidence", () => {
  const { engine, registry, life } = world();
  const initial = engine.snapshot();
  const watch = initial.world.attributes["story.watch"] as Record<string, string[]>;
  assert.ok(Object.keys(watch).length > 1);
  initial.world.attributes["story.watch"] = Object.fromEntries(Object.entries(watch).reverse());
  const loaded = restoreStoryWorld(registry, life, initial);
  loaded.advanceVirtual(DAY_MS);
  const saved = loaded.snapshot();
  const [report] = (saved.world.attributes[STORY] as StoryState).reports;
  const picks = report!.characters.lead!;
  assert.ok(picks.length);
  picks[0] = Object.fromEntries(Object.entries(picks[0]!).reverse()) as typeof picks[number];
  assert.deepEqual(restoreStoryWorld(registry, life, saved).snapshot(), saved);
  picks[0].evidence = ["k-999"];
  assert.throws(() => restoreStoryWorld(registry, life, saved), /人物日结/);
});

test("free-time checks include the previous day's overnight schedule until its exclusive end", () => {
  const life = campusLife();
  Object.assign(life.actors.lead!.weekly[0]!, { start: 23 * 60 + 50, window: 45 });
  const startMs = Date.UTC(2026, 11, 7, 20);
  const engine = startStoryWorld(createStoryRegistry(life), { startMs, seed });
  sendStoryInput(engine, freeWindow("during-class", 245));
  sendStoryInput(engine, freeWindow("after-class", 275));
  const state = storyView(engine);
  assert.ok(state.active["during-class"]);
  assert.equal(state.archive["after-class"]?.status, "completed");
});

test("campus loan closes across days, applying real inventory, causality, knowledge and one large-event trait conclusion", () => {
  const { engine, life } = world();
  engine.advanceVirtual(minutes(126));
  const live = storyView(engine);
  assert.equal(live.active["campus-loan"]?.node, "return");
  assert.equal(live.relationships.lead?.friend, 3);
  assert.deepEqual(lifeView(engine, life).people.map((p) => p.resources.notebook), [0, 1]);
  assert.equal(live.facts.some((f) => f.tag === "probability-check"), false);
  engine.advanceVirtual(6 * DAY_MS);
  const state = storyView(engine);
  const chain = state.archive["campus-loan"]!;
  assert.equal(chain.status, "completed");
  assert.equal(chain.locks["teacher-check"]?.attempts, 1);
  assert.equal(state.facts.filter((f) => f.tag === "traits-settled").length, 1);
  assert.equal(lifeView(engine, life).people[0]?.traits.trust, 23);
  assert.deepEqual(lifeView(engine, life).people.map((p) => p.resources.notebook), [1, 0]);
  const inspection = state.facts.find((f) => f.tag === "class-canceled")!;
  assert.ok(trace(state, inspection.id, "causes").some((f) => f.tag === "building-inspection"));
  assert.ok(knownBy(state, "lead", engine.nowMs).some((o) => o.tag === "class-canceled"));
  assert.equal(knownBy(state, "lead", engine.nowMs).some((o) => o.tag === "building-inspection"), false);
  assert.equal(knownBy(state, "friend", engine.nowMs).some((o) => o.tag === "class-canceled"), false);
  const proof = knownBy(state, "lead", engine.nowMs).find((o) => o.tag === "class-canceled")!;
  const then = engine.nowMs;
  engine.advanceVirtual(DAY_MS);
  sendStoryInput(engine, { op: "tell", request: "tell-once", actor: "lead", to: "friend", observation: proof.id });
  sendStoryInput(engine, { op: "tell", request: "tell-again", actor: "lead", to: "friend", observation: proof.id });
  const told = storyView(engine);
  assert.equal(knownBy(told, "friend", then).some((o) => o.tag === "class-canceled"), false);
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

test("dynamic version, bad references, invalid effects and capacity reject atomically; paused and expired chains release timers", () => {
  const { engine, registry, life } = world({ limits: { active: 1 } });
  const draft = mockStoryProposal();
  assert.throws(() => sendStoryInput(engine, add("invalid", { ...draft as object, script: "run()" } as Json)), /未知字段/);
  const before = engine.snapshot();
  assert.throws(() => sendStoryInput(engine, add("not-authorized", {
    id: "not-authorized", version: 1, deadline: 20, size: "small", entry: "start",
    nodes: { start: { kind: "objective", start: 0, end: 20, branches: [{ on: "done", next: "completed", tag: "tag",
      effects: [{ type: "environment", place: "school", closed: true }] }] } },
  })), /不可直接修改/);
  assert.throws(() => sendStoryInput(engine, add("bad-reference", {
    id: "bad-reference", version: 1, deadline: 20, size: "small", entry: "start",
    nodes: { start: { kind: "objective", start: 0, end: 20, branches: [{ on: "done", next: "missing", tag: "tag" }] } },
  })), /未知引用/);
  assert.deepEqual(engine.snapshot(), before);
  sendStoryInput(engine, add("reading", draft));
  assert.throws(() => sendStoryInput(engine, add("second", draft)), /容量/);
  engine.advanceVirtual(minutes(25));
  const committed = storyView(engine).facts[0]!;
  const revised = mockStoryProposal(true);
  sendStoryInput(engine, { op: "revise", request: "revise-reading", id: "reading", definition: revised });
  assert.deepEqual(storyView(engine).facts[0], committed);
  assert.equal(storyView(engine).active.reading?.version, 2);
  const bad = revised as { version: number; nodes: { offer: { start: number } } };
  bad.version = 3;
  bad.nodes.offer.start = 11;
  const snapshot = engine.snapshot();
  assert.throws(() => sendStoryInput(engine, { op: "revise", request: "rewrite-history", id: "reading", definition: bad }), /不可改写/);
  assert.deepEqual(engine.snapshot(), snapshot);

  sendStoryInput(engine, { op: "pause", request: "pause-reading", id: "reading", freeze: true });
  assert.equal(engine.snapshot().world.events.some((e) => e.id === STORY_TIMER), false);
  engine.advanceVirtual(DAY_MS * 2);
  sendStoryInput(engine, { op: "resume", request: "resume-reading", id: "reading" });
  engine.advanceVirtual(DAY_MS * 2);
  assert.equal(storyView(engine).archive.reading?.status, "completed");
  assert.equal(engine.snapshot().world.events.some((e) => e.id === STORY_TIMER), false);
  assert.throws(() => sendStoryInput(engine, { ...add("reading", draft), request: "resurrect-reading" }), /不可复活/);

  const short: Json = { id: "short", version: 1, deadline: 10, size: "small", entry: "start", nodes: {
    start: { kind: "objective", start: 5, end: 10, conditions: [{ type: "fact", tag: "never-present" }],
      branches: [{ on: "done", next: "completed", tag: "unexpected" }] },
  }};
  sendStoryInput(engine, add("expires", short));
  sendStoryInput(engine, { op: "pause", request: "pause-expiry", id: "expires" });
  engine.advanceVirtual(minutes(11));
  assert.equal(storyView(engine).archive.expires?.status, "expired");
  assert.equal(engine.snapshot().world.events.some((e) => e.id === STORY_TIMER), false);
  const loaded = restoreStoryWorld(registry, life, readManualSave(writeManualSave(engine.snapshot())));
  assert.deepEqual(loaded.snapshot(), engine.snapshot());
});

test("ordinary capacity can shrink without deletion; replacing related future plans is atomic and causal", () => {
  const { engine } = world({});
  const draft: Json = { id: "wait-for-proof", version: 1, deadline: 25, size: "small", entry: "waiting", nodes: {
    waiting: { kind: "objective", start: 10, end: 25, conditions: [{ type: "fact", tag: "missing-trigger" }],
      branches: [{ on: "done", next: "completed", tag: "never-progress" }] },
  }};
  for (let i = 0; i < 15; i++) sendStoryInput(engine, add(`pending-${i}`, draft));
  assert.throws(() => sendStoryInput(engine, add("extra", draft)), /容量/);
  sendStoryInput(engine, { op: "limits", request: "reduce-limit", limits: { active: 14 } });
  assert.equal(Object.keys(storyView(engine).active).length, 15);
  const snapshot = engine.snapshot();
  assert.throws(() => sendStoryInput(engine, { op: "replace", request: "bad-replacement", id: "replacement",
    replaces: ["pending-0","pending-1"], definition: { script: "no" } }), /未知字段/);
  assert.deepEqual(engine.snapshot(), snapshot);
  sendStoryInput(engine, { op: "replace", request: "merge-plans", id: "replacement", replaces: ["pending-0","pending-1"], definition: draft });
  assert.equal(Object.keys(storyView(engine).active).length, 14);
  assert.deepEqual(storyView(engine).active.replacement?.causes, ["f-0","f-1"]);
  engine.advanceVirtual(minutes(25));
  const state = storyView(engine);
  assert.equal(state.archive.replacement?.status, "expired");
  assert.ok(trace(state, state.archive.replacement!.latest!, "causes").every((f) => f.kind === "canceled"));
  assert.equal(engine.snapshot().world.events.some((e) => e.id === STORY_TIMER), false);
});

for (const [place, travelMinutes] of [["room", 0], ["shop", 14]] as const) {
  test(`an appointment in ${place} lets reading finish before a same-instant departure or start`, () => {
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
    const before = engine.snapshot();
    const [first] = before.world.events;
    assert.equal(first?.id, STORY_TIMER);
    const pages = (engine.attribute("life.person.lead") as Person).resources.pages ?? 0;
    const resumed = restoreStoryWorld(registry, life, readManualSave(writeManualSave(before)));
    engine.advanceVirtual(1);
    const person = engine.attribute("life.person.lead") as Person;
    assert.equal(person.resources.pages, pages + 1);
    assert.equal(person.suspended.some((r) => r.serial === reading.serial), false);
    const actions = engine.snapshot().journal.filter((e) => e.id === "life.action" && e.atMs === engine.nowMs)
      .map((e) => e.payload as Fact).filter((f) => f.actor === "lead");
    assert.deepEqual(actions.filter((f) => f.serial === reading.serial).map((f) => f.phase), ["complete"]);
    assert.ok(actions.some((f) => f.origin === "reading-boundary" && f.phase === "start"));
    engine.advanceVirtual(minutes(travelMinutes));
    const slot=storyView(engine).active["reading-boundary"]!.slot!;
    assert.equal(slot.stage,"actual");assert.equal(slot.start,engine.nowMs);
    assert.equal(slot.end,slot.start+minutes(28));
    assert.deepEqual(restoreStoryWorld(registry,life,engine.snapshot()).snapshot(),engine.snapshot());
    engine.advanceVirtual(minutes(29));
    resumed.advanceVirtual(minutes(travelMinutes + 29) + 1);
    assert.equal(storyView(engine).archive["reading-boundary"]?.status, "completed");
    assert.deepEqual(resumed.snapshot(), engine.snapshot());
  });
}

test("a schedule change after acceptance can make a shared trip fail without spending either actor's money", () => {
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
  sendLifeInput(engine, { type: "schedule", actor: "lead", id: "lesson", day: Math.floor(startMs / DAY_MS),
    override: { place: "classroom", start: 596, window: 45 } });
  engine.advanceVirtual(minutes(150));
  const state = storyView(engine);
  assert.equal(state.archive["book-after-change"]?.status, "failed");
  assert.ok(state.facts.some((f) => f.tag === "bookstore-absent"));
  assert.equal(state.facts.some((f) => f.tag === "bookstore-visited"), false);
  assert.ok(lifeView(engine, life).people.every((p) => p.resources.zine === undefined));
});

test("encounter RNG remains locked across wakes, save, and a future revision; only a material change unlocks", () => {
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
  const loaded = restoreStoryWorld(registry, life, original);
  const revision = structuredClone(draft);
  revision.version = 2;
  revision.nodes.finish.start++;
  sendStoryInput(loaded, { op: "revise", request: "future-only", id: "test-lock", definition: revision });
  assert.deepEqual(loaded.snapshot().world.random, original.world.random);

  const bump = (id: string) => add(id, { id, version: 1, size: "small", deadline: 10, entry: "bump",
    nodes: { bump: { kind: "objective", start: 0, end: 9, branches: [{ on: "done", next: "completed", tag: id,
      effects: [{ type: "resource", actor: "lead", key: "coins", delta: 1 }] }] } } });
  sendStoryInput(loaded, bump("one-coin"));
  assert.deepEqual(loaded.snapshot().world.random, original.world.random);
  sendStoryInput(loaded, bump("two-coins"));
  const closed = storyView(loaded);
  assert.equal(closed.archive["test-lock"]?.locks["one-check"]?.attempts, 2);
  assert.equal(closed.facts.filter((f) => f.tag === "probability-check").length, 2);
});

test("two invites compete for shared calendar/channels and actual cancellation releases P2's action holds", () => {
  const { engine, life } = world({ limits: { newPerDay: 5 } }, Date.UTC(2026, 11, 12, 8));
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
  engine.advanceVirtual(minutes(116));
  assert.equal(storyView(engine).active.first?.slot?.stage, "actual");
  const coins = lifeView(engine, life).people[0]!.resources.coins;
  assert.ok(lifeView(engine, life).people[0]?.active.some((r) => r.origin === "first" && r.reserved.coins === 3));
  sendStoryInput(engine, { op: "cancel", request: "cancel-first", id: "first" });
  engine.advanceVirtual(minutes(45));
  assert.equal(storyView(engine).archive.first?.slot, null);
  assert.equal(lifeView(engine, life).people[0]?.active.some((r) => r.origin === "first"), false);
  assert.equal(lifeView(engine, life).people[0]!.resources.coins, coins);
  assert.equal(engine.snapshot().world.events.some((e) => e.id === STORY_TIMER), false);
});

test("restore rejects broken references, including cross-world P2 saves", () => {
  const { engine, registry, life } = world();
  engine.advanceVirtual(minutes(145));
  const snapshot = engine.snapshot();
  const missing = { ...snapshot, world: { ...snapshot.world, events: snapshot.world.events.filter((e) => e.id !== STORY_TIMER) } };
  assert.throws(() => restoreStoryWorld(registry, life, missing), /队列引用/);
  const bad = structuredClone(snapshot);
  (bad.world.attributes[STORY] as StoryState).active["campus-loan"]!.version = 666;
  assert.throws(() => restoreStoryWorld(registry, life, bad), /定义\/节点/);
  const brokenDecision = structuredClone(snapshot);
  Object.assign((brokenDecision.world.attributes[STORY] as StoryState).active["campus-loan"]!.decision, { reasons: null });
  assert.throws(() => restoreStoryWorld(registry, life, brokenDecision), /决策/);
  const old = startLifeWorld(createLifeRegistry(lifeLab), { startMs: monday, seed });
  old.advanceVirtual(minutes(145));
  assert.throws(()=>restoreStoryWorld(registry,life,old.snapshot()));
});

test("reject missing life wakes and foreign P2 rulesets, and the day queue cannot skip a midnight", () => {
  const { engine, registry, life } = world();
  const storySave = engine.snapshot();
  const lifeSave = startLifeWorld(createLifeRegistry(lifeLab), { startMs: monday, seed }).snapshot();
  for (const s of [storySave, lifeSave]) s.world.events.splice(s.world.events.findIndex((e) => e.id === "life.wake"), 1);
  assert.throws(() => restoreStoryWorld(registry, life, storySave), /唤醒/);
  assert.throws(() => restoreStoryWorld(registry,life,lifeSave));
  const delayed = engine.snapshot();
  const timer = (delayed.world.attributes[STORY] as StoryState).day!;
  timer.at += DAY_MS;
  Object.assign(delayed.world.events.find((e) => e.sequence === timer.sequence)!, { atMs: timer.at });
  assert.throws(() => restoreStoryWorld(registry, life, delayed), /日结/);
});

test("an unaffordable effect never emits confirmation or leaves an expired task; duplicate daily events do not generate twice", () => {
  const { engine } = world({});
  sendStoryInput(engine, add("too-expensive", { id: "unaffordable", version: 1, deadline: 5, size: "small", entry: "cost",
    nodes: { cost: { kind: "objective", start: 0, end: 5, branches: [{ on: "done", next: "completed", tag: "purchase-confirmed",
      effects: [{ type: "resource", actor: "lead", key: "coins", delta: -100 }] }] } },
  }));
  assert.equal(storyView(engine).active["too-expensive"]?.decision.reasons[0], "effect-resource-unavailable");
  engine.advanceVirtual(minutes(5));
  assert.equal(storyView(engine).archive["too-expensive"]?.status, "expired");
  assert.equal(storyView(engine).facts.some((f) => f.tag === "purchase-confirmed"), false);
  assert.equal(engine.snapshot().world.events.some((e) => e.id === STORY_TIMER), false);
  const next = storyView(engine).day!.at;
  engine.scheduleAt(next, STORY_DAY, null);
  engine.advanceVirtual(next - engine.nowMs);
  assert.equal(storyView(engine).reports.length, 1);
  assert.equal(engine.snapshot().world.events.filter((e) => e.id === STORY_DAY).length, 1);
});
