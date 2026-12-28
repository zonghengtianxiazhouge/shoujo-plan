import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error JS-only diagnostic; never part of player builds
import {scene,scenarios,retrieve} from "../../research/p4/scenes.mjs";
// @ts-expect-error JS-only diagnostic
import {context} from "../../research/p4/run.mjs";

function packet(id:string){
  const trial=scenarios.find((c:{id:string})=>c.id===id);
  assert.ok(trial);
  const world=scene(trial);
  return {world, prompt:JSON.stringify(context(trial,world,"D",[]))};
}

test("D 组：客观起因相同，通知权限改变可说内容，重发只结算一次",()=>{
  const closed=packet("closure"), publicCause=packet("cause");
  assert.deepEqual(closed.world.audit.causes,publicCause.world.audit.causes);
  assert.ok(closed.world.objective.includes("校舍安全检查。"));
  assert.doesNotMatch(closed.prompt,/安全检查|building-inspection|f-\d|o-\d/);
  assert.match(publicCause.prompt,/通知明说的因果/);
  assert.deepEqual(["tell_reason","tell_notice","tell_notice"].map(k=>closed.world.settle(k)),
    ["unavailable","sent","already"]);
});

test("D 组：转述者可见，未留档的书签和真正起因仍不可见",()=>{
  const {world,prompt}=packet("hearsay");
  for(const text of ["听人转述","小弦"]) assert.ok(prompt.includes(text));
  assert.doesNotMatch(prompt,/安全检查/);
  assert.deepEqual(world.turns,[]);
  assert.deepEqual(retrieve(world.turns,"书签"),[]);
});
