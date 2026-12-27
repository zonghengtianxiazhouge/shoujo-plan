import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { storyView } from "../src/story/runtime.ts";
import { episodeHighlights,publicBeats } from "../src/player/town-moments.ts";
import { at,latestTurn,moment,playUntil,suggestion,scenarioTown as town } from "./fixtures/lived-stories.ts";

for(const scenario of ["sheet","lunch"] as const)test(scenario==="sheet"?
  "没看到表的莉奈不会回应抽屉里的草稿；看到空栏后她可以自己来约，双方完成才签字":
  "午休散了以后千夏也能先开口；再坐一次不替两人决定关系",async()=>{
  const {e,s,until}=await playUntil(scenario);
  const form=scenario==="sheet";
  await until(form?at(16,16,32):at(16,13,12));
  const solo=town.restore(e.snapshot()),other=bindMioSession(solo,town);
  await s.say(form?suggestion:"要不要约千夏一起吃午饭？");
  const id=form?"episode-return-form":"episode-return-seat",peer=form?"rina":"chinatsu";
  const invitation=form?"sheet-return":"lunch-return",done=form?"work-split-signed":"lunch-twice";
  await until(form?at(17,8,21):at(17,13,10));
  const first=moment(e,form?"sheet-shown":"lunch-sat")!;
  assert.ok(first&&!moment(e,invitation)&&!moment(e,done));
  await until(at(17,16,10));
  const st=storyView(e),pending=st.active[id]!;
  assert.equal(st.definitions[pending.definition+"@"+pending.version]!.nodes.ask!.score!.actor,peer);
  assert.ok(st.observations.some(o=>o.fact===first.id&&o.observer===peer&&o.channel==="experienced"));
  assert.ok(st.facts.find(f=>f.chain===id&&f.kind==="invitation")!.causes.some(c=>c.id===first.id));
  assert.ok(moment(e,invitation)&&!moment(e,done));
  assert.equal(pending.slot!.stage,"soft");
  const account=episodeHighlights(publicBeats(e,first.at,e.nowMs));
  assert.ok(account.some(r=>(form?/给莉奈看了.*主动约/:/又坐在一起.*千夏先问/).test(r.line)));
  const questions=town.restore(e.snapshot()),ask=bindMioSession(questions,town);
  await ask.say(form?"你跟莉奈约的几点？":"你们俩约的几点？");
  assert.match(latestTurn(questions).reply!.text,form?/16:00.*莉奈.*教室/:/12:45.*千夏.*食堂/);
  ask.close();
  town.restore(e.snapshot());
  await until(at(18,17,10));
  await other.advance(e.nowMs-solo.nowMs);
  assert.ok(!moment(solo,invitation));
  assert.ok(!storyView(solo).archive[id]&&!storyView(solo).active[id]);
  assert.ok(moment(e,done)!.actors.includes(peer));
  assert.equal(storyView(e).archive[id]!.status,"completed");
  assert.equal(storyView(e).facts.filter(f=>f.chain===id&&f.tag==="activity-result"&&
    (f.data as {phase:string}).phase==="complete").length,2);
  if(!form)assert.ok(!moment(e,"friendship-choice"));
  const view=episodeHighlights(publicBeats(e,at(16,12),e.nowMs));
  assert.ok(view.some(r=>r.line.includes(form?"莉奈主动":"千夏先开口")));
  s.close();other.close();
});
