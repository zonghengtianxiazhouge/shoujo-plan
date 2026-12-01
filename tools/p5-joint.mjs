import assert from "node:assert/strict";
import { openDivineSession } from "../src/adapters/divine-p4-session.mjs";
import { directPower, divineView, outcome } from "../src/divine/runtime.ts";
import { GRANT } from "../src/divine/protocol.ts";
import { workshopPlan } from "../src/content/divine-lab.ts";
import { MINUTE } from "../src/life/types.ts";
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
assert.doesNotMatch(JSON.stringify(ordinary), new RegExp(secret + "|secret-wish|divine.workshop|全知许愿规划者"));
assert.doesNotMatch(JSON.stringify(interactionView(r.engine)), new RegExp(secret));
assert.notEqual(outcome(r.engine, "secret-wish"), "pending"); r.close();

const legacy = startInteractionWorld(createInteractionRegistry(interactionLife(), campusStories(), interactionOptions()), labStart);
const old = legacy.snapshot(), migrated = openDivineSession(old, services);
assert.deepEqual(interactionView(migrated.engine), interactionView(legacy));
assert.deepEqual(migrated.engine.snapshot().journal, old.journal);
assert.deepEqual(migrated.engine.snapshot().world.events, old.world.events);
assert.deepEqual(migrated.engine.snapshot().world.random, old.world.random);
assert.deepEqual(divineView(migrated.engine).receipts, {}); migrated.close();
console.log("P4/P5 joint: real P4 understanding/expression, same-world P3 claims→P4 memory, isolated omniscient queries and private names, cross-day autonomous fate, byte-identical combined save and no-history P4 migration passed. Paid calls=0.");
