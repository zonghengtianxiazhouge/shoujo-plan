import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { recordClaims } from "../src/interaction/daily.ts";
import { stateOf, storeState } from "../src/interaction/state.ts";
import { freezeStoryKnowledge } from "../src/story/knowledge-snapshot.ts";
import { publishWorldFact, STORY_INPUT } from "../src/story/runtime.ts";

import {readManualRecord,writeManualSave} from "../src/storage/schemas.ts";

function family(){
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
  function branch(n:number){
    const family={id:"life-"+String(n).padStart(32,"0"),parent:parent.id,forkAt:engine.nowMs};
    const {snapshot,timeline}=readManualRecord(writeManualSave(engine.snapshot(),family));
    assert.deepEqual(timeline,family);
    const world=town.restore(snapshot);
    return {world,read:(actor="lead")=>freezeStoryKnowledge(world,family,actor)};
  }
  return {a:branch(2),b:branch(3)};
}

test("两条时间线共享分叉前事实，同一毫秒新增的私事只进入本人材料",()=>{
  const {a,b}=family();
  const initial=a.read();
  assert.ok(initial.claims.some(c=>c.tag==="inherited-experience"));
  a.world.runBehavior("test.observation",{actor:"shiori",tag:"sidebar-secret",hidden:"hidden-peer-payload"});
  const after=a.read();
  assert.equal(after.ref.virtualTime,initial.ref.virtualTime);
  assert.ok(after.ref.journalCursor>initial.ref.journalCursor);
  for(const claims of [after.claims,b.read().claims]){
    assert.deepEqual(claims,initial.claims);
    assert.doesNotMatch(JSON.stringify(claims),/author-only|hidden-peer-payload|sidebar-secret/);
  }
  assert.ok(a.read("shiori").claims.some(c=>c.tag==="sidebar-secret"));
});

test("同刻转述从新的观察游标开始有效，旧切面和兄弟分支仍不可引用",()=>{
  const {a,b}=family();
  a.world.runBehavior("test.observation",{actor:"shiori",tag:"sidebar-secret",hidden:"hidden-peer-payload"});
  const before=a.read(),peer=a.read("shiori");
  const seen=peer.claims.find(c=>c.tag==="sidebar-secret")!;
  a.world.runBehavior(STORY_INPUT,{op:"tell",request:"tell-private",actor:"shiori",to:"lead",observation:seen.ref});
  const after=a.read();
  assert.equal(before.ref.virtualTime,after.ref.virtualTime);
  assert.ok(after.ref.observationCursor>before.ref.observationCursor);
  const told=after.claims.find(c=>c.tag===seen.tag)!;
  assert.deepEqual([told.channel,told.from],["told","shiori"]);
  assert.doesNotMatch(JSON.stringify([after.claims,peer.claims]),/author-only|hidden-peer-payload/);
  assert.equal(after.causalRoot(told.ref),peer.causalRoot(seen.ref));
  for(const claim of before.claims)assert.equal(after.causalRoot(claim.ref),before.causalRoot(claim.ref));
  for(const cut of [before,b.read()])assert.equal(cut.causalRoot(told.ref),null);
});
