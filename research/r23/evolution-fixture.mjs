import assert from "node:assert/strict";
import demo from "../../src/content/persona-v2/author/examples/evolution-proposal.demo.json" with {type:"json"};
import { DAY_MS } from "../../src/core/clock.ts";
import { supportPlan } from "../../src/content/town/interventions.ts";
import { directPower } from "../../src/divine/runtime.ts";
import { PERSONA_REVIEW } from "../../src/content/persona-v2/evolution.ts";
import { command } from "../../src/interaction/runtime.ts";
import { interactionView } from "../../src/interaction/state.ts";
import { storyView } from "../../src/story/runtime.ts";
import { knownBy } from "../../src/story/ledger.ts";

export function evolutionBase(town) {
  const e=town.start(19);
  // Same known seed used by the official crisis integration tests. These
  // are offers: they do not directly add the result or revise the persona.
  for(let day=1;day<=18;day++){
    e.advanceVirtual(DAY_MS);
    if(day===4)directPower(e,"funds-4",{operations:[{op:"resource",actor:"lead",key:"cny",delta:205}]});
    for(const key of ({6:["teacher","family"],8:["lesson"],9:["reading"],10:["friend"],14:["reading"],17:["lesson"]}[day]??[])) {
      const id=key+"-"+day;
      directPower(e,id,supportPlan(key,e.nowMs,id));
    }
  }
  return e.snapshot();
}

export function makeProposal(e) {
  const s=interactionView(e), observed=knownBy(storyView(e),"lead",e.nowMs);
  const evidence=["study-help","study-tutor-return"].map(tag=>{
    const seen=observed.find(x=>x.tag===tag);
    assert.ok(seen,"没有实际结算的本人经历："+tag);
    const memory=s.memories.lead.find(m=>m.source==="claim"&&m.original===seen.id);
    assert.ok(memory);
    return {kind:"perceived-event",ref:memory.ref};
  });
  return {
    schema_version:demo.schema_version,actor_id:"lead",timeline_id:s.timeline,
    expected_persona_revision:1,proposed_at_virtual_ms:e.nowMs,
    reason:"研究分支：实际参加了两次分开的辅导。只检验作者示例中对可靠帮助的局部信念改变。",
    evidence,operations:demo.operations,
  };
}

export function evolve(e) {
  const proposal=makeProposal(e);
  command(e,PERSONA_REVIEW,{op:"submit",id:"study-help-review",proposal});
  command(e,PERSONA_REVIEW,{op:"approve",id:"study-help-review",
    reason:"同一虚构时间线两项不同的亲历均已落地。实验只采用原作者示例中 help-burden 的内容，作为条件操纵。"});
  return proposal;
}
