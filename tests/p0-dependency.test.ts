import assert from "node:assert/strict";
import test from "node:test";
import type { Json } from "../src/core/json.ts";
import { STATE } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { rejectEdits } from "./fixtures/world-contract.ts";
import { town } from "./fixtures/lived-stories.ts";

test("恢复校验每位成员的关系值与日记来源，缺失关系表不能自动补值", () => {
  const e = town.start(20261206,"aoniwa-opening");
  e.advanceVirtual(6*60*60*1000);
  const saved = e.snapshot();
  rejectEdits(saved,s=>town.restore(s),{
    "缺少关系表": s=>{
      const state = s.world.attributes[STATE] as Record<string,Json>;
      delete state.dependency;
    },
    "局外人": s=>{ (s.world.attributes[STATE] as InteractionState).dependency.stranger=22; },
    "夹带私人事实": s=>{ (s.world.attributes[STATE] as InteractionState).dayProfiles.lead![8]+="；私人事实"; }
  });
  for (const value of [-1,101,"5",null,undefined]) {
    const malformed = structuredClone(saved);
    const dep = (malformed.world.attributes[STATE] as InteractionState).dependency as Record<string,unknown>;
    if (value===undefined) delete dep.lead;
    else dep.lead=value;
    assert.throws(()=>town.restore(malformed));
  }
});
