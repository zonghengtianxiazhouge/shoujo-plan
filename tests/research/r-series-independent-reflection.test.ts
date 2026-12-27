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

test("一夜的四人：本人有依据才调用；可不提，串人拒收，不触碰已有日记",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("反思工程测试不联网");});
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
  const p=driver.open();
  let record:ReturnType<typeof read>;
  try{
    const firstMidnight=nextVirtualMidnight(p.observe().time);
    driver.move(firstMidnight-p.observe().time);p.tick();
    await p.settled();
    record=read(p);
    assert.equal(record.snapshot.world.nowMs,firstMidnight);
    assert.deepEqual(tape.map(x=>x.actor),["lead","chinatsu","shiori"]);
    const {snapshot}=record, day=firstMidnight/DAY_MS-1;
    const diaries=Object.values(state(snapshot).pages);
    assert.equal(diaries.filter(d=>d.result?.mode==="mock").length,4);
    assert.ok(diaries.every(d=>!Object.hasOwn(d.result!,"goal")));
    assert.deepEqual(jobs(snapshot).map(j=>[j.actor,j.status,j.error]),
      [["lead","done",null],["chinatsu","done",null],["shiori","failed","invalid"]]);
    assert.ok(first);
    assert.deepEqual(reflection(snapshot,"lead"),{key:first.key,ref:first.ref,day,outlet:"reflection"});
    const person=snapshot.world.attributes["life.person.lead"] as Person, life=officialTown().config.life;
    const rank=(p:Person)=>goalRanking(life.personal!.lead!,p,day+1,life.economy!.currency).find(g=>g.goal.key===first!.key)!;
    assert.equal(rank(person).motive,"自己回想后的打算");
    assert.equal(rank(person).score,rank({...person,development:{...person.development!,reflection:null}}).score+
      growthTuning.reflectionBonus);
    assert.equal(reflection(snapshot,"chinatsu"),null);
    assert.equal(reflection(snapshot,"shiori"),null);
    assert.equal(reflection(snapshot,"rina"),null);
    assert.equal(receipts(snapshot).length,2);
    const ledger=await driver.ledger.read();
    assert.equal(ledger.used.requests,3);
    assert.equal(ledger.used.costMicros,0);
    assert.ok(Object.values(ledger.roots).every(root=>root.lane==="reflection"&&root.virtualAt===firstMidnight));
    assert.deepEqual(ledger.budget.opportunities.map(o=>o.terminal?.outcome),
      ["reflection_proposed","reflection_no_candidate","invalid"]);
  }finally{p.close();}

  const resumed=driver.open();
  let later:Snapshot;
  try{
    resumed.tick();
    await resumed.settled();
    assert.deepEqual(state(read(resumed).snapshot).pages,state(record.snapshot).pages);
    assert.deepEqual(reflection(read(resumed).snapshot,"lead"),reflection(record.snapshot,"lead"));
    assert.equal(tape.length,3);
    const altered={...record.snapshot,journal:record.snapshot.journal.map(j=>j.id===reflectionNote&&
      (j.payload as {actor:string}).actor==="lead"?{...j,payload:json({...j.payload as object,actor:"shiori"})}:j)};
    assert.throws(()=>resumed.load(writeManualSave(altered,record.timeline)),/反思回执/u);
    await resumed.interact(g=>g.advance(DAY_MS));
    later=read(resumed).snapshot;
    assert.equal(reflection(later,"lead"),null,"下一次原生活评估消耗候选，不能留成永久习惯");
    for(const [k,v] of Object.entries(state(record.snapshot).pages))assert.deepEqual(state(later).pages[k],v);
    assert.equal(tape.length,3,"显式快进没有补发反思");
  }finally{resumed.close();}
  assert.equal(network.mock.callCount(),0);
  if(process.env.SHOUJO_REFLECTION_EVIDENCE)await writeFile(process.env.SHOUJO_REFLECTION_EVIDENCE,JSON.stringify({
    seed:20261206,actualModelCalls:0,afterLive:record,afterNextDay:later,ledger:await driver.ledger.read(),wireAndFixture:tape,
  },null,2)+"\n",{flag:"wx"});
});

test("日记附带原协议的合法提名也不能偷走独立反思的车道",()=>{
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
  const ticket={id:j.id,task:j.task,timeline:s.timeline};
  const words="今晚自己做饭，趁热吃了。";
  command(e,WORK,{op:"claim",...ticket,attempt:0,refs:[meal.ref]});
  command(e,WORK,{op:"result",...ticket,attempt:1,mode:"mock",
    value:{diary:words,refs:[meal.ref],summaries:[],goal:{key:knownGoal.key,ref:meal.ref}}});
  assert.equal(interactionView(e).pages[j.id]!.result?.diary,words);
  assert.equal(interactionView(e).jobs[r.id]!.status,"ready");
  assert.equal(reflection(e.snapshot(),"lead"),null);
  assert.equal(receipts(e.snapshot()).length,0);
});

test("关闭后到达的候选不影响人物；原保留额不因存读而重开",async()=>{
  let signal:AbortSignal|undefined, requests=0, enter!:()=>void, release!:(v:{text:string})=>void, raw="";
  const called=new Promise<void>(resolve=>{enter=resolve;}), answer=new Promise<{text:string}>(resolve=>{release=resolve;});
  const driver=player({async respond(r){
    requests++;
    signal=r.signal;
    const [o]=r.data.reflectionOptions as ReflectionOption[];
    raw=JSON.stringify({goal:{key:o!.key,ref:o!.ref}});
    enter();
    return answer;
  }});
  const p=driver.open();
  driver.move(nextVirtualMidnight(p.observe().time)-p.observe().time);p.tick();
  const finalizing=p.settled();
  await Promise.race([called,finalizing.then(()=>{throw Error("没有走到反思在途关口");})]);
  p.save();
  p.close();
  assert.equal(signal?.aborted,true);
  release({text:raw});
  await finalizing;
  await p.settled();

  const later=driver.open();
  try{
    await later.interact(g=>g.drain());
    const s=read(later).snapshot;
    assert.equal(requests,1);
    assert.equal(receipts(s).length,0);
    assert.equal(reflection(s,"lead"),null);
    const ledger=await driver.ledger.read();
    assert.equal(ledger.used.requests,1);
    assert.equal(ledger.budget.opportunities[0]?.attempts[0]?.result?.verdict,"canceled");
    assert.equal(ledger.budget.opportunities[0]?.terminal?.outcome,"interrupted");
  }finally{later.close();}
});

test("无额度和快进按不同原因终止；旧整合入口不产生新任务",async()=>{
  const unavailable:TaskPort={async respond(){throw Error("没有权限或不在前台不能派发");}};
  for(const funded of [false,true]){
    const driver=player(unavailable,funded), p=driver.open();
    try{
      const delta=nextVirtualMidnight(p.observe().time)-p.observe().time;
      if(funded) await p.interact(g=>g.advance(delta));
      else {driver.move(delta);p.tick();await p.settled();}
      const {snapshot}=read(p);
      assert.equal(jobs(snapshot).length,3);
      assert.ok(jobs(snapshot).every(j=>j.status==="expired"));
      assert.equal(Object.values(state(snapshot).pages).filter(d=>d.result).length,4);
      assert.equal((await driver.ledger.read()).used.requests,0);
      const skips=snapshot.journal.filter(j=>j.id===reflectionSkipNote);
      assert.equal(skips.length,3);
      assert.ok(skips.every(j=>(j.payload as {reason:string}).reason===(funded?"outside_foreground":"budget_required")));
    }finally{p.close();}
  }
  const baseline=player(unavailable,false).open(false);
  try{
    await baseline.interact(g=>g.advance(nextVirtualMidnight(baseline.observe().time)-baseline.observe().time));
    assert.deepEqual(jobs(read(baseline).snapshot),[]);
  }finally{baseline.close();}
});
