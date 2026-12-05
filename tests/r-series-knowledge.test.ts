import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { recordClaims } from "../src/interaction/daily.ts";
import { stateOf, storeState } from "../src/interaction/state.ts";
import { freezeStoryKnowledge } from "../src/story/knowledge-snapshot.ts";
import { publishWorldFact, STORY_INPUT } from "../src/story/runtime.ts";

test("同一毫秒稍后获知不倒灌；兄弟分支私事不改变本人可见资料，沿用分叉前记录", () => {
  const town = officialTown();
  town.registry.registerBehavior({ id:"test.observation", run(ctx, payload) {
    const { actor, tag, hidden } = payload as { actor:string;tag:string;hidden:string };
    publishWorldFact(ctx, town.config.life, {
      tag, actors:[actor], place:null, importance:1, data:{ hidden },
      observations:[{ actor, tag, channel:"experienced" }],
    }, (ctx, state, first) => {
      const interaction = stateOf(ctx);
      recordClaims(interaction, town.config.life, town.options, state, first);
      storeState(ctx, interaction);
    });
  } });
  const parent = { id:"life-00000000000000000000000000000001", parent:null, forkAt:null };
  const engine = town.start(19);
  engine.runBehavior("test.observation",{ actor:"lead",tag:"inherited-experience",hidden:"author-only" });
  const prefix = engine.snapshot();
  const left = town.restore(prefix), right = town.restore(prefix);
  const child = (id:string) => ({ id, parent:parent.id, forkAt:engine.nowMs });
  const a = child("life-00000000000000000000000000000002");
  const b = child("life-00000000000000000000000000000003");
  const early = freezeStoryKnowledge(left,a,"lead");
  const own = early.claims.find(c => c.tag === "inherited-experience")!;
  assert.ok(own);

  left.runBehavior("test.observation",{ actor:"shiori",tag:"sidebar-secret",hidden:"private" });
  const leftAfterSecret = freezeStoryKnowledge(left,a,"lead");
  assert.equal(leftAfterSecret.ref.virtualTime, early.ref.virtualTime);
  assert.ok(leftAfterSecret.ref.journalCursor > early.ref.journalCursor);
  assert.deepEqual(leftAfterSecret.claims, early.claims);
  assert.deepEqual(freezeStoryKnowledge(right,b,"lead").claims, early.claims);
  assert.ok(!JSON.stringify(leftAfterSecret.claims).includes("author-only"));

  const shiori = freezeStoryKnowledge(left,a,"shiori");
  const observed = shiori.claims.find(c => c.tag === "sidebar-secret")!;
  left.runBehavior(STORY_INPUT,{ op:"tell",request:"tell-private", actor:"shiori", to:"lead", observation:observed.ref });
  const afterTell = freezeStoryKnowledge(left,a,"lead");
  const told = afterTell.claims.find(c => c.tag === "sidebar-secret")!;
  assert.equal(afterTell.ref.virtualTime, early.ref.virtualTime);
  assert.ok(afterTell.ref.observationCursor > leftAfterSecret.ref.observationCursor);
  assert.equal(told.channel,"told");
  assert.equal(told.from,"shiori");
  assert.equal(afterTell.causalRoot(told.ref), shiori.causalRoot(observed.ref));
  assert.equal(afterTell.causalRoot(own.ref), early.causalRoot(own.ref));
  assert.equal(early.causalRoot(told.ref),null);
  assert.equal(freezeStoryKnowledge(right,b,"lead").causalRoot(told.ref),null);
});
