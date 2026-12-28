import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import { budgetLedger } from "../../src/adapters/r-series-budget-ledger.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { DAY_MS,nextVirtualMidnight } from "../../src/core/clock.ts";
import { json } from "../../src/core/json.ts";
import { reflectionNote,reflectionSkipNote } from "../../src/interaction/reflection.ts";
import type { ReflectionOption } from "../../src/interaction/reflection.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import { command } from "../../src/interaction/runtime.ts";
import { interactionView,WORK } from "../../src/interaction/state.ts";
import { goalRanking,growthTuning } from "../../src/life/goals.ts";
import type { Person } from "../../src/life/types.ts";
import type { TaskPort } from "../../src/model/tasks.ts";
import { playerRuntime } from "../../src/player/runtime.ts";
import { readManualRecord,writeManualSave } from "../../src/storage/schemas.ts";

const wall=Date.UTC(2026,11,6,18);
const read=(p:ReturnType<typeof playerRuntime>)=>readManualRecord(p.save());
type Snapshot=ReturnType<typeof read>["snapshot"];
const state=(s:Snapshot)=>s.world.attributes["interaction.world"] as InteractionState;
const reflection=(s:Snapshot,who:string)=>(s.world.attributes["life.person."+who] as Person).development?.reflection;
const jobs=(s:Snapshot)=>Object.values(state(s).jobs).filter(j=>j.task==="reflection");
const receipts=(s:Snapshot)=>s.journal.filter(j=>j.kind==="note"&&j.id===reflectionNote);

function player(service:TaskPort,funded=true){
  let clock=0, raw:string|null=null, bank:string|null=null;
  const store={read:()=>raw,write(v:string){raw=v;},readAuthority:async()=>raw,
    async compareAndWrite(expected:string|null,next:string){assert.equal(expected,raw);raw=next;}};
  const ledger=budgetLedger({readAuthority:async()=>bank,async compareAndWrite(expected,next){assert.equal(expected,bank);bank=next;}},
    {id:"r6-independent-reflection-fixture",stage:"development",opensAt:wall-1,closesAt:wall+DAY_MS,
      authorization:{reference:"credential-free-fixture",currency:"USD",maxCostMicros:1}});
  const open=(independent=true)=>playerRuntime(new Date(wall),()=>clock,store,false,true,undefined,()=>wall,undefined,
    undefined,{world:"r-series-review.v1",...(independent?{independentReflection:true}:{}),service,
      ...(funded?{budget:{ledger,purpose:"development"}}:{})});
  return {open,ledger,move(ms:number){clock+=ms;}};
}
import {heldResponse} from "./held-response.ts";
function untilMidnight(p:ReturnType<typeof playerRuntime>){
  return nextVirtualMidnight(p.observe().time)-p.observe().time;
}
function scenario(){
  const tape:{actor:string;system:string;prompt:string;options:ReflectionOption[];result:unknown}[]=[];
  let first:ReflectionOption|undefined;
  const driver=player({async respond(r){
    const actor=r.personaAudit?.actor;
    assert.ok(actor);
    assert.equal(r.personaAudit?.outlet,"reflection");
    assert.equal(r.data.goalMenu,undefined);
    assert.match(r.system,/不要写日记/u);
    const options=r.data.reflectionOptions as ReflectionOption[];
    const evidence=r.data.evidence as {ref:string;text:string}[];
    assert.ok(options.length);
    assert.ok(options.every(o=>evidence.some(e=>e.ref===o.ref)));
    assert.ok(evidence.every(e=>options.some(o=>o.ref===e.ref)));
    let result;
    if(actor==="lead"){
      first=options[0]!;
      result={goal:{key:first.key,ref:first.ref}};
    }else if(actor==="chinatsu") result={goal:null};
    else{
      assert.equal(actor,"shiori");
      assert.ok(first&&!options.some(o=>o.key===first!.key&&o.ref===first!.ref));
      result={goal:{key:first.key,ref:first.ref}};
    }
    tape.push({actor,system:r.system,prompt:r.prompt,options,result});
    return {text:JSON.stringify(result),usage:{input:100,output:16}};
  }});
  return {driver,tape,proposal:()=>first};
}

test("同一晚四篇日记，三次独立反思：本人提名、放弃、串人和缺证据分别记账",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("反思工程测试不联网");});
  const {driver,tape,proposal}=scenario(),p=driver.open();
  let record:ReturnType<typeof read>;
  try{
    const target=nextVirtualMidnight(p.observe().time);
    driver.move(untilMidnight(p));p.tick();await p.settled();
    record=read(p);
    const {snapshot}=record,first=proposal(),day=target/DAY_MS-1;
    assert.ok(first);
    assert.equal(snapshot.world.nowMs,target);
    const pages=Object.values(state(snapshot).pages);
    assert.equal(pages.length,4);
    for(const {result} of pages)assert.ok(result?.mode==="mock"&&!Object.hasOwn(result,"goal"));
    assert.deepEqual(tape.map(r=>r.actor),["lead","chinatsu","shiori"]);
    assert.deepEqual(jobs(snapshot).map(j=>[j.actor,j.status,j.error]),
      [["lead","done",null],["chinatsu","done",null],["shiori","failed","invalid"]]);
    assert.deepEqual(reflection(snapshot,"lead"),{key:first.key,ref:first.ref,day,outlet:"reflection"});
    for(const name of ["chinatsu","shiori","rina"])assert.equal(reflection(snapshot,name),null);
    const person=snapshot.world.attributes["life.person.lead"] as Person, life=officialTown().config.life;
    const rank=(p:Person)=>goalRanking(life.personal!.lead!,p,day+1,life.economy!.currency).find(g=>g.goal.key===first!.key)!;
    assert.equal(rank(person).motive,"自己回想后的打算");
    assert.equal(rank(person).score,rank({...person,development:{...person.development!,reflection:null}}).score+
      growthTuning.reflectionBonus);
    const {budget,roots,used}=await driver.ledger.read();
    assert.deepEqual([receipts(snapshot).length,used.requests,used.costMicros],[2,3,0]);
    for(const r of Object.values(roots))assert.deepEqual([r.lane,r.virtualAt],["reflection",target]);
    assert.deepEqual(budget.opportunities.map(row=>row.terminal?.outcome),
      ["reflection_proposed","reflection_no_candidate","invalid"]);
  }finally{p.close();}
  const resumed=driver.open();
  let later:Snapshot;
  try{
    resumed.tick();await resumed.settled();
    const saved=read(resumed).snapshot;
    assert.deepEqual(state(saved).pages,state(record.snapshot).pages);
    assert.deepEqual(reflection(saved,"lead"),reflection(record.snapshot,"lead"));
    assert.equal(tape.length,3);
    const altered={...record.snapshot,journal:record.snapshot.journal.map(j=>j.id===reflectionNote&&
      (j.payload as {actor:string}).actor==="lead"?{...j,payload:json({...j.payload as object,actor:"shiori"})}:j)};
    assert.throws(()=>resumed.load(writeManualSave(altered,record.timeline)),/反思回执/u);
    await resumed.interact(g=>g.advance(DAY_MS));
    later=read(resumed).snapshot;
    assert.equal(reflection(later,"lead"),null,"下一次生活评估消耗本人的候选");
    for(const [id,page] of Object.entries(state(saved).pages))assert.deepEqual(state(later).pages[id],page);
    assert.equal(tape.length,3);
  }finally{resumed.close();}
  assert.equal(network.mock.callCount(),0);
  if(process.env.SHOUJO_REFLECTION_EVIDENCE)await writeFile(process.env.SHOUJO_REFLECTION_EVIDENCE,JSON.stringify({
    seed:20261206,actualModelCalls:0,afterLive:record,afterNextDay:later,ledger:await driver.ledger.read(),wireAndFixture:tape,
  },null,2)+"\n",{flag:"wx"});
});

test("日记夹带看似合法的目标也不影响独立反思",()=>{
  const t=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,
    rSeriesHearing:true,rSeriesIntents:true,rSeriesReflection:true});
  const e=t.start(20261206,"aoniwa"), until=nextVirtualMidnight(e.nowMs);
  e.advanceVirtual(until-e.nowMs);
  const s=interactionView(e), r=jobs(e.snapshot()).find(j=>j.actor==="lead");
  assert.ok(r);
  const p=s.pages[r.owner]!;
  const j=s.jobs[r.owner]!;
  const knownGoal=p.goalMenu!.find(g=>g.key==="home-meals");
  const meal=p.frame.evidence.find(x=>x.text.includes("完成了吃自己做的饭"));
  assert.ok(knownGoal&&meal);
  const ticket={id:j.id,task:j.task,timeline:s.timeline},refs=[meal.ref];
  const diary="今晚自己做饭，趁热吃了。";
  const value={diary,refs,summaries:[],goal:{key:knownGoal.key,ref:meal.ref}};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs});
  command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value});
  const after=interactionView(e);
  assert.deepEqual([after.pages[j.id]!.result?.diary,after.jobs[r.id]!.status],[diary,"ready"]);
  assert.deepEqual([reflection(e.snapshot(),"lead"),receipts(e.snapshot())],[null,[]]);
});

test("关窗后到达的候选不落账；重启不会退回已占额度",async()=>{
  const gate=heldResponse<{text:string}>();
  let requests=0;
  const driver=player({respond:r=>{requests++;return gate.respond(r);}}),p=driver.open();
  driver.move(untilMidnight(p));p.tick();
  const pending=p.settled(),req=await gate.reached(pending);
  const {key,ref}=(req.data.reflectionOptions as ReflectionOption[])[0]!;
  p.save();p.close();assert.equal(req.signal?.aborted,true);
  gate.answer({text:JSON.stringify({goal:{key,ref}})});
  await pending;await p.settled();
  const reopened=driver.open();
  try{
    await reopened.interact(g=>g.drain());
    const {snapshot}=read(reopened),{budget,used}=await driver.ledger.read();
    assert.deepEqual([requests,used.requests,receipts(snapshot),reflection(snapshot,"lead")],[1,1,[],null]);
    const root=budget.opportunities[0]!;
    assert.deepEqual([root.attempts[0]?.result?.verdict,root.terminal?.outcome],["canceled","interrupted"]);
  }finally{reopened.close();}
});

for(const reason of ["disabled","outside_foreground","budget_required"] as const)test("不派发反思："+reason,async()=>{
  let calls=0;
  const driver=player({async respond(){calls++;throw Error("不应派发");}},reason==="outside_foreground");
  const p=driver.open(reason!=="disabled");
  try{
    if(reason==="budget_required"){driver.move(untilMidnight(p));p.tick();await p.settled();}
    else await p.interact(g=>g.advance(untilMidnight(p)));
    const {snapshot}=read(p);
    const skips=snapshot.journal.filter(j=>j.id===reflectionSkipNote);
    const count=reason==="disabled"?0:3;
    assert.deepEqual(jobs(snapshot).map(j=>j.status),Array(count).fill("expired"));
    assert.deepEqual(skips.map(j=>(j.payload as {reason:string}).reason),Array(count).fill(reason));
    assert.equal(Object.values(state(snapshot).pages).filter(d=>d.result).length,4);
    assert.deepEqual([calls,(await driver.ledger.read()).used.requests],[0,0]);
  }finally{p.close();}
});
