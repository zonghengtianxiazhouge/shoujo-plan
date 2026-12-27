import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { storyView } from "../src/story/runtime.ts";
import { at, latestTurn, moment, scenarioTown as town } from "./fixtures/lived-stories.ts";

const suggest="要不约诗织交换一下读书笔记吧。";
test("同一句话有约不成的时候，不能把别人私下的日程、分数或另一件事的约定当答案",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(8,7,20)-e.nowMs);
  await s.say("那本推理小说看了吗？");
  await s.say(suggest);
  assert.ok(latestTurn(e).reply!.takeIdea);
  await s.say("你们约的几点？");
  assert.match(latestTurn(e).reply!.text,/没约成/);
  assert.doesNotMatch(latestTurn(e).reply!.text,/社团|读书会|分数|\d\d:/);
  await s.advance(at(13,17)-e.nowMs);
  assert.ok(!moment(e,"shared-notes"));
  assert.ok(!storyView(e).active["episode-return-notes"]&&!storyView(e).archive["episode-return-notes"]);
  s.close();
});
