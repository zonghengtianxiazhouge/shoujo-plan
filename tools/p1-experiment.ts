import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import type { Support } from "../src/content/town/interventions.ts";
import { townEnding, townStart, townStats } from "../src/content/town/simulation.ts";
import { crisisIds } from "../src/content/town/stories.ts";
import { directPower, outcome } from "../src/divine/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import type { Person } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

type Scenario = "baseline" | "full" | "distance" | "peers";
const plans: Record<number, Support[]> = {6:["teacher","family"],8:["lesson"],9:["reading"],10:["friend"],
  14:["reading"],17:["lesson"],19:["friend"],22:["teacher"],27:["reading"]};
const gifts: Record<number, number> = {4:205,29:100};
const scenarios: {scenario:Scenario;seed:number}[] = [
  {scenario:"baseline",seed:19},{scenario:"full",seed:19},{scenario:"distance",seed:19},
  {scenario:"peers",seed:19},{scenario:"full",seed:83},
];
const digest = (value:unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const rounded = (n:number) => Math.round(n*100)/100;
const def = officialTown();

async function simulate(scenario:Scenario,seed:number,split=false) {
  let engine=def.start(seed), session=bindMioSession(engine,def), peak=engine.pendingEventCount;
  const interventions:string[]=[], checkpoints:unknown[]=[];
  try {
    for(let day=1;day<=90;day++) {
      if(!engine.ended) {
        if(split) {
          engine.advanceVirtual(7*DAY_MS/24);
          if(day===17) {
            const saved=writeManualSave(engine.snapshot());
            session.close();engine=def.restore(readManualSave(saved));session=bindMioSession(engine,def);
          }
          engine.advanceVirtual(17*DAY_MS/24);
        } else engine.advanceVirtual(DAY_MS);
        if(!engine.ended && scenario!=="baseline") {
          if(scenario==="distance" && day===2) directPower(engine,"park-maintenance",{
            operations:[{op:"environment",place:"park",closed:true}],
          });
          if(gifts[day]) {
            const id="p1-gift-"+day;
            directPower(engine,id,{operations:[{op:"resource",actor:"lead",key:"cny",delta:gifts[day]!}]});
            interventions.push(id);
          }
          for(const support of plans[day]??[]) {
            if(scenario==="distance" && support==="friend" || scenario==="peers" && support==="teacher") continue;
            const id="p1-"+support+"-"+day;
            directPower(engine,id,supportPlan(support,engine.nowMs,id));
            interventions.push(id);
          }
        }
        if(!engine.ended) {engine.advanceVirtual(0);await session.drain();session.idle();}
      }
      peak=Math.max(peak,engine.pendingEventCount);
      if(day===7 || day===30 || day===90) {
        const story=storyView(engine), interaction=interactionView(engine), ending=townEnding(engine);
        const all={...story.active,...story.archive};
        const people=Object.fromEntries(Object.keys(def.config.life.actors).map(actor=>{
          const p=engine.attribute("life.person."+actor) as Person;
          assert.ok(Object.values(p.resources).every(n=>n>=0 && Number.isFinite(n)));
          assert.ok(Object.values(p.traits).every(n=>n>=0 && n<=100 && Number.isFinite(n)));
          const goals=Object.values(all).filter(chain=>chain.definition.startsWith("intention-"+actor+"-"));
          const growth=story.facts.filter(f=>f.tag==="practice-change" && f.actors.includes(actor));
          return [actor,{place:p.place,cny:p.resources.cny,development:p.development??null,
            traitsChanged:Object.fromEntries(Object.entries(p.traits).filter(([key,n])=>n!==def.config.life.actors[actor]!.traits[key])
              .map(([key,n])=>[key,{before:def.config.life.actors[actor]!.traits[key],after:rounded(n)}])),
            goals:{active:goals.filter(g=>Object.hasOwn(story.active,g.id)).length,
              history:goals.map(g=>({id:g.id,definition:g.definition,status:g.status,latest:g.latest}))},
            growthFacts:growth.length}];
        }));
        const goalFacts=story.facts.filter(f=>f.tag.startsWith("intention-"));
        const types=goalFacts.reduce<Record<string,number>>((n,f)=>({...n,[f.tag]:(n[f.tag]??0)+1}),{});
        assert.ok(peak<150,"new daily goals must not create an unbounded timer queue");
        checkpoints.push({targetDay:day,actualDay:rounded((engine.nowMs-townStart.startMs)/DAY_MS),ending:ending?.kind??null,
          endingDay:ending?rounded((ending.at-townStart.startMs)/DAY_MS):null,
          crises:Object.fromEntries(crisisIds.map(id=>[id,{status:all[id]?.status,node:all[id]?.node,
            facts:story.facts.filter(f=>f.chain===id).map(f=>({id:f.id,tag:f.tag,at:f.at,causes:f.causes}))}])),
          people,goalFactCounts:types,goalsWithEvidence:goalFacts.filter(f=>f.causes.length>0).length,
          diaries:Object.values(interaction.pages).filter(p=>p.result).length,
          activeStories:Object.keys(story.active).length,storyLimit:story.limits.active,
          facts:story.facts.length,history:engine.historySize,peakQueue:peak,pending:engine.pendingEventCount,
          life:townStats(engine),interventions:Object.fromEntries(interventions.map(id=>[id,outcome(engine,id)]))});
      }
    }
    const snapshot=engine.snapshot();
    assert.deepEqual(def.restore(readManualSave(writeManualSave(snapshot))).snapshot(),snapshot);
    const ending=townEnding(engine);
    if(scenario==="baseline") assert.equal(ending?.kind,"bad");
    if(scenario==="full" || scenario==="distance") assert.equal(ending?.kind,"good");
    if(scenario==="distance") {
      assert.equal(townStats(engine).friendTalks,0);
      assert.ok(storyView(engine).facts.some(f=>f.tag==="friend-distance-kept"));
    }
    return {scenario,seed,split,checkpoints,worldSha256:digest(snapshot),restoreEqual:true};
  } finally {session.close();}
}

await mkdir("dist/p1-evidence",{recursive:true});
const runs=[];
for(const {scenario,seed} of scenarios) {
  const run=await simulate(scenario,seed);
  runs.push(run);
  console.log(scenario,seed,"world",run.worldSha256);
}
const replay=await simulate("full",19,true);
assert.equal(replay.worldSha256,runs.find(r=>r.scenario==="full" && r.seed===19)!.worldSha256,
  "continuous, split advancement and mid-run manual restore must produce the identical world");
await writeFile("dist/p1-evidence/simulation.json",JSON.stringify({
  ruleset:def.registry.id,baseCommit:"ed24c20efaa7361500a4e282b2a61f54e601ed9b",
  model:"deterministic interaction/wish adapters; these scenario runs do not call a provider",
  plans,gifts,runs,replay:{seed:19,scenario:"full",splitHours:[7,17],restoreDay:17,equal:true,worldSha256:replay.worldSha256},
},null,2)+"\n");
console.log("P1: 90-day goals, crisis routes, trait evidence, bounded queues and exact split/restore replay passed.");
