import assert from "node:assert/strict";
import { officialTown } from "../../src/app/town-session.ts";
import { supportPlan } from "../../src/content/town/interventions.ts";
import { townStats } from "../../src/content/town/simulation.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { directPower } from "../../src/divine/runtime.ts";
import { storyView } from "../../src/story/runtime.ts";

/** Reproduce a real NPC appointment without editing simulated facts. */
export function workTableFixture(){
  const town=officialTown(), e=town.start(83);
  let prior=e.snapshot();
  // Same legitimate conditions as the existing official campus-crisis regression.
  for(let day=1; day<=19;day++){
    prior=e.snapshot();
    e.advanceVirtual(DAY_MS);
    if(storyView(e).facts.some(f=>f.tag==="work-split-signed"))break;
    if(day===4)directPower(e,"funds-4",{operations:[{op:"resource",actor:"lead",key:"cny",delta:205}]});
    if(day>=6 && day<=11 && townStats(e).teacherAt===null){
      const id="teacher-"+day;directPower(e,id,supportPlan("teacher",e.nowMs,id));
    }
  }
  const f=storyView(e).facts.find(f=>f.tag==="work-split-signed");
  assert.ok(f && f.actors.includes("lead") && f.actors.includes("rina") && f.place==="classroom");
  const run=town.restore(prior), floor=run.nowMs;
  run.advanceVirtual(f.at-60_000-run.nowMs);
  return {town,run,fact:f,floor};
}
