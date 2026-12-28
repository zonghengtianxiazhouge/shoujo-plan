import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { storyView } from "../src/story/runtime.ts";
import { episodeHighlights,publicBeats } from "../src/player/town-moments.ts";
import { at,moment,playUntil,suggestion,scenarioTown as town } from "./fixtures/lived-stories.ts";
import { exchange } from "./fixtures/voice-contract.ts";
import { forkSave } from "./fixtures/world-contract.ts";

const cases=[
  {
    scene:"sheet",peer:"rina",firstTag:"sheet-shown",invitation:"sheet-return",done:"work-split-signed",
    initial:at(16,16,32),seen:at(17,8,21),suggestion,id:"episode-return-form",
    question:"你跟莉奈约的几点？",time:/16:00.*莉奈.*教室/,story:/给莉奈看了.*主动约/,ending:"莉奈主动"
  },
  {
    scene:"lunch",peer:"chinatsu",firstTag:"lunch-sat",invitation:"lunch-return",done:"lunch-twice",
    initial:at(16,13,12),seen:at(17,13,10),suggestion:"要不要约千夏一起吃午饭？",id:"episode-return-seat",
    question:"你们俩约的几点？",time:/12:45.*千夏.*食堂/,story:/又坐在一起.*千夏先问/,ending:"千夏先开口"
  }
] as const;
for(const scenario of cases)test("只有对方亲历过才能再约一次，双方完成才结算："+scenario.scene,async t=>{
  const {scene,peer,id,invitation,done}=scenario;
  const {e,s,until}=await playUntil(scene);
  t.after(()=>s.close());
  await until(scenario.initial);
  const solo=forkSave(e,town.restore),other=bindMioSession(solo,town);
  t.after(()=>other.close());
  await s.say(scenario.suggestion);
  await until(scenario.seen);
  const first=moment(e,scenario.firstTag)!;
  assert.ok(first&&!moment(e,invitation)&&!moment(e,done));
  await until(at(17,16,10));
  const st=storyView(e),pending=st.active[id]!;
  assert.equal(st.definitions[pending.definition+"@"+pending.version]!.nodes.ask!.score!.actor,peer);
  assert.ok(st.observations.some(o=>o.fact===first.id&&o.observer===peer&&o.channel==="experienced"));
  assert.ok(st.facts.find(f=>f.chain===id&&f.kind==="invitation")!.causes.some(c=>c.id===first.id));
  assert.ok(moment(e,invitation)&&!moment(e,done));
  assert.equal(pending.slot!.stage,"soft");
  const account=episodeHighlights(publicBeats(e,first.at,e.nowMs));
  assert.ok(account.some(r=>scenario.story.test(r.line)));
  const ask=bindMioSession(forkSave(e,town.restore),town);
  try {
    const answer=await exchange(ask,scenario.question);
    assert.match(answer.reply.text,scenario.time);
  } finally {ask.close();}
  await until(at(18,17,10));
  await other.advance(e.nowMs-solo.nowMs);
  const control=storyView(solo),actual=storyView(e);
  assert.equal(moment(solo,invitation),undefined);
  assert.ok(!control.archive[id]&&!control.active[id]);
  assert.ok(moment(e,done)!.actors.includes(peer));
  assert.equal(actual.archive[id]!.status,"completed");
  const receipts=actual.facts.filter(f=>f.chain===id&&f.tag==="activity-result"&&
    (f.data as {phase:string}).phase==="complete");
  assert.equal(receipts.length,2);
  if(scene==="lunch")assert.ok(!moment(e,"friendship-choice"));
  const view=episodeHighlights(publicBeats(e,at(16,12),e.nowMs));
  assert.ok(view.some(r=>r.line.includes(scenario.ending)));
});
