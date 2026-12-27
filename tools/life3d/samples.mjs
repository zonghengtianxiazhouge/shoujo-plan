import assert from "node:assert/strict";
import { officialTown } from "../../src/app/town-session.ts";
import { MINUTE } from "../../src/life/types.ts";
import { observeWorld } from "../../src/observation/adapter.ts";
import { writeManualSave } from "../../src/storage/schemas.ts";

// Locate events on a fresh, unmodified timeline. Don't import archived
// samples, depend on a legacy timetable or force the actor into a scene.
export function sceneSamples(...wanted){
  const t=officialTown(),e=t.start(),missing=new Set(wanted),samples={};
  for(let i=0;missing.size&&i<=3*1440;i++){
    const view=observeWorld(e,t.config.life),moment=view.town;
    const action=moment.action?.id;
    const lesson=moment.location==="classroom"&&["morning-class","afternoon-class"].includes(action);
    const key=lesson&&moment.concurrent.some(c=>c.id==="drink")?"classDrink":action;
    if(missing.has(key)){
      const j=moment.journey;
      const site=j?j.labels[j.leg]+" → "+j.labels[j.leg+1]:view.place;
      e.setPaused(true);
      samples[key]={file:writeManualSave(e.snapshot()),site,action,activity:view.people[0].activity};
      e.setPaused(false);
      missing.delete(key);
    }
    if(missing.size)e.advanceVirtual(MINUTE);
  }
  assert.deepEqual([...missing],[],"当前模拟未产生检片所需的公开行动");
  return samples;
}
