import assert from "node:assert/strict";
import test from "node:test";
import { divineLab, labStart, workshopPlan } from "../src/content/divine-lab.ts";
import { createDivineRegistry, directPower, divineLife, divineView, outcome, restoreDivine } from "../src/divine/runtime.ts";
import { publicPassage } from "../src/content/town/power-rules.ts";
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
import { forkSave, rejectAtomic, rejectEdits, advanceTogether } from "./fixtures/world-contract.ts";

const op = (...operations: Json[]) => ({ operations });
function setup() {
  const c = divineLab(), reg = createDivineRegistry(c), e = startStoryWorld(reg, labStart);
  e.runBehavior(GRANT, "final");
  return { c, reg, e };
}

test("铃响只有同室目击，公开领域值以已提交指令为准",async()=>{
  const c = divineLab();
  c.life.actors.friend!.place = "shop";
  c.policy.domains = { "domain.bell": { initial: "quiet", values: ["quiet", "chime"], place: "room" } };
  c.policy.stages.final!.push("domain.bell", "domain.unknown");
  const reg = createDivineRegistry(c), e = startStoryWorld(reg, labStart);
  const change = { op: "domain.bell", value: "chime" };
  rejectAtomic(e,()=>directPower(e,"bell",op(change)),/解锁/);
  e.runBehavior(GRANT,"final");
  for (const bad of [{op:"domain.unknown",value:"chime"},{...change,value:"forced"}])
    rejectAtomic(e,()=>directPower(e,"bell",op(change,bad)));
  const port = { async respond({ prompt }: { prompt: string }) {
    return { text: JSON.stringify(JSON.parse(prompt).phase === "verify" ? { kind: "match" } : { kind: "plan", plan: op(change) }) };
  } };
  assert.equal((await new WishService(e, c, { port }).submit("bell", "让这里响起铃声")).status, "applied");
  const resumed=forkSave(e,s=>restoreDivine(reg,c,s));
  const read=freezeQueries(resumed,c,"preview","f".repeat(64));
  assert.deepEqual(read({ topic: "domains", path: ["domain.bell", "value"] }), { value: "chime" });
  assert.deepEqual(storyView(e).observations.filter(o => o.tag === "divine-domain-bell").map(o => o.observer), ["lead"]);
  rejectEdits(e.snapshot(),s=>restoreDivine(reg,c,s),{
    "状态已被改回":s=>{(s.world.attributes["divine.world"] as ReturnType<typeof divineView>).domains!["domain.bell"]="quiet";},
  }, /客观领域/);
});

test("天气唤醒后修订未执行部分，读档后仍在新窗口准时触发",()=>{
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
  rejectAtomic(e,()=>directPower(e,"rewrite",op({...revision,version:3,
    steps:[{...create.steps[0],end:30},revision.steps[1]]} as Json)));
  const restored=forkSave(e,s=>restoreDivine(reg,c,s));
  advanceTogether(e,restored,55*MINUTE-1);
  assert.equal(outcome(e,"revise"),"pending");
  advanceTogether(e,restored,1);
  assert.equal(outcome(restored, "revise"), "fulfilled");
  assert.equal((restored.attribute("life.environment") as {weather: Record<string,string>}).weather.shop, "cloudy");
});

test("已有开门链只准改时段，要求原始效果权限且履约后锁定",()=>{
  const c = divineLab();
  const draft = { id: "opening", version: 1, size: "small", entry: "open", deadline: 50, nodes: {
    open: { kind: "objective", start: 20, end: 30, branches: [{ on: "done", tag: "door-open", next: "completed",
      effects: [{ type: "environment", place: "shop", closed: false }] }] } } };
  const reg = createDivineRegistry(c, { initial: [{ id: "shop-opening", definition: draft }] });
  const e = startStoryWorld(reg, labStart); e.runBehavior(GRANT, "opportunities");
  const edit = { op: "chain.revise", target: "shop-opening", node: "open", version: 2, start: 10, end: 25 };
  rejectAtomic(e,()=>directPower(e,"timing",op(edit)),/解锁/);
  e.runBehavior(GRANT,"environment");
  directPower(e,"timing",op(edit));
  const copy=forkSave(e,s=>restoreDivine(reg,c,s));
  const townRules={...c,formalPowers:{active:()=>true,passage:publicPassage,protagonist:"lead"}};
  assert.throws(()=>restoreDivine(reg,townRules,e.snapshot()),/旧式/);
  advanceTogether(e,copy,10*MINUTE-1);
  assert.equal(outcome(copy,"timing"),"pending");
  advanceTogether(e,copy,1,MINUTE);
  assert.equal(outcome(e, "timing"), "fulfilled");
  assert.equal(storyView(e).facts.find((f) => f.tag === "door-open")?.at, labStart.startMs + 10 * MINUTE);
  rejectAtomic(e,()=>directPower(e,"too-late",op({...edit,version:3})));
});

test("情境规则读档时拒绝实验世界中合法的原始环境写入和未来嵌套写入",()=>{
  const effect={type:"environment",place:"shop",closed:true};
  const operations:Json[]=[
    {op:"environment",place:"shop",closed:true},
    {op:"chain.create",id:"delayed",version:1,deadline:60,steps:[{kind:"occasion",start:1,end:30,effects:[effect]}]},
  ];
  for(const op of operations){
    const {e,reg,c}=setup();
    directPower(e,"raw",{operations:[op]});
    const saved=e.snapshot();
    assert.deepEqual(restoreDivine(reg,c,saved).snapshot(),saved);
    const formal={...c,formalPowers:{active:()=>true,passage:publicPassage,protagonist:"lead"}};
    assert.throws(()=>restoreDivine(reg,formal,saved),/旧式/);
  }
});

test("部分权限不能借奖励、预写记忆、假人物或替人同意绕过限制",()=>{
  const c = divineLab(); c.policy.stages.partial = ["chain.create", "activity", "schedule", "place", "person"];
  const e = startStoryWorld(createDivineRegistry(c), labStart); e.runBehavior(GRANT, "partial");
  const tests: Json[] = [
    { op: "chain.create", id: "hidden", version: 1, deadline: 10, steps: [{ kind: "occasion", start: 1, end: 5,
      effects: [{ type: "resource", actor: "lead", key: "coins", delta: 5 }] }] },
    { op: "activity", id: "pay", label: "活动", place: "room", minutes: 2, reward: { item: "coins", amount: 10 } },
    { op: "person", id: "constructor", label: "重名", place: "room" },
    { op: "chain.create", id: "force", version: 1, deadline: 20, steps: [{ kind: "invitation", actor: "lead", actors: ["lead"],
      action: "book-browse", places: ["shop"], start: 0, end: 2, earliest: 3, latest: 15, score: { threshold: -999 } }] },
  ];
  const fake = { id: "raw", version: 1, size: "small", entry: "a", deadline: 10, nodes: {
    a: { kind: "objective", start: 0, end: 5, branches: [{ on: "done", next: "completed", tag: "claim",
      observations: [{ actor: "lead", channel: "notified", tag: "invented-memory" }] }] } } };
  for(const bad of tests) rejectAtomic(e,()=>directPower(e,"bad",op(bad)));
  for(const definition of [mockStoryProposal(),fake])
    rejectAtomic(e,()=>sendStoryInput(e,{op:"register",request:"raw",id:"raw",definition}));
  e.runBehavior(GRANT,"resources");
  directPower(e,"bad",op(tests[0]!));
  assert.equal(outcome(e,"bad"),"pending");
});

test("两份愿望同抢一个行动渠道，只有首份预留；第二份不能重复调用规划",async()=>{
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
  const service=new WishService(e,c,{port});
  for(const id of ["first","second"]) assert.equal((await service.submit(id,id)).status,"registered");
  assert.equal(calls,4);
  e.advanceVirtual(6*MINUTE);
  assert.ok(storyView(e).active["divine.first"]?.slot);
  assert.equal(outcome(e,"second"),"failed");
  assert.match(JSON.stringify(storyView(e).archive["divine.second"]?.decision), /willingness|no-feasible-slot/);
  assert.deepEqual(selected, Array(4).fill("offline-test"));
  assert.equal(calls, 4);
});

for (const declining of ["friend","lead"]) test("共同活动的每个人均可否决，包括同行者："+declining,()=>{
  const c=divineLab();
  for (const id of ["friend","lead"]) c.opportunities.willingness[id]!.threshold=id===declining ? 500 : 0;
  const e = startStoryWorld(createDivineRegistry(c), labStart); e.runBehavior(GRANT, "final");
  const steps = (workshopPlan("friend") as { operations: Record<string, Json>[] }).operations;
  const invite = steps.at(-1)!.steps as Record<string, Json>[];
  invite[1]!.actors = ["friend", "lead"];
  directPower(e, "together", op(...steps)); e.advanceVirtual(11 * MINUTE);
  assert.equal(outcome(e, "together"), "failed");
  const decision=storyView(e).archive["divine.workshop"]!.decision;
  assert.ok(decision.reasons.includes(declining==="lead"?"willingness:lead":"willingness"));
  assert.equal(storyView(e).facts.some(f=>f.tag==="appointment-started"),false);
});

test("同一规划视图保留可分享来源，隐去真实私话和私有目录名称",()=>{
  const { c, e } = setup();
  directPower(e, "names", op({ op: "place", id: "annex", via: "room", minutes: 1, label: "幕后暗号" },
    { op: "activity", id: "make", place: "annex", minutes: 3, label: "秘密计划" }));
  assert.equal(divineLife(e, c.life).places.annex?.label, "幕后暗号");
  assert.equal(visibleLife(e, c).places.annex?.label, "新地点");
  assert.equal(visibleLife(e, c).actions.make?.label, "新活动");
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

test("延时赠款原子结算：空间不足则等到过期，中途腾出则全额到账",()=>{
  const { e, reg, c } = setup();
  directPower(e, "fill", op({ op: "resource", actor: "lead", key: "coins", delta: 124 }));
  directPower(e, "later", op({ op: "chain.create", id: "later", version: 1, deadline: 12,
    steps: [{ kind: "occasion", start: 1, end: 10, effects: [{ type: "resource", actor: "lead", key: "coins", delta: 3 }] }] }));
  e.advanceVirtual(2 * MINUTE); assert.equal(outcome(e, "later"), "pending");
  assert.equal((e.attribute("life.person.lead") as Person).resources.coins, 149);
  const available=forkSave(e,s=>restoreDivine(reg,c,s));
  directPower(available,"spent",op({op:"resource",actor:"lead",key:"coins",delta:-2}));
  for(const [w,expected,amount] of [[e,"failed",149],[available,"fulfilled",150]] as const) {
    w.advanceVirtual(10*MINUTE);
    assert.equal(outcome(w,"later"),expected);
    assert.equal((w.attribute("life.person.lead") as Person).resources.coins,amount);
  }
});

test("遭遇只动一次随机流，恰在抽签时刻保存也不会重抽",()=>{
  const { e, c, reg } = setup();
  directPower(e, "chance", op({ op: "chain.create", id: "recognition", version: 1, deadline: 60,
    steps: [{ kind: "encounter", actor: "lead", rule: "recognition", start: 1, end: 5 }] }));
  const before=e.snapshot();
  const clone=forkSave(e,s=>restoreDivine(reg,c,s));
  advanceTogether(e,clone,MINUTE);
  advanceTogether(e,forkSave(e,s=>restoreDivine(reg,c,s)),5*MINUTE);
  assert.notDeepEqual(e.snapshot().world.random, before.world.random);
  assert.equal(storyView(e).facts.filter((f) => f.tag === "probability-check").length, 1);
  assert.equal(storyView(e).archive["divine.recognition"]?.locks["n0-check"]?.attempts, 1);
});

test("新访客与排程从动态目录恢复；独立生活档不可直接载入",()=>{
  const { e, c, reg } = setup();
  directPower(e, "new-content", op({ op: "person", id: "guest", label: "临时访客", place: "room" },
    { op: "activity", id: "listen", label: "听分享", place: "room", minutes: 2 },
    { op: "schedule", id: "session", actor: "lead", activity: "listen", place: "room", days: [0,1], start: 720, window: 10 }));
  const copy=forkSave(e,s=>restoreDivine(reg,c,s));
  const life=divineLife(copy,c.life);
  assert.equal(ordinaryPlace(life, "guest", e.nowMs), "room");
  assert.equal(life.actors.lead?.weekly.at(-1)?.action, "listen");
  const old = startLifeWorld(createLifeRegistry(lifeLab), labStart);
  assert.throws(()=>restoreDivine(reg,c,old.snapshot()),/规则集/);
});

test("读取重建授权链；日志、状态、权限表或回执变动均必须拒绝",()=>{
  const {e,c,reg}=setup();
  directPower(e,"seed",workshopPlan());
  const before=e.snapshot();
  const auth=(s:typeof before)=>s.world.attributes["divine.world"] as ReturnType<typeof divineView>;
  const graph=(s:typeof before)=>s.world.attributes["story.world"] as ReturnType<typeof storyView>;
  rejectEdits(before,s=>restoreDivine(reg,c,s),{
    "虚构心情":s=>{graph(s).definitions["divine.workshop@1"]!.nodes.n0!.branches[0]!.effects.push({type:"mood",actor:"lead",key:"joy",delta:20});},
    "删除回执":s=>{delete auth(s).receipts.seed;},
    "重定向回执":s=>{auth(s).receipts.seed!.chains=[];},
    "多发权能":s=>{auth(s).powers.push("extension.forged");},
    "版本不匹配":s=>{Object.assign(auth(s),{version:42});},
    "授权方案丢失":s=>{delete auth(s).recipes["divine.workshop@1"];},
    "授权发生在操作之后":s=>{
      const moved=s.journal.filter(row=>row.id==="divine.granted"||row.id===GRANT);
      Object.assign(s,{journal:[...s.journal.filter(row=>!moved.includes(row)),...moved]});
    },
  });
  const other=divineLab();
  other.policy.stages.final=["weather"];
  assert.throws(()=>restoreDivine(createDivineRegistry(other),other,before),/授予/);
  assert.deepEqual(e.snapshot(),before);
});
