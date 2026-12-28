import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,moment,scenarioTown as town } from "./fixtures/lived-stories.ts";
import { exchange } from "./fixtures/voice-contract.ts";
import { forkSave } from "./fixtures/world-contract.ts";

test("同意试试不等于约成；换局追问不借用别的约定或泄露对方的日程",async t=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.advance(at(8,7,20)-e.nowMs);
  await s.say("那本推理小说看了吗？");
  const proposal=await exchange(s,"要不约诗织交换一下读书笔记吧。");
  assert.ok(proposal.reply.takeIdea);
  const branch=forkSave(e,town.restore),followup=bindMioSession(branch,town);
  t.after(()=>followup.close());
  const {reply}=await exchange(followup,"你们约的几点？");
  assert.match(reply.text,/没约成/);
  assert.doesNotMatch(reply.text,/社团|读书会|分数|\d\d:/);
  for (const session of [s,followup]) {
    await session.advance(at(13,17)-session.engine.nowMs);
    const state=storyView(session.engine);
    assert.ok(!moment(session.engine,"shared-notes"));
    assert.equal(state.active["episode-return-notes"],undefined);
    assert.equal(state.archive["episode-return-notes"],undefined);
  }
});
