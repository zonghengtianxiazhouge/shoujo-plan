import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { castIds } from "../src/content/town/cast.ts";
import { firstEvening } from "../src/content/town/first-contact.ts";
import { townStats } from "../src/content/town/simulation.ts";
import { crisisIds } from "../src/content/town/stories.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { MARKET, stockUnits } from "../src/life/economy.ts";
import type { Person, Stock } from "../src/life/types.ts";
import { writeRuntimeCache } from "../src/storage/schemas.ts";
import { scripts } from "../tests/fixtures/first-meeting.ts";
import { recordRun } from "./ci-evidence.ts";
import { campaign, finishDay, matrix, plan, readBack, rounded, split, type Observation, type Plan } from "./town-acceptance.ts";

const town=officialTown();
const inputs={
  baseline:{gifts:{},offers:{}},
  moderate:{gifts:{4:105},offers:{7:["teacher"],12:["budget"]}},
  full:plan
} satisfies Record<string,Plan>;

function tally(counts:Record<string,number>,name:string,delta=1) {
  counts[name]=(counts[name]??0)+delta;
  return counts[name];
}

function accounts(engine:SimulationEngine) {
  const state=engine.snapshot(),stock:Record<string,number>={};
  type Account={cny:number;places:Set<string>;actions:Record<string,number>;flow:Record<string,number>;attendance:Record<string,number>};
  const people=Object.fromEntries(castIds.map((id):[string,Account]=>[id,{
    cny:town.config.life.actors[id]!.resources.cny!, places:new Set<string>(),
    actions:{},flow:{},attendance:{}
  }]));
  for(const row of state.journal){
    const item=row.payload;
    if(row.kind!=="note"||!item||typeof item!=="object"||Array.isArray(item))continue;
    const actor=people[String(item.actor)];
    if(row.id==="life.stock"){
      const actual=tally(stock,String(item.id),Number(item.units));
      assert.equal(actual,item.balance,String(item.id));
    }
    if(row.id==="life.action"&&item.phase==="complete"){
      assert.ok(actor);
      tally(actor.actions,String(item.action));
      actor.places.add(String(item.place));
    }
    if(row.id==="life.resource"&&item.resource==="cny"){
      assert.ok(actor);
      actor.cny+=Number(item.delta);
      assert.equal(actor.cny,item.balance,String(item.actor));
      tally(actor.flow,String(item.source),Number(item.delta));
    }
    if(row.id==="life.schedule"&&["morning-class","afternoon-class"].includes(String(item.id))){
      assert.ok(actor);
      tally(actor.attendance,String(item.result));
    }
  }
  const market=engine.attribute(MARKET) as Stock;
  for(const id of new Set([...Object.keys(stock),...Object.keys(market)]))
    assert.equal(stock[id]??0,stockUnits(market[id]??[]),id);
  const balances=Object.fromEntries(castIds.map(id=>{
    const p=engine.attribute("life.person."+id) as Person;
    const account=people[id]!;
    assert.equal(p.resources.cny,account.cny,id);
    assert.ok(Object.values(p.resources).every(value=>Number.isFinite(value)&&value>=0),id);
    return [id,{...account,places:[...account.places],knowledge:rounded(p.attributes.knowledge!),
      hope:rounded(p.attributes.hope!),lasting:rounded(p.mood.lasting.ease!),conditioning:rounded(p.attributes.conditioning!)}];
  }));
  return {accounts:balances,stock,bytes:Buffer.byteLength(writeRuntimeCache({snapshot:state,checkpointWallMs:0})),
    candidateRejections:state.journal.filter(row=>row.id==="story.draft-rejected").length};
}

function observe({engine,interaction,story}:Observation) {
  const stats=townStats(engine);
  const leadPages=Object.values(interaction.pages).filter(page=>page.actor==="lead");
  const pending=Object.values(interaction.jobs).filter(job=>["running","waiting","ready","failed"].includes(job.status));
  assert.ok(pending.length<=8);
  const majorFacts:Record<string,number>={};
  for(const {tag} of story.facts)if(["friend-distance-kept","friend-heard","mutual-confidence-established",
      "school-lag","budget-tight","mio-bad","mio-good"].includes(tag))tally(majorFacts,tag);
  return {
    ...accounts(engine),
    paths:{teacher:stats.teacherAt!==null,tutoring:stats.tutorAt!==null,family:stats.familyAt!==null,
      budgeting:stats.budgetingAt!==null,friendTalks:stats.friendTalks,noteExchanges:stats.noteExchanges},
    conflicts:stats.incidents,strain:rounded(stats.hardship),meals:stats.meals,
    generated:story.generated,relationships:story.relationships,majorFacts,
    crises:Object.fromEntries(crisisIds.map(id=>[id,story.archive[id]?.status??story.active[id]?.status])),
    diaries:leadPages.filter(page=>page.result?.mode==="mock").length,missedDiaries:leadPages.filter(page=>!page.result).length,
    memories:Object.fromEntries(Object.entries(interaction.memories).map(([id,entries])=>[id,entries.length])),
    proactive:Object.values(interaction.turns).filter(turn=>turn.actor==="lead"&&turn.input===null&&turn.reply).length
  };
}

const settings={ruleset:town.registry.id,start:firstEvening,days:90,opening:scripts.H1,
  model:"初遇替身；离线程序日记；第四日已解锁神谕时采用离线神谕，否则用赐予"};
if(process.argv.includes("--distance")){
  const spec={edition:"town",mode:"distance",seed:19,plan,parkClosedDay:2,skip:"friend"} as const;
  await recordRun("distance",{...settings,spec},async()=>{
    const {snapshot,report}=await campaign(town,spec,observe);
    const end=report.checkpoints.at(-1)!;
    assert.equal(end.paths.friendTalks,0);
    assert.equal(end.majorFacts["friend-distance-kept"],1);
    assert.equal(end.ending,"good");
    const session=bindMioSession(readBack(town,snapshot),town);
    try{
      session.engine.advanceVirtual(DAY_MS);
      assert.equal(session.engine.nowMs,snapshot.world.nowMs+DAY_MS);
      assert.equal((await finishDay(session)).days,91);
      return {...report,continuedToDay:91};
    }finally{session.close();}
  });
}else{
  const modes=["baseline","moderate","full"] as const;
  const runs=modes.flatMap(mode=>[19,83,20261206].map(seed=>({mode,seed,edition:"town" as const,plan:inputs[mode]})));
  await recordRun("town",{...settings,runs,split},()=>matrix(town,runs,observe));
}
