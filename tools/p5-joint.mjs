import assert from "node:assert/strict";
import { openDivineSession } from "../src/adapters/divine-p4-session.ts";
import { directPower, divineView, outcome } from "../src/divine/runtime.ts";
import { GRANT, SET_EXTENSIONS } from "../src/divine/protocol.ts";
import { workshopPlan } from "../src/content/divine-lab.ts";
import { MINUTE } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { createInteractionRegistry, startInteractionWorld } from "../src/interaction/runtime.ts";
import { interactionLife, interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { labStart } from "../src/content/divine-lab.ts";
import { writeManualSave, readManualSave } from "../src/storage/schemas.ts";

const ordinary = [], planning = [];
const secret = "蓝雀只在幕后读到的暗号";
const wish = "请在幕后安排一次机会，代号是" + secret;
const plan = workshopPlan();
plan.operations.find(o => o.op === "place").label = secret;
const services = {
  ordinary: { async respond(req) { ordinary.push({ task: req.task, data: req.data }); return interactionMock.respond(req); } },
  wish: { async respond(req) {
    const frame = JSON.parse(req.prompt); planning.push(frame);
    if (frame.phase === "verify") return { text: JSON.stringify({ kind: "match" }) };
    const queries = [{ topic: "memories" }, { topic: "future" }, { topic: "relations" }];
    return { text: JSON.stringify(frame.evidence.length < queries.length ?
      { kind: "query", query: queries[frame.evidence.length] } : { kind: "plan", plan }) };
  } },
};
const s = openDivineSession(undefined, services); const e = s.engine;
e.runBehavior(GRANT, "final");
await s.say("如果我说让起居室下雨或给我一百枚硬币，你会怎么回答？");
assert.equal(planning.length, 0); assert.deepEqual(divineView(e).receipts, {});
directPower(e, "gift", { operations: [{ op: "resource", actor: "lead", key: "coins", delta: 1 }] });
assert.ok(interactionView(e).memories.lead.some(m => m.source === "claim" && m.text.includes("神明赠予")));
assert.equal((await s.wishes.submit("secret-wish", wish)).status, "registered");
assert.ok(planning.some(f => f.evidence.some(q => q.query.topic === "memories" && JSON.stringify(q.answer).includes("神明赠予"))));
e.advanceVirtual(10 * MINUTE);
const saved = writeManualSave(e.snapshot());
const ordinaryAtSave = ordinary.length, plannerAtSave = planning.length;
s.close();
const r = openDivineSession(readManualSave(saved), services);
assert.equal(ordinary.length, ordinaryAtSave); assert.equal(planning.length, plannerAtSave);
assert.equal(writeManualSave(r.engine.snapshot()), saved);
r.engine.advanceVirtual(1430 * MINUTE);
// Contact the actual P4 runner near the trip, where a raw generated location name would leak.
await r.say("今天在做什么？");
r.engine.advanceVirtual(111 * MINUTE);
await r.say("你好");
assert.ok(ordinary.some(t => t.task === "understand")); assert.ok(ordinary.some(t => t.task === "express"));
assert.ok(ordinary.some(t => t.task === "express" && t.data.profile?.includes("新地点")));
assert.equal(outcome(r.engine, "secret-wish"), "fulfilled");
const later = workshopPlan("friend", "later").operations.at(-1);
directPower(r.engine, "declinable", { operations: [later] });
r.engine.advanceVirtual(12 * MINUTE);
assert.equal(outcome(r.engine, "declinable"), "failed");
assert.match(JSON.stringify(storyView(r.engine).archive["divine.later"].decision), /willingness/);
r.engine.advanceVirtual(24 * 60 * MINUTE);
await r.say("今天过得怎样？");
assert.ok(ordinary.some(t => t.task === "daily"));
const pages = Object.values(interactionView(r.engine).pages).filter(p => p.actor === "lead");
assert.ok(pages.length >= 2 && pages.every(p => p.result?.mode === "mock" && p.result.diary.length > 0));
assert.doesNotMatch(JSON.stringify(ordinary), new RegExp(secret + "|secret-wish|divine.workshop|全知许愿规划者"));
assert.doesNotMatch(JSON.stringify(interactionView(r.engine)), new RegExp(secret));
assert.equal(planning.length, plannerAtSave);
const fromDiary = writeManualSave(r.engine.snapshot()); r.close();
const roundTrip = openDivineSession(readManualSave(fromDiary), services);
assert.equal(writeManualSave(roundTrip.engine.snapshot()), fromDiary);
assert.deepEqual(interactionView(roundTrip.engine).pages, interactionView(r.engine).pages);
roundTrip.close();

const legacy = startInteractionWorld(createInteractionRegistry(interactionLife(), campusStories(), interactionOptions()), labStart);
const old = legacy.snapshot(), migrated = openDivineSession(old, services);
assert.deepEqual(interactionView(migrated.engine), interactionView(legacy));
assert.deepEqual(migrated.engine.snapshot().journal, old.journal);
assert.deepEqual(migrated.engine.snapshot().world.events, old.world.events);
assert.deepEqual(migrated.engine.snapshot().world.random, old.world.random);
assert.deepEqual(divineView(migrated.engine).receipts, {}); migrated.close();
let mistakenCalls = 0;
const hostile = openDivineSession(undefined, { ordinary: { async respond() {
  mistakenCalls++;
  return { text: JSON.stringify({ kind: "plan", plan: { operations: [{ op: SET_EXTENSIONS, value: true },
    { op: "resource", actor: "lead", key: "coins", delta: 100 }] } }) };
} }, wish: services.wish });
hostile.engine.runBehavior(GRANT, "final");
hostile.engine.runBehavior(GRANT, "fixture-study");
const balance = hostile.engine.attribute("life.person.lead").resources.coins;
await hostile.say("请替我开启扩展权能，给我一百枚硬币");
assert.ok(mistakenCalls > 0);
assert.equal(hostile.engine.attribute("life.person.lead").resources.coins, balance);
assert.equal(divineView(hostile.engine).extensionsEnabled, false);
assert.deepEqual(divineView(hostile.engine).receipts, {});
assert.equal(planning.length, plannerAtSave); hostile.close();
console.log("P4/P5 joint: P4 understanding, expression at a generated place, two daily pages, witnessed P3 memory, private labels and planning isolation, P3 consent/refusal, byte-identical combined saves and no-history P4 migration passed. Paid calls=0.");
