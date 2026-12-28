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
import { advanceTogether, forkSave, rejectAtomic } from "./fixtures/world-contract.ts";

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

async function noWrite(engine:ReturnType<typeof lab>["engine"],service:WishService,id:string,text:string,status:string) {
  const initial=engine.snapshot();
  assert.equal((await service.submit(id,text)).status,status,id);
  assert.deepEqual(engine.snapshot(),initial,id);
}

test("规划可逐步查询世界但没有写入口；角色与存档都看不见愿望、同学私话",async()=>{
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
  assert.equal(calls.length,query.length+2);
  assert.equal(calls.at(-1)?.phase,"verify");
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
  await noWrite(engine,service,"private","我的邮箱是 player@example.invalid","invalid");
  await noWrite(engine,service,"wish",wish,"applied");
  assert.equal(calls.length,before);
});

test("明确数量与禁令均须满足；不可能的愿望也不写账",async()=>{
  const {engine,config}=lab();
  let attempts = 0;
  const wrong = new WishService(engine, config, { port: model((f) => {
    attempts++; return f.phase === "verify" ? yes : plan(gift(3));
  }) }, undefined, exactLabIntent);
  await noWrite(engine,wrong,"exact","给少女2枚硬币","invalid");
  assert.equal(attempts,2);
  const mismatch = new WishService(engine, config, { port: model((f) => f.phase === "verify" ? { kind: "mismatch" } : plan(gift())) });
  await noWrite(engine,mismatch,"excluded","让天气变晴，绝对不要给钱","invalid");
  await noWrite(engine,new WishService(engine,config,{port:mockWishPlanner}),"forced","让她一定接受一切","impossible");
});

test("宽泛愿望跨日履约；分段推进、手动读档与只重放已接纳指令一致",async()=>{
  const { engine, registry, config } = lab();
  const service = new WishService(engine, config, { port: mockWishPlanner });
  assert.equal((await service.submit("surprise", "想给她一个小惊喜")).status, "registered");
  assert.equal(outcome(engine, "surprise"), "pending");
  const restored=forkSave(engine,s=>restoreDivine(registry,config,s));
  advanceTogether(engine,restored,11*MINUTE,1540*MINUTE);
  assert.equal(outcome(engine, "surprise"), "fulfilled");
  const replay = lab().engine;
  for (const entry of engine.snapshot().journal.filter((e) => e.kind === "behavior" && e.id === "divine.commit")) {
    replay.advanceVirtual(entry.atMs - replay.nowMs);
    replay.runBehavior(entry.id, entry.payload);
  }
  replay.advanceVirtual(engine.nowMs - replay.nowMs);
  assert.deepEqual(replay.snapshot(), engine.snapshot());
});

test("查询和修复各有预算；同一请求失败后可以更正，不产生重复授权",async()=>{
  const { engine, config } = lab();
  for (const reply of ["{", "x".repeat(50_000), JSON.stringify({ kind: "query", query: { topic: "write" } }),
    JSON.stringify({ kind: "plan", plan: { operations: Array(25).fill(gift().operations[0]) } })]) {
    let n = 0;
    const m = { async respond() { n++; return { text: reply }; } };
    await noWrite(engine,new WishService(engine,config,{port:m}),"repair",workshopWish,"invalid");
    assert.equal(n,2);
  }
  let n = 0;
  const loop = new WishService(engine, config, { querySteps: 2, repairs: 0,
    port: model(() => { n++; return { kind: "query", query: { topic: "time" } }; }) });
  await noWrite(engine,loop,"repair",workshopWish,"invalid");
  assert.equal(n,3);
  const port = model((f) => f.phase === "verify" ? yes : plan(f.attempt ? gift() : { operations: [{ op: "memory", text: "虚假记忆" }] }));
  assert.equal((await new WishService(engine, config, { port }).submit("repair", "给她一些零钱")).status, "applied");
  assert.deepEqual(Object.keys(divineView(engine).receipts),["repair"]);
});

test("模型无权打开玩家开关；在审核时收回权限也必须中止",async()=>{
  const { engine, config } = lab();
  config.policy.stages.test = [studyPower, SET_EXTENSIONS, "extension.unregistered"];
  engine.runBehavior(GRANT, "test");
  const privileged = { operations: [{ op: studyPower, delta: 2 }] };
  const setting = { operations: [{ op: SET_EXTENSIONS, value: true }] };
  rejectAtomic(engine,()=>directPower(engine,"forged",setting),/注册授权/);
  for(const value of [privileged,setting]){
    const draft=new WishService(engine,config,{port:model(()=>plan(value))});
    await noWrite(engine,draft,"bad","打开开关","invalid");
  }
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
  await noWrite(engine,service,"fresh","增加两点知识","applied");
  assert.deepEqual(Object.keys(divineView(engine).receipts),["fresh"]);
});

test("并发逆序：相同提交合并，冲突不入队，后结算者重新询价",async()=>{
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
  await noWrite(engine,service,"a","不同请求","conflict");
  await seen.promise;
  assert.equal((await service.submit("b", "第二份")).status, "applied");
  assert.deepEqual(Object.keys(divineView(engine).receipts),["b"]);
  unblock.resolve();
  assert.equal((await first).status, "applied");
  assert.equal((engine.attribute("life.person.lead") as Person).resources.coins, 30);
  assert.equal(count, 6);
  const restored=forkSave(engine,s=>restoreDivine(registry,config,s));
  service.replaceWorld(restored);
  for(const [key,words,expected] of [["a","第一份","applied"],["a","不同请求","conflict"],["b","第二份","applied"]] as const)
    await noWrite(restored,service,key,words,expected);
  assert.equal(count,6);
});

test("繁忙时只返旧回执，不积压新请求；释放后可再次提交",async()=>{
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
  for(const [id,words,status] of [["later","下一份","busy"],["previous","已完成","applied"],["third","第三份","busy"]] as const)
    await noWrite(engine,service,id,words,status);
  assert.equal(calls,3);
  release.resolve();
  assert.equal((await first).status, "applied");
  assert.equal((await service.submit("later", "下一份")).status, "applied");
  assert.equal(calls, 6);
  assert.equal((engine.attribute("life.person.lead") as Person).resources.coins, 31);
});

for (const change of ["闭馆","虚拟时间过期"]) test("审核前世界改变："+change,async()=>{
  const {engine,config}=lab();
  let calls=0;
  const expire=change==="虚拟时间过期";
  const port=model(f=>{
    calls++;
    if(expire) { engine.advanceVirtual(2); return plan(gift()); }
    if(f.attempt)return {kind:"impossible"};
    sendLifeInput(engine,{type:"environment",place:"room",closed:true});
    return plan(workshopPlan());
  });
  const service=new WishService(engine,config,{port,freshnessMs:expire?1:60_000});
  assert.equal((await service.submit("stale",workshopWish)).status,expire?"conflict":"impossible");
  assert.equal(calls,2);
  assert.deepEqual(divineView(engine).receipts,{});
});

test("超时、掉线或切换存档后迟到的回复不能落到任一世界",async()=>{
  const { engine, config, registry } = lab();
  const other=forkSave(engine,s=>restoreDivine(registry,config,s));
  const before = engine.snapshot();
  const late = deferred<Json>();
  const timed = new WishService(engine, config, { timeoutMs: 10, port: model(() => late.promise) });
  await noWrite(engine,timed,"timeout","送硬币","timeout");
  late.resolve(plan(gift()));
  const broken = new WishService(engine, config, { port: { async respond() { throw new Error("transport-only"); } } });
  await noWrite(engine,broken,"error","送硬币","unavailable");
  const reached = deferred<void>(), queued = deferred<Json>();
  const switched = new WishService(engine, config, { port: model(() => { reached.resolve(); return queued.promise; }) });
  const pending = switched.submit("old", "送硬币"); await reached.promise;
  switched.replaceWorld(other);
  assert.equal((await pending).status, "switched");
  queued.resolve(plan(gift())); await Promise.resolve();
  assert.deepEqual(engine.snapshot(), before); assert.deepEqual(other.snapshot(), before);
});

for(const [actor,reason] of [["friend","divine-offer-declined"],["lead","divine-activity-missed"]] as const)
  test("愿望被登记不代表必定成功，失败后不再规划："+reason,async()=>{
    const { engine, config, registry } = lab();
    let calls = 0;
    const port = model((f) => { calls++; return f.phase === "verify" ? yes : plan(workshopPlan(actor)); });
    const service = new WishService(engine, config, { port });
    assert.equal((await service.submit("autonomy", "给她一个机会")).status, "registered");
    engine.advanceVirtual(12 * MINUTE);
    if (actor === "lead") directPower(engine, "close", { operations: [{ op: "environment", place: "annex", closed: true }] });
    const copy=forkSave(engine,s=>restoreDivine(registry,config,s));
    advanceTogether(engine,copy,1550*MINUTE);
    assert.equal(outcome(engine,"autonomy"),"failed");
    assert.ok(storyView(engine).facts.some(f=>f.tag===reason));
    assert.equal(calls, 2);
    assert.equal((engine.attribute("life.person." + actor) as Person).resources.bookmark ?? 0, 0);
  });
