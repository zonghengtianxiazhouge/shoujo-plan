import test from "node:test";
import assert from "node:assert/strict";
import { divineLab, labStart, studyPower, workshopPlan } from "../src/content/divine-lab.ts";
import { startStoryWorld, storyView } from "../src/story/runtime.ts";
import { knownBy } from "../src/story/ledger.ts";
import { createDivineRegistry, directPower, divineView, outcome, restoreDivine } from "../src/divine/runtime.ts";
import { GRANT, SET_EXTENSIONS } from "../src/divine/protocol.ts";
import { WishService } from "../src/divine/wishes.ts";
import type { WishModel } from "../src/divine/wishes.ts";
import type { WishFrame } from "../src/divine/wish-contract.ts";
import { exactLabIntent, mockWishPlanner, workshopWish } from "../src/model/wish-mock.ts";
import type { Json } from "../src/core/json.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import type { Person } from "../src/life/types.ts";
import { MINUTE } from "../src/life/types.ts";
import { writeManualSave } from "../src/storage/schemas.ts";

const gift = (delta = 2) => ({ operations: [{ op: "resource", actor: "lead", key: "coins", delta }] });
const plan = (value: Json) => ({ kind: "plan", plan: value });
const yes = { kind: "match" };
function model(f: (frame: WishFrame) => Json | Promise<Json>): WishModel {
  return { async respond(req) { return { text: JSON.stringify(await f(JSON.parse(req.prompt) as WishFrame)) }; } };
}
function lab() {
  const config = divineLab(), registry = createDivineRegistry(config);
  const engine = startStoryWorld(registry, labStart);
  engine.runBehavior(GRANT, "final");
  return { config, registry, engine };
}
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { resolve, promise };
}
test("multi-step omniscient planning stays out of role knowledge and the model receives no writer", async () => {
  const { engine, config } = lab();
  const calls: WishFrame[] = [];
  const query = [{ topic: "memories" }, { topic: "actors", path: ["friend", "traits"] },
    { topic: "future" }, { topic: "history", path: ["life"] }, { topic: "validate", plan: gift() }];
  const port = model((frame) => {
    calls.push(frame);
    assert.deepEqual(Object.keys(frame).sort(), (frame.phase === "verify" ?
      ["attempt","candidate","evidence","feedback","instructions","now","phase","task","wish"] :
      ["attempt","evidence","feedback","instructions","now","phase","task","wish"]).sort());
    if (frame.phase === "verify") return yes;
    const q = query[frame.evidence.length];
    return q ? { kind: "query", query: q as Json } : plan(gift());
  });
  const secret = "只有同学知道的虚构暗号";
  const service = new WishService(engine, config, { port }, () => [{ actor: "friend", source: "fiction", at: labStart.startMs, content: secret }]);
  const wish = "我私下希望给她两枚硬币";
  assert.deepEqual(await service.submit("wish", wish), { status: "applied" });
  assert.match(JSON.stringify(calls.at(-2)), new RegExp(secret));
  assert.ok(calls.some((f) => f.evidence.some((item) => (item.answer as { executable: boolean }).executable === true)));
  assert.doesNotMatch(writeManualSave(engine.snapshot()), new RegExp(wish + "|" + secret));
  const ordinary = knownBy(storyView(engine), "lead", engine.nowMs);
  assert.doesNotMatch(JSON.stringify(ordinary), new RegExp(wish + "|" + secret + "|operations"));
  assert.equal(ordinary.at(-1)?.tag, "divine-resource");
  const before = calls.length;
  sendLifeInput(engine, { type: "opportunity", actor: "lead", id: "hello" });
  assert.equal(calls.length, before);
  assert.deepEqual(Object.keys(divineView(engine).receipts), ["wish"]);
  assert.equal((await service.submit("private", "我的邮箱是 player@example.invalid")).status, "invalid");
  assert.equal(calls.length, before);
});
test("exact wishes keep amount, target and exclusions; a broad wish can use a registered cross-day opportunity", async () => {
  const { engine, registry, config } = lab();
  let attempts = 0;
  const wrong = new WishService(engine, config, { port: model((f) => {
    attempts++; return f.phase === "verify" ? yes : plan(gift(3));
  }) }, undefined, exactLabIntent);
  const original = engine.snapshot();
  assert.equal((await wrong.submit("exact", "给少女2枚硬币")).status, "invalid");
  assert.equal(attempts, 2);
  assert.deepEqual(engine.snapshot(), original);
  const mismatch = new WishService(engine, config, { port: model((f) => f.phase === "verify" ? { kind: "mismatch" } : plan(gift())) });
  assert.equal((await mismatch.submit("excluded", "让天气变晴，绝对不要给钱")).status, "invalid");
  assert.deepEqual(engine.snapshot(), original);
  const service = new WishService(engine, config, { port: mockWishPlanner });
  assert.equal((await service.submit("surprise", "想给她一个小惊喜")).status, "registered");
  assert.equal(outcome(engine, "surprise"), "pending");
  const restored = restoreDivine(registry, config, engine.snapshot());
  for (const e of [engine, restored]) e.advanceVirtual(1551 * MINUTE);
  assert.equal(outcome(engine, "surprise"), "fulfilled");
  assert.deepEqual(restored.snapshot(), engine.snapshot());
  const replay = lab().engine;
  for (const entry of engine.snapshot().journal.filter((e) => e.kind === "behavior" && e.id === "divine.commit")) {
    replay.advanceVirtual(entry.atMs - replay.nowMs);
    replay.runBehavior(entry.id, entry.payload);
  }
  replay.advanceVirtual(engine.nowMs - replay.nowMs);
  assert.deepEqual(replay.snapshot(), engine.snapshot());
});
test("illegal first plan can be repaired once, impossible, unknown and oversized replies never commit", async () => {
  const { engine, config } = lab();
  const port = model((f) => f.phase === "verify" ? yes : plan(f.attempt ? gift() : { operations: [{ op: "memory", text: "虚假记忆" }] }));
  assert.equal((await new WishService(engine, config, { port }).submit("repair", "给她一些零钱")).status, "applied");
  const before = engine.snapshot();
  for (const reply of ["{", "x".repeat(50_000), JSON.stringify({ kind: "query", query: { topic: "write" } }),
    JSON.stringify({ kind: "plan", plan: { operations: Array(25).fill(gift().operations[0]) } })]) {
    let n = 0;
    const m = { async respond() { n++; return { text: reply }; } };
    assert.equal((await new WishService(engine, config, { port: m }).submit("bad", workshopWish)).status, "invalid");
    assert.equal(n, 2);
  }
  let n = 0;
  const loop = new WishService(engine, config, { querySteps: 2, repairs: 0,
    port: model(() => { n++; return { kind: "query", query: { topic: "time" } }; }) });
  assert.equal((await loop.submit("loop", workshopWish)).status, "invalid");
  assert.equal(n, 3);
  assert.equal((await new WishService(engine, config, { port: mockWishPlanner }).submit("impossible", "让她一定接受一切")).status, "impossible");
  assert.deepEqual(engine.snapshot(), before);
});
test("plans cannot change the player setting and a pending wish honors a player's intervening opt-out", async () => {
  const { engine, config } = lab();
  config.policy.stages.test = [studyPower, SET_EXTENSIONS, "extension.unregistered"];
  engine.runBehavior(GRANT, "test");
  const privileged = { operations: [{ op: studyPower, delta: 2 }] };
  const setting = { operations: [{ op: SET_EXTENSIONS, value: true }] };
  const before = engine.snapshot();
  assert.throws(() => directPower(engine, "forged", setting), /注册授权/);
  for (const invalid of [privileged, setting]) {
    const service = new WishService(engine, config, { port: model(() => plan(invalid)) });
    assert.equal((await service.submit("bad", "打开开关")).status, "invalid");
  }
  assert.deepEqual(engine.snapshot(), before);
  engine.runBehavior(SET_EXTENSIONS, true);
  assert.throws(() => directPower(engine, "missing", { operations: [{ op: "extension.unregistered", delta: 1 }] }), /注册授权/);
  const entered = deferred<void>(), release = deferred<void>();
  const service = new WishService(engine, config, { port: model(async (frame) => {
    if (frame.phase === "verify") { entered.resolve(); await release.promise; return yes; }
    return plan(privileged);
  }) });
  const pending = service.submit("late", "增加两点知识");
  await entered.promise;
  engine.runBehavior(SET_EXTENSIONS, false);
  const closed = engine.snapshot(); release.resolve();
  assert.equal((await pending).status, "invalid");
  assert.deepEqual(engine.snapshot(), closed);
  engine.runBehavior(SET_EXTENSIONS, true);
  assert.equal((await service.submit("fresh", "增加两点知识")).status, "applied");
});
test("reverse replies replan from the new balance; duplicates settle once and never call a model after loading", async () => {
  const { engine, config, registry } = lab();
  const seen = deferred<void>(), unblock = deferred<void>(); let count = 0;
  const port = model(async (f) => {
    count++;
    if (f.wish === "第一份" && !f.attempt && f.phase === "verify") { seen.resolve(); await unblock.promise; }
    if (f.phase === "verify") return yes;
    return plan(gift(f.wish === "第一份" ? (f.attempt ? 3 : 4) : 2));
  });
  const service = new WishService(engine, config, { port });
  const first = service.submit("a", "第一份");
  assert.strictEqual(service.submit("a", "第一份"), first);
  assert.equal((await service.submit("a", "不同请求")).status, "conflict");
  await seen.promise;
  assert.equal((await service.submit("b", "第二份")).status, "applied");
  unblock.resolve();
  assert.equal((await first).status, "applied");
  assert.equal((engine.attribute("life.person.lead") as Person).resources.coins, 30);
  assert.equal(count, 6);
  const restored = restoreDivine(registry, config, engine.snapshot());
  service.replaceWorld(restored);
  const before = restored.snapshot();
  assert.equal((await service.submit("a", "第一份")).status, "applied");
  assert.equal((await service.submit("a", "不同请求")).status, "conflict");
  assert.deepEqual(restored.snapshot(), before);
  assert.equal(count, 6);
});
test("model concurrency caps queue growth and the next request can run as soon as a slot is released", async () => {
  const { engine, config } = lab();
  const entered = deferred<void>(), release = deferred<void>();
  let calls = 0;
  const service = new WishService(engine, config, { concurrency: 1, port: model(async (frame) => {
    calls++;
    if (frame.phase === "verify") return yes;
    if (frame.wish === "第一份") {
      entered.resolve();
      await release.promise;
    }
    return plan(gift());
  }) });
  assert.equal((await service.submit("previous", "已完成")).status, "applied");
  const first = service.submit("first", "第一份");
  await entered.promise;
  const waiting = engine.snapshot();
  assert.equal((await service.submit("later", "下一份")).status, "busy");
  assert.equal((await service.submit("previous", "已完成")).status, "applied");
  assert.equal(calls, 3);
  assert.deepEqual(engine.snapshot(), waiting);
  release.resolve();
  assert.equal((await first).status, "applied");
  assert.equal((await service.submit("later", "下一份")).status, "applied");
  assert.equal(calls, 6);
  assert.equal((engine.attribute("life.person.lead") as Person).resources.coins, 31);
});
test("a changed schedule during planning invalidates the proposal; virtual expiration has a bounded retry budget", async () => {
  const { engine, config } = lab();
  const original = workshopPlan();
  let calls = 0;
  const m = model((f) => {
    calls++;
    if (!f.attempt) sendLifeInput(engine, { type: "environment", place: "room", closed: true });
    return f.attempt ? { kind: "impossible" } : plan(original);
  });
  assert.equal((await new WishService(engine, config, { port: m }).submit("stale", workshopWish)).status, "impossible");
  assert.equal(calls, 2);
  assert.deepEqual(divineView(engine).receipts, {});
  const expiration = new WishService(engine, config, { freshnessMs: 1, port: model(() => {
    engine.advanceVirtual(2); return plan(gift());
  }) });
  assert.equal((await expiration.submit("late", "送硬币")).status, "conflict");
  assert.deepEqual(divineView(engine).receipts, {});
});
test("timeout, provider failure and late answer after switching saves leave both worlds untouched", async () => {
  const { engine, config, registry } = lab();
  const other = restoreDivine(registry, config, engine.snapshot());
  const before = engine.snapshot();
  const late = deferred<Json>();
  const timed = new WishService(engine, config, { timeoutMs: 10, port: model(() => late.promise) });
  assert.equal((await timed.submit("timeout", "送硬币")).status, "timeout");
  late.resolve(plan(gift()));
  const broken = new WishService(engine, config, { port: { async respond() { throw new Error("transport-only"); } } });
  assert.deepEqual(await broken.submit("error", "送硬币"), { status: "unavailable" });
  const reached = deferred<void>(), queued = deferred<Json>();
  const switched = new WishService(engine, config, { port: model(() => { reached.resolve(); return queued.promise; }) });
  const pending = switched.submit("old", "送硬币"); await reached.promise;
  switched.replaceWorld(other);
  assert.equal((await pending).status, "switched");
  queued.resolve(plan(gift())); await Promise.resolve();
  assert.deepEqual(engine.snapshot(), before); assert.deepEqual(other.snapshot(), before);
});
test("decline and a later environmental failure conclude without trying the planner again", async () => {
  for (const actor of ["friend", "lead"]) {
    const { engine, config } = lab();
    let calls = 0;
    const port = model((f) => { calls++; return f.phase === "verify" ? yes : plan(workshopPlan(actor)); });
    const service = new WishService(engine, config, { port });
    assert.equal((await service.submit("autonomy", "给她一个机会")).status, "registered");
    engine.advanceVirtual(12 * MINUTE);
    if (actor === "lead") directPower(engine, "close", { operations: [{ op: "environment", place: "annex", closed: true }] });
    engine.advanceVirtual(1550 * MINUTE);
    assert.equal(outcome(engine, "autonomy"), "failed");
    assert.ok(storyView(engine).facts.some((f) => f.tag === (actor === "friend" ? "divine-offer-declined" : "divine-activity-missed")));
    assert.equal(calls, 2);
    assert.equal((engine.attribute("life.person." + actor) as Person).resources.bookmark ?? 0, 0);
  }
});
