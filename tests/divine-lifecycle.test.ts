import assert from "node:assert/strict";
import test from "node:test";
import { divineLab, labStart, workshopPlan } from "../src/content/divine-lab.ts";
import { createDivineRegistry, directPower, divineLife, divineView, outcome, restoreDivine } from "../src/divine/runtime.ts";
import { GRANT } from "../src/divine/protocol.ts";
import { startStoryWorld, storyView, sendStoryInput } from "../src/story/runtime.ts";
import { createLifeRegistry, startLifeWorld } from "../src/life/runtime.ts";
import { lifeLab } from "../src/content/life-lab.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Person } from "../src/life/types.ts";
import { ordinaryPlace } from "../src/life/places.ts";
import type { Json } from "../src/core/json.ts";
import { mockStoryProposal } from "../src/model/story-mock.ts";
import { WishService } from "../src/divine/wishes.ts";
import { bindWishTask } from "../src/adapters/wish-task.ts";
import { bindInteractionKnowledge } from "../src/adapters/divine-interaction.ts";

import { visibleLife } from "../src/divine/runtime.ts";
import { freezeQueries } from "../src/divine/query.ts";

const op = (...operations: Json[]) => ({ operations });
function setup() {
  const c = divineLab(), reg = createDivineRegistry(c), e = startStoryWorld(reg, labStart);
  e.runBehavior(GRANT, "final");
  return { c, reg, e };
}
test("a registered objective domain has typed values, local witnesses, atomic permissions, a shared wish port and a durable value", async () => {
  const c = divineLab();
  c.life.actors.friend!.place = "shop";
  c.policy.domains = { "domain.bell": { initial: "quiet", values: ["quiet", "chime"], place: "room" } };
  c.policy.stages.final!.push("domain.bell", "domain.unknown");
  const reg = createDivineRegistry(c), e = startStoryWorld(reg, labStart);
  const change = { op: "domain.bell", value: "chime" };
  assert.throws(() => directPower(e, "early", op(change)), /解锁/);
  e.runBehavior(GRANT, "final");
  const before = e.snapshot();
  assert.throws(() => directPower(e, "injected", op(change, { op: "domain.unknown", value: "chime" })));
  assert.throws(() => directPower(e, "undeclared", op({ op: "domain.bell", value: "forced" })));
  assert.deepEqual(e.snapshot(), before);
  const port = { async respond({ prompt }: { prompt: string }) {
    return { text: JSON.stringify(JSON.parse(prompt).phase === "verify" ? { kind: "match" } : { kind: "plan", plan: op(change) }) };
  } };
  assert.equal((await new WishService(e, c, { port }).submit("bell", "让这里响起铃声")).status, "applied");
  const read = freezeQueries(e, c, "preview", "f".repeat(64));
  assert.deepEqual(read({ topic: "domains", path: ["domain.bell", "value"] }), { value: "chime" });
  assert.deepEqual(storyView(e).observations.filter(o => o.tag === "divine-domain-bell").map(o => o.observer), ["lead"]);
  assert.deepEqual(restoreDivine(reg, c, e.snapshot()).snapshot(), e.snapshot());
  const damaged = e.snapshot();
  (damaged.world.attributes["divine.world"] as ReturnType<typeof divineView>).domains!["domain.bell"] = "quiet";
  assert.throws(() => restoreDivine(reg, c, damaged), /客观领域/);
});
test("registered weather guards wake from real changes and a future revision keeps settled nodes immutable", () => {
  const { c, reg, e } = setup();
  const create = { op: "chain.create", id: "weather-chain", version: 1, deadline: 100, steps: [
    { kind: "occasion", start: 0, end: 45, conditions: [{ type: "weather", place: "room", value: "rain" }] },
    { kind: "occasion", start: 60, end: 90, effects: [{ type: "weather", place: "shop", value: "cloudy" }] },
  ] };
  directPower(e, "create", op(create as Json)); e.advanceVirtual(0);
  assert.equal(storyView(e).active["divine.weather-chain"]?.started, false);
  directPower(e, "rain", op({ op: "weather", place: "home", weather: "rain" })); e.advanceVirtual(0);
  assert.equal(storyView(e).active["divine.weather-chain"]?.node, "n1");
  const revision = { ...create, op: "chain.revise", version: 2, steps: [create.steps[0]!, { ...create.steps[1], start: 55 }] };
  directPower(e, "revise", op(revision as Json));
  const here = e.snapshot();
  assert.throws(() => directPower(e, "rewrite", op({ ...revision, version: 3, steps: [{ ...create.steps[0], end: 30 }, revision.steps[1]] } as Json)));
  assert.deepEqual(e.snapshot(), here);
  const restored = restoreDivine(reg, c, here); restored.advanceVirtual(55 * MINUTE);
  assert.equal(outcome(restored, "revise"), "fulfilled");
  assert.equal((restored.attribute("life.environment") as {weather: Record<string,string>}).weather.shop, "cloudy");
});
test("existing lawful P3 future windows can be edited without reauthoring effects or rewriting history", () => {
  const c = divineLab();
  const draft = { id: "opening", version: 1, size: "small", entry: "open", deadline: 50, nodes: {
    open: { kind: "objective", start: 20, end: 30, branches: [{ on: "done", tag: "door-open", next: "completed",
      effects: [{ type: "environment", place: "shop", closed: false }] }] } } };
  const reg = createDivineRegistry(c, { initial: [{ id: "shop-opening", definition: draft }] });
  const e = startStoryWorld(reg, labStart); e.runBehavior(GRANT, "opportunities");
  const edit = { op: "chain.revise", target: "shop-opening", node: "open", version: 2, start: 10, end: 25 };
  assert.throws(() => directPower(e, "timing", op(edit)), /解锁/);
  e.runBehavior(GRANT, "environment"); directPower(e, "timing", op(edit)); e.advanceVirtual(11 * MINUTE);
  assert.equal(outcome(e, "timing"), "fulfilled");
  assert.equal(storyView(e).facts.find((f) => f.tag === "door-open")?.at, labStart.startMs + 10 * MINUTE);
  assert.deepEqual(restoreDivine(reg, c, e.snapshot()).snapshot(), e.snapshot());
  assert.throws(() => directPower(e, "too-late", op({ ...edit, version: 3 })));
});
test("a resource gate remains necessary through nested activity output, future effects, schedule, and raw story registration", () => {
  const c = divineLab(); c.policy.stages.partial = ["chain.create", "activity", "schedule", "place", "person"];
  const e = startStoryWorld(createDivineRegistry(c), labStart); e.runBehavior(GRANT, "partial");
  const before = e.snapshot();
  const tests: Json[] = [
    { op: "chain.create", id: "hidden", version: 1, deadline: 10, steps: [{ kind: "occasion", start: 1, end: 5,
      effects: [{ type: "resource", actor: "lead", key: "coins", delta: 5 }] }] },
    { op: "activity", id: "pay", label: "活动", place: "room", minutes: 2, reward: { item: "coins", amount: 10 } },
    { op: "person", id: "constructor", label: "重名", place: "room" },
    { op: "chain.create", id: "force", version: 1, deadline: 20, steps: [{ kind: "invitation", actor: "lead", actors: ["lead"],
      action: "book-browse", places: ["shop"], start: 0, end: 2, earliest: 3, latest: 15, score: { threshold: -999 } }] },
  ];
  for (const bad of tests) assert.throws(() => directPower(e, "bad", op(bad)));
  assert.throws(() => sendStoryInput(e, { op: "register", request: "raw", id: "raw", definition: mockStoryProposal() }));
  const fake = { id: "raw", version: 1, size: "small", entry: "a", deadline: 10, nodes: {
    a: { kind: "objective", start: 0, end: 5, branches: [{ on: "done", next: "completed", tag: "claim",
      observations: [{ actor: "lead", channel: "notified", tag: "invented-memory" }] }] } } };
  assert.throws(() => sendStoryInput(e, { op: "register", request: "raw-two", id: "raw", definition: fake }));
  assert.deepEqual(e.snapshot(), before);
});
test("multiple wishes compete with a real P3 appointment and accepted proposals do not reserve a second channel", async () => {
  const { c, e } = setup();
  const ops = (workshopPlan() as { operations: Json[] }).operations;
  directPower(e, "content", op(...ops.slice(0, -1)));
  const invite = (key: string) => ({ op: "chain.create", id: key, version: 1, deadline: 1500, steps: [{
    kind: "invitation", actor: "lead", actors: ["lead"], action: "craft", places: ["annex"],
    start: 5, end: 20, earliest: 1440, latest: 1445 }] });
  let calls = 0;
  const selected: string[] = [];
  const port = bindWishTask("offline-test", async ({ task, profile, prompt }) => {
    assert.equal(task, "divine.wish"); selected.push(profile); calls++;
    const { phase, wish } = JSON.parse(prompt);
    return { text: JSON.stringify(phase === "verify" ? { kind: "match" } : { kind: "plan", plan: op(invite(wish)) }) };
  });
  const service = new WishService(e, c, { port });
  assert.equal((await service.submit("one", "first")).status, "registered");
  assert.equal((await service.submit("two", "second")).status, "registered");
  e.advanceVirtual(6 * MINUTE);
  assert.ok(storyView(e).active["divine.first"]?.slot);
  assert.equal(outcome(e, "two"), "failed");
  assert.match(JSON.stringify(storyView(e).archive["divine.second"]?.decision), /willingness|no-feasible-slot/);
  assert.deepEqual(selected, Array(4).fill("offline-test"));
  assert.equal(calls, 4);
});
test("every participant can decline, including a girl listed only as a companion", () => {
  const c = divineLab();
  c.opportunities.willingness.lead!.threshold = 500;
  c.opportunities.willingness.friend!.threshold = 0;
  const e = startStoryWorld(createDivineRegistry(c), labStart); e.runBehavior(GRANT, "final");
  const steps = (workshopPlan("friend") as { operations: Record<string, Json>[] }).operations;
  const invite = steps.at(-1)!.steps as Record<string, Json>[];
  invite[1]!.actors = ["friend", "lead"];
  directPower(e, "together", op(...steps)); e.advanceVirtual(11 * MINUTE);
  assert.equal(outcome(e, "together"), "failed");
  assert.match(JSON.stringify(storyView(e).archive["divine.workshop"]?.decision), /willingness:lead/);
});
test("private planner labels do not enter the character-facing location or activity catalog", () => {
  const { c, e } = setup();
  directPower(e, "names", op({ op: "place", id: "annex", via: "room", minutes: 1, label: "幕后暗号" },
    { op: "activity", id: "make", place: "annex", minutes: 3, label: "秘密计划" }));
  assert.equal(divineLife(e, c.life).places.annex?.label, "幕后暗号");
  assert.equal(visibleLife(e, c).places.annex?.label, "新地点");
  assert.equal(visibleLife(e, c).actions.make?.label, "新活动");
});
test("a future exact gift waits for capacity and cannot report a partial transfer as fulfilled", () => {
  const { e } = setup();
  directPower(e, "fill", op({ op: "resource", actor: "lead", key: "coins", delta: 124 }));
  directPower(e, "later", op({ op: "chain.create", id: "later", version: 1, deadline: 12,
    steps: [{ kind: "occasion", start: 1, end: 10, effects: [{ type: "resource", actor: "lead", key: "coins", delta: 3 }] }] }));
  e.advanceVirtual(2 * MINUTE); assert.equal(outcome(e, "later"), "pending");
  assert.equal((e.attribute("life.person.lead") as Person).resources.coins, 149);
  e.advanceVirtual(10 * MINUTE); assert.equal(outcome(e, "later"), "failed");
  assert.equal((e.attribute("life.person.lead") as Person).resources.coins, 149);
});
test("one encounter consumes the shared RNG once and its saved world replays the same terminal result", () => {
  const { e, c, reg } = setup();
  directPower(e, "chance", op({ op: "chain.create", id: "recognition", version: 1, deadline: 60,
    steps: [{ kind: "encounter", actor: "lead", rule: "recognition", start: 1, end: 5 }] }));
  const before = e.snapshot(), clone = restoreDivine(reg, c, before);
  for (const w of [e, clone]) w.advanceVirtual(6 * MINUTE);
  assert.deepEqual(clone.snapshot(), e.snapshot());
  assert.notDeepEqual(e.snapshot().world.random, before.world.random);
  assert.equal(storyView(e).facts.filter((f) => f.tag === "probability-check").length, 1);
  assert.equal(storyView(e).archive["divine.recognition"]?.locks["n0-check"]?.attempts, 1);
});
test("dynamic ordinary NPC, schedule and manual P2 migration use the existing life configuration and codec", () => {
  const { e, c, reg } = setup();
  directPower(e, "new-content", op({ op: "person", id: "guest", label: "临时访客", place: "room" },
    { op: "activity", id: "listen", label: "听分享", place: "room", minutes: 2 },
    { op: "schedule", id: "session", actor: "lead", activity: "listen", place: "room", days: [0,1], start: 720, window: 10 }));
  const life = divineLife(e, c.life);
  assert.equal(ordinaryPlace(life, "guest", e.nowMs), "room");
  assert.equal(life.actors.lead?.weekly.at(-1)?.action, "listen");
  const old = startLifeWorld(createLifeRegistry(lifeLab), labStart);
  const upgraded = restoreDivine(reg, c, old.snapshot());
  assert.deepEqual(divineView(upgraded).receipts, {});
  assert.deepEqual(storyView(upgraded).facts, []);
  assert.deepEqual(storyView(upgraded).observations, []);
  assert.deepEqual(upgraded.snapshot().journal.slice(0, old.historySize), old.snapshot().journal);
  assert.equal((upgraded.attribute("life.person.lead") as Person).resources.coins, 25);
});
test("corrupt imported graph and unsupported save version are rejected without changing the current world", () => {
  const { e, c, reg } = setup(); directPower(e, "seed", workshopPlan());
  const before = e.snapshot();
  const graph = structuredClone(before);
  const story = graph.world.attributes["story.world"] as ReturnType<typeof storyView>;
  story.definitions["divine.workshop@1"]!.nodes.n0!.branches[0]!.effects.push({ type: "mood", actor: "lead", key: "joy", delta: 20 });
  assert.throws(() => restoreDivine(reg, c, graph), /授权方案/);
  const missing = structuredClone(before);
  delete (missing.world.attributes["divine.world"] as ReturnType<typeof divineView>).receipts.seed;
  assert.throws(() => restoreDivine(reg, c, missing), /回执/);
  const redirected = structuredClone(before);
  (redirected.world.attributes["divine.world"] as ReturnType<typeof divineView>).receipts.seed!.chains = [];
  assert.throws(() => restoreDivine(reg, c, redirected), /提交日志/);
  const forged = structuredClone(before);
  (forged.world.attributes["divine.world"] as ReturnType<typeof divineView>).powers.push("extension.forged");
  assert.throws(() => restoreDivine(reg, c, forged), /阶段授予/);
  const revisedPolicy = divineLab();
  revisedPolicy.policy.stages.final = ["weather"];
  const reopened = restoreDivine(createDivineRegistry(revisedPolicy), revisedPolicy, before);
  assert.deepEqual(divineView(reopened).powers, divineView(e).powers);
  const newer = structuredClone(before);
  (newer.world.attributes["divine.world"] as {version:number}).version = 42;
  assert.throws(() => restoreDivine(reg, c, newer));
  assert.deepEqual(e.snapshot(), before);
});
test("the P4 bridge preserves memory provenance while keeping ordinary user text private", () => {
  const { e } = setup();
  const memories = ["heard", "reply", "summary", "claim", "activity"].map((source, i) => ({
    actor: "lead", at: e.nowMs, source, ref: "m-" + i, original: "source-" + i, text: i < 3 ? "真实私话" : "虚构经历",
    importance: .3, strength: .5, lastRecall: null }));
  const bridge = bindInteractionKnowledge({ view: () => ({ memories: { lead: memories }, trust: { lead: 25 } }),
    recordClaims: () => {} });
  assert.deepEqual(bridge.relations(e), { lead: 25 });
  assert.equal(bridge.memories(e).length, 5);
  assert.doesNotMatch(JSON.stringify(bridge.memories(e)), /真实私话/);
  assert.equal(bridge.memories(e)[3]?.content, "虚构经历");
});
