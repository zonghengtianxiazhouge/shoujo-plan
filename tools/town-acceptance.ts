import assert from "node:assert/strict";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { castIds } from "../src/content/town/cast.ts";
import { supportActions, supportPlan, type Support } from "../src/content/town/interventions.ts";
import { directPower, divineView, outcome } from "../src/divine/runtime.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import type { Fact, Person } from "../src/life/types.ts";
import type { StoryState } from "../src/story/types.ts";

export type Intervention = {id:string;amount:number;before:number;after:number;source:"wish"|"direct"} | {id:string;support:Support};
const balance=(e:SimulationEngine)=>(e.attribute("life.person.lead") as Person).resources.cny!;

// Match both the balance and its own journal entry before she can spend it.
export async function gift(e:SimulationEngine,id:string,amount:number,preferOracle?:(text:string)=>Promise<{status:string}>) {
  // An early grant can precede the oracle. Pick a permitted input before
  // submitting; an unsuccessful wish must never be retried as a direct grant.
  const {powers}=divineView(e);
  assert.ok(powers.includes("resource"),id+" requires gift power");
  assert.equal(outcome(e,id),"unknown",id);
  const submit=powers.includes("oracle")?preferOracle:undefined;
  const before=balance(e),cursor=e.historySize;
  if(submit)assert.equal((await submit("给澪 "+amount+" 元")).status,"applied",id);
  else directPower(e,id,{operations:[{op:"gift",actor:"lead",key:"cny",quantity:amount}]});
  assert.equal(outcome(e,id),"applied",id);
  const after=balance(e);
  assert.equal(after,before+amount,id);
  const credits=e.historyTail(e.historySize-cursor).filter(row=>row.id==="life.resource").map(row=>row.payload)
    .filter(p=>p&&typeof p==="object"&&!Array.isArray(p)&&p.source==="divine-resource"&&p.actor==="lead"&&p.resource==="cny");
  assert.equal(credits.length,1,id);
  assert.partialDeepStrictEqual(credits[0],{delta:amount,balance:after},id);
  const {source,at}=divineView(e).receipts[id]!;
  assert.equal(source,submit?"wish":"direct",id);
  assert.equal(at,e.nowMs,id);
  return {id,amount,before,after,source};
}

export function invite(e:SimulationEngine,id:string,support:Support) {
  const receipt=directPower(e,id,supportPlan(support,e.nowMs,id));
  assert.deepEqual(receipt.chains,["divine."+id]);
  assert.equal(outcome(e,id),"pending",id);
  return {id,support};
}

// A failed request alone is not a refusal. Follow the same invitation through
// its actual decision, attendance and settlement, or its documented rejection.
export function interventions(e:SimulationEngine,story:StoryState,items:Intervention[],final:boolean) {
  const receipts=divineView(e).receipts;
  return Object.fromEntries(items.map(item=>{
    const {id}=item,result=outcome(e,id);
    if("amount" in item){
      assert.equal(result,"applied",id);
      assert.equal(receipts[id]?.source,item.source,id);
      return [id,{...item,result}];
    }
    const key="divine."+id;
    assert.deepEqual(receipts[id]?.chains,[key],id);
    const events=story.facts.filter(f=>f.chain===key);
    const accepted=events.find(f=>f.tag==="divine-offer-accepted");
    const declined=events.find(f=>f.tag==="divine-offer-declined");
    const done=events.find(f=>f.tag==="divine-activity-completed");
    const missed=events.find(f=>f.tag==="divine-activity-missed");
    const chain=story.archive[key];
    if(result==="pending"){
      assert.ok(!final&&story.active[key]&&story.active[key]!.deadline>e.nowMs,id);
    }else if(result==="fulfilled"){
      const start=events.find(f=>f.tag==="appointment-started"),expected=supportActions[item.support];
      assert.ok(accepted&&!declined&&!missed&&start&&done&&accepted.at<=start.at&&start.at<done.at,id);
      assert.equal(chain?.status,"completed",id);
      assert.deepEqual(start.data,{action:expected.action},id);
      assert.deepEqual(start.actors,expected.actors,id);
      assert.equal(start.place,expected.place,id);
      assert.ok(done.causes.some(c=>c.id===accepted.id),id);
      const completions=e.historyBetween(start.at,done.at,new Set(["life.action"])).map(row=>row.payload as Fact)
        .filter(f=>f.origin===key&&f.phase==="complete"&&f.action===expected.action&&f.place===expected.place);
      assert.deepEqual(completions.map(f=>f.actor).sort(),[...expected.actors].sort(),id);
    }else{
      assert.equal(result,"failed",id);
      assert.ok(chain?.status==="failed"&&!done&&chain.decision.reasons.length,id);
      if(declined)assert.ok(!accepted&&!missed&&chain.decision.result==="decline",id);
      else assert.ok(accepted&&missed&&accepted.at<=missed.at&&chain.decision.result==="blocked"&&
        missed.causes.some(c=>c.id===accepted.id),id);
    }
    return [id,{...item,result,decision:chain?.decision,facts:events.map(f=>({id:f.id,at:f.at,tag:f.tag}))}];
  }));
}

// Count only crossed midnights, not requested days after an early stop.
export function settledDays(now:number,state:InteractionState,story:StoryState,local=true) {
  const first=Math.floor(state.since/DAY_MS),count=Math.floor(now/DAY_MS)-first;
  assert.equal(story.reports.length,count,"missing day-end report");
  assert.equal(Object.keys(state.pages).length,count*castIds.length,"missing diary opportunities");
  for(let i=0;i<count;i++){
    const day=first+i;
    assert.equal(story.reports[i]!.day,day);
    for(const actor of castIds){
      const key="d-"+actor+"-"+day,page=state.pages[key],job=state.jobs[key];
      assert.ok(page&&page.actor===actor&&page.day===day&&page.frame.evidence.length<=8,key);
      assert.ok(job&&job.task==="daily"&&job.actor===actor&&job.owner===key&&job.created===(day+1)*DAY_MS,key);
      assert.equal(job.status,"done",key+" "+job.error);
      assert.ok(page.result&&page.result.diary.trim(),key);
      if(local)assert.equal(page.result.mode,"mock",key);
    }
  }
  return count;
}
