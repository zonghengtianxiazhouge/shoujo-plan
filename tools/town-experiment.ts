import {opening} from "./current-opening.ts";
import {firstEvening} from "../src/content/town/first-contact.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower, outcome } from "../src/divine/runtime.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import type { Support } from "../src/content/town/interventions.ts";
import { townEnding, townStats } from "../src/content/town/simulation.ts";
import { crisisIds } from "../src/content/town/stories.ts";
import { MARKET, stockUnits } from "../src/life/economy.ts";
import type { Person, Stock } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { readManualSave, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";

const seeds=[19,83,20261206], def=officialTown();
const round=(n:number)=>Math.round(n*100)/100;
const histories = {
  baseline: { gifts:{}, plans:{} },
  moderate: {gifts:{4:105},plans:{7:["teacher"],12:["budget"]}},
  full: {gifts:{4:205,29:100},plans:{6:["teacher","family"],8:["lesson"],9:["reading"],10:["friend"],14:["reading"],
    17:["lesson"],19:["friend"],22:["teacher"],27:["reading"]}},
} satisfies Record<string,{gifts:Record<number,number>;plans:Record<number,Support[]>}>;
type Scenario = keyof typeof histories;
const modes = Object.keys(histories) as Scenario[];

async function experiment(mode:Scenario,seed:number,replay=false,keepDistance=false) {
  const spec = histories[mode] as {gifts:Record<number,number>;plans:Record<number,Support[]>};
  let {engine:e}=await opening(def,seed);
  let session=bindMioSession(e,def), peak=0;

  const recorded:string[]=[];
  const checkpoints=[];
  const duration=[0,0,0];
  try {
    for(let day=1;day<=90;day++){
      const t0=performance.now();
      if(!e.ended){
        if(replay){
          e.advanceVirtual(7*60*60*1000);
          if(day===17){
            const file=writeManualSave(e.snapshot());
            session.close();
            e=def.restore(readManualSave(file));
            session=bindMioSession(e,def);
          }
          e.advanceVirtual(17*60*60*1000);
        }else e.advanceVirtual(DAY_MS);
        if(!e.ended){
          if(keepDistance && day===2) sendLifeInput(e,{type:"environment",place:"park",closed:true});
          if(spec.gifts[day]){
            const id="gift-"+day;
            if(day===4){
              const r=await session.submit(id,"给澪 "+spec.gifts[day]+" 元");
              assert.equal(r.status,"applied");
            }else directPower(e,id,{operations:[{op:"gift",actor:"lead",key:"cny",quantity:spec.gifts[day]!}]});
            recorded.push(id);
          }
          for(const plan of spec.plans[day]??[]){
            if(keepDistance && plan==="friend") continue;
            const id=plan+"-"+day;
            directPower(e,id,supportPlan(plan,e.nowMs,id));
            recorded.push(id);
          }
          e.advanceVirtual(0);
          await session.drain();
          session.idle();
        }
      }
      peak=Math.max(peak,e.pendingEventCount);
      const window=Math.floor((day-1)/30);
      duration[window]=duration[window]!+performance.now()-t0;
      if(day===30||day===90) {
        const now=e.nowMs, state=e.snapshot(), story=storyView(e), interaction=interactionView(e), town=townStats(e);
        const actions:Record<string,Record<string,number>>={}, flows:Record<string,Record<string,number>>={},
          attendance:Record<string,Record<string,number>>={}, places:Record<string,Set<string>>={};
        const ledger:Record<string,number>={}, store:Record<string,number>={};
        for(const [id,p] of Object.entries(def.config.life.actors))ledger[id]=p.resources.cny!;
        for(const row of state.journal){
          if(row.kind!=="note"||!row.payload||typeof row.payload!=="object"||Array.isArray(row.payload))continue;
          const f=row.payload;
          if(row.id==="life.action"&&f.phase==="complete"){
            const actor=String(f.actor), detail=actions[actor]??={};
            detail[String(f.action)]=(detail[String(f.action)]??0)+1;
            (places[actor]??=new Set()).add(String(f.place));
          }
          if(row.id==="life.resource"&&f.resource==="cny"){
            const actor=String(f.actor), detail=flows[actor]??={};
            const source=String(f.source);
            ledger[actor]=(ledger[actor]??0)+Number(f.delta);
            assert.equal(ledger[actor],f.balance);
            detail[source]=(detail[source]??0)+Number(f.delta);
          }
          if(row.id==="life.stock"){
            const id=String(f.id); store[id]=(store[id]??0)+Number(f.units);
            assert.equal(store[id],f.balance);
          }
          if(row.id==="life.schedule"&&["morning-class","afternoon-class"].includes(String(f.id))){
            const actor=String(f.actor), detail=attendance[actor]??={}; const result=String(f.result);
            detail[result]=(detail[result]??0)+1;
          }
        }
        const accounts=Object.fromEntries(Object.keys(def.config.life.actors).map(actor=>{
          const p=e.attribute("life.person."+actor) as Person;
          assert.equal(p.resources.cny,ledger[actor]);
          assert.ok(Object.values(p.resources).every(v=>v>=0));
          return [actor,{cny:p.resources.cny, knowledge:round(p.attributes.knowledge!),hope:round(p.attributes.hope!),
            lasting:round(p.mood.lasting.ease!), conditioning:round(p.attributes.conditioning!),flow:flows[actor],
            places:[...(places[actor]??[])], actions:actions[actor], attendance:attendance[actor]}];
        }));
        for(const [id,lots] of Object.entries(e.attribute(MARKET) as Stock)) assert.equal(store[id]??0,stockUnits(lots));
        const pages=Object.values(interaction.pages), ended=townEnding(e);
        assert.ok(pages.every(p=>p.frame.evidence.length<=8 && (p.day+1)*DAY_MS<=now));
        assert.equal(pages.filter(x=>x.day>Math.floor(firstEvening/DAY_MS)).length%4,0);
        assert.ok(Object.values(interaction.jobs).filter(x=>["running","waiting","ready","failed"].includes(x.status)).length<=8);
        assert.ok(peak<100);
        checkpoints.push({targetDays:day,actualDays:round((now-firstEvening)/DAY_MS), peak,pending:e.pendingEventCount,
          actionEntries:state.journal.length,bytes:Buffer.byteLength(writeRuntimeCache({snapshot:state,checkpointWallMs:0})),
          ending:ended?.kind??null, endingDay:ended?round((ended.at-firstEvening)/DAY_MS):null,
          paths:{teacher:town.teacherAt!==null,tutoring:town.tutorAt!==null,family:town.familyAt!==null,budgeting:town.budgetingAt!==null,
            friendTalks:town.friendTalks,noteExchanges:town.noteExchanges}, conflicts:town.incidents,strain:round(town.hardship),meals:town.meals,
          generated:story.generated,candidateRejections:state.journal.filter(f=>f.id==="story.draft-rejected").length, relationships:story.relationships,
          crises:Object.fromEntries(crisisIds.map(id=>[id,story.archive[id]?.status??"active"])),
          majorFacts:story.facts.filter(f=>["friend-distance-kept","friend-heard","mutual-confidence-established","school-lag","budget-tight","mio-bad","mio-good"].includes(f.tag))
            .reduce<Record<string,number>>((n,f)=>({...n,[f.tag]:(n[f.tag]??0)+1}),{}),
          diaries:pages.filter(p=>p.actor==="lead"&&p.result?.mode==="mock").length,
          missedDiaries:pages.filter(p=>p.actor==="lead"&&!p.result).length,
          memories:Object.fromEntries(Object.entries(interaction.memories).map(([id,ms])=>[id,ms.length])),
          proactive:Object.values(interaction.turns).filter(turn=>turn.actor==="lead"&&turn.input===null&&turn.reply).length,
          accounts,interventions:Object.fromEntries(recorded.map(id=>[id,outcome(e,id)]))});
      }
    }
    const snap=e.snapshot();
    const restored=def.restore(snap);
    assert.deepEqual(restored.snapshot(),snap);
    return {mode,seed,checkpoints,msPer30:duration.map(round),snap};
  } finally { session.close(); }
}

await mkdir("dist/p6-evidence",{recursive:true});
if(process.argv.includes("--distance")){
  const {snap,...result}=await experiment("full",19,false,true);
  const final=result.checkpoints[1]!;
  assert.equal(final.paths.friendTalks,0);
  assert.equal(final.majorFacts["friend-distance-kept"],1);
  assert.equal(final.ending,"good");
  const e=def.restore(snap);
  const before=e.nowMs;
  e.advanceVirtual(DAY_MS);
  assert.equal(e.nowMs,before+DAY_MS);
  await writeFile("dist/p6-evidence/keep-distance.json",JSON.stringify(result,null,2)+"\n");
  console.log("保持距离：",final.endingDay,"日 GOOD END；没有千夏谈话，继续到第 91 日。");
} else {
  const runs=[];
  for(const mode of modes)for(const seed of seeds){
    const {snap:_snapshot,...r}=await experiment(mode,seed);
    runs.push(r);
    console.log(mode,seed,r.checkpoints.map(p=>[p.targetDays,p.actualDays,p.ending,p.endingDay,p.meals,p.pending,p.diaries]),r.msPer30);
  }
  const standard=await experiment("full",19);
  const segmentation=await experiment("full",19,true);
  assert.deepEqual(segmentation.snap,standard.snap);
  await writeFile("dist/p6-evidence/simulation.json",JSON.stringify({ ruleset:def.registry.id, seedInitialTime:firstEvening,
    model:"deterministic interaction/wish ports", histories, runs,
    replay:{ mode:"full",seed:19,restoreDay:17,splitHours:[7,17],equivalent:true} },null,2)+"\n");
}
