import assert from "node:assert/strict";
import test from "node:test";
import {officialTown} from "../../src/app/town-session.ts";
import {experimentalAppraisal} from "../../src/interaction/appraisal.ts";
import {interactionView} from "../../src/interaction/state.ts";
import {townStats} from "../../src/content/town/simulation.ts";
import {DAY_MS} from "../../src/core/clock.ts";

test("实验对照：只改变表达机制，首日见闻与叙事素材一致",()=>{
  const trial={languageRules:"control",appraisalRules:experimentalAppraisal} as const;
  const arms=[officialTown(trial),officialTown({...trial,languageRules:"intent"}),
    officialTown({languageRules:"context",appraisalRules:experimentalAppraisal})];
  const [reference,...variants]=arms.map(game=>{
    const world=game.start(20261206,"aoniwa");
    world.advanceVirtual(DAY_MS);
    assert.equal(townStats(world).storyEdition,1);
    return interactionView(world).memories.lead;
  });
  for(const observed of variants)assert.deepEqual(observed,reference);
});
