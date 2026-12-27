import assert from "node:assert/strict";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { writeManualSave } from "../../src/storage/schemas.ts";
import type { officialTown } from "../../src/app/town-session.ts";
import { supportPlan } from "../../src/content/town/interventions.ts";
import type { Support } from "../../src/content/town/interventions.ts";
import { townEnding } from "../../src/content/town/simulation.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import type { EngineSnapshot } from "../../src/core/world.ts";
import { directPower } from "../../src/divine/runtime.ts";

export function withoutTownEvent(snapshot:EngineSnapshot, id:string):EngineSnapshot {
  return {...snapshot,world:{...snapshot.world,events:snapshot.world.events.filter(event=>event.id!==id)}};
}

export function brokenTownSaves(snapshot:EngineSnapshot) {
  const brokenDay=structuredClone(snapshot);
  const state=brokenDay.world.attributes["town.life"] as Record<string,unknown>;
  state.day="不是每日记录";
  return [
    { snapshot:withoutTownEvent(snapshot,"town.review"), message:"缺少下次每日危机结算" },
    { snapshot:brokenDay, message:"小镇每日记录格式不正确" },
  ];
}

export function townAfterGoodEnd(town:ReturnType<typeof officialTown>) {
  const world=town.start(19);
  const plans:Record<number,Support[]>={6:["teacher","family"],8:["lesson"],9:["reading"],
    14:["reading"],17:["lesson"],22:["teacher"],27:["reading"]};
  for(let day=1;day<=50&&!townEnding(world);day++){
    world.advanceVirtual(DAY_MS);
    for(const kind of plans[day]??[]) {
      const key=kind+"-"+day;
      directPower(world,key,supportPlan(kind,world.nowMs,key));
    }
    if(day===4||day===29)
      directPower(world,"gift-"+day,{operations:[{op:"resource",actor:"lead",key:"cny",delta:day===4?205:100}]});
  }
  assert.equal(townEnding(world)?.kind,"good");
  return world;
}

// Build the fixture with today's rules, including an actual conversation and
// settled local pages. Do not migrate an exported pre-release world in tests.
export async function townDayEight(town:ReturnType<typeof officialTown>){
  const e=town.start(19),session=bindMioSession(e,town);
  try{
    await session.advance(55*60_000);
    await session.say("还记得今天的晚霞吗？");
    await session.advance(8*DAY_MS);
    return writeManualSave(e.snapshot());
  }finally{session.close();}
}
