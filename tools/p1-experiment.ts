import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { castIds } from "../src/content/town/cast.ts";
import { townStart, townStats } from "../src/content/town/simulation.ts";
import { crisisIds } from "../src/content/town/stories.ts";
import type { Person } from "../src/life/types.ts";
import { recordRun } from "./ci-evidence.ts";
import { matrix, plan, rounded, split, type Observation } from "./town-acceptance.ts";

const town=officialTown();
function observe({engine,story,interaction}:Observation) {
  const all={...story.active,...story.archive};
  const people=Object.fromEntries(castIds.map(actor=>{
    const current=engine.attribute("life.person."+actor) as Person;
    const initial=town.config.life.actors[actor]!;
    assert.ok(Object.values(current.resources).every(value=>Number.isFinite(value)&&value>=0),actor);
    const changes:Record<string,{before:number;after:number}>={};
    for(const [name,value] of Object.entries(current.traits)){
      assert.ok(Number.isFinite(value)&&value>=0&&value<=100,actor+" "+name);
      const before=initial.traits[name]!;
      if(before!==value)changes[name]={before,after:rounded(value)};
    }
    const goals=Object.values(all).filter(chain=>chain.definition.startsWith("intention-"+actor+"-"));
    const growth=story.facts.filter(f=>f.tag==="practice-change"&&f.actors.includes(actor));
    return [actor,{
      place:current.place,cny:current.resources.cny,development:current.development??null,
      traitsChanged:changes,growthFacts:growth.length,
      goals:{active:goals.filter(g=>Object.hasOwn(story.active,g.id)).length,
        history:goals.map(({id,definition,status,latest})=>({id,definition,status,latest}))}
    }];
  }));
  const crises=Object.fromEntries(crisisIds.map(id=>{
    const chain=all[id];
    assert.ok(chain,"缺少危机："+id);
    const facts=story.facts.filter(f=>f.chain===id).map(({id,tag,at,causes})=>({id,tag,at,causes}));
    return [id,{status:chain.status,node:chain.node,facts}];
  }));
  const goals=story.facts.filter(f=>f.tag.startsWith("intention-"));
  const goalFactCounts:Record<string,number>={};
  for(const {tag} of goals)goalFactCounts[tag]=(goalFactCounts[tag]??0)+1;
  const activeStories=Object.keys(story.active).length;
  assert.ok(activeStories<=story.limits.active);
  return {people,crises,goalFactCounts,goalsWithEvidence:goals.filter(f=>f.causes.length>0).length,
    diaries:Object.values(interaction.pages).filter(p=>p.result).length,
    activeStories,storyLimit:story.limits.active,facts:story.facts.length,life:townStats(engine),
    distanceEvidence:story.facts.filter(f=>f.tag==="friend-distance-kept").map(f=>f.id)};
}

const scenarios=[
  {mode:"baseline",seed:19,plan:{gifts:{},offers:{}}},
  {mode:"full",seed:19,plan},
  {mode:"distance",seed:19,plan,parkClosedDay:2,skip:"friend"},
  {mode:"peers",seed:19,plan,skip:"teacher"},
  {mode:"full",seed:83,plan}
] as const;
const runs=scenarios.map(input=>({...input,edition:"p1" as const}));
await recordRun("p1",{ruleset:town.registry.id,start:townStart.startMs,days:90,model:"程序日记，无外部请求",runs,split},async()=>{
  const result=await matrix(town,runs,observe);
  for(const run of result.runs){
    const end=run.checkpoints.at(-1)!;
    assert.ok(end.goalsWithEvidence>0,run.mode);
    if(run.mode==="distance"){
      assert.equal(end.life.friendTalks,0);
      assert.ok(end.distanceEvidence.length);
    }
  }
  return result;
});
