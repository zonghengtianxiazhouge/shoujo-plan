import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import { foregroundOrder } from "../src/adapters/interaction-runner.ts";
import { budgetLedger } from "../src/adapters/r-series-budget-ledger.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { InteractionState,Job } from "../src/interaction/types.ts";
import { initiativeSkipNote } from "../src/interaction/work.ts";
import type { TaskPort,TaskRequest } from "../src/model/tasks.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readManualRecord,readRuntimeCache } from "../src/storage/schemas.ts";

const wall=Date.UTC(2026,11,6,18), scheduled=Date.UTC(2026,11,7,17,10);
const state=(raw:string)=>(readManualRecord(raw).snapshot.world.attributes["interaction.world"] as InteractionState);
const notes=(raw:string)=>readManualRecord(raw).snapshot.journal.filter(e=>e.id===initiativeSkipNote);
const capture=(r:TaskRequest)=>({task:r.task,prompt:r.prompt,history:r.history??null});

test("前台优先处理玩家来话，同日先轮到较少派发的角色，前一天不占当日顺序",()=>{
  const mk=(id:string,actor:string,task:Job["task"],created:number,attempt=0):Job=>
    ({id,actor,owner:id,task,created,attempt,until:null,refs:[],status:attempt?"done":"ready",error:null});
  const past=mk("past","lead","express",DAY_MS-1,4), shiori=mk("old","shiori","express",DAY_MS,1);
  const lead=mk("lead","lead","express",DAY_MS+20), other=mk("shiori","shiori","express",DAY_MS+10);
  const player=mk("player","rina","understand",DAY_MS+30), diary=mk("diary","lead","daily",DAY_MS);
  const jobs=[past,shiori,lead,other,player,diary];
  const s={jobs:Object.fromEntries(jobs.map(j=>[j.id,j])),turns:Object.fromEntries(jobs.slice(0,5)
    .map(j=>[j.id,{input:j===player?"我先说":null}]))} as unknown as InteractionState;
  assert.deepEqual(foregroundOrder(s,[diary,other,lead,player],DAY_MS+40).map(j=>j.id),["player","lead","shiori","diary"]);
});

test("同一自然主动机会：暂停不派发、无额度保留原因、前台只登记一根，旧在途草稿不可补发",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("前台程序验证不应外连");});
  let raw:string|null=null, budgetRaw:string|null=null;
  const store={read:()=>raw,write(value:string){raw=value;},readAuthority:async()=>raw,
    async compareAndWrite(expected:string|null,value:string){assert.equal(raw,expected);raw=value;}};
  const ledger=budgetLedger({readAuthority:async()=>budgetRaw,async compareAndWrite(expected,value){
    assert.equal(expected,budgetRaw);budgetRaw=value;
  }},{id:"r6-foreground-one-seed",stage:"development",opensAt:wall-1,closesAt:wall+2*DAY_MS,
    authorization:{reference:"program-test-only",currency:"USD",maxCostMicros:1}});
  const open=(service:TaskPort,withBudget:boolean)=>playerRuntime(new Date(wall),()=>0,store,false,true,undefined,()=>wall,
    undefined,undefined,{world:"r-series-review.v1",service,...(withBudget?{budget:{ledger,purpose:"development"}}:{})});
  const queued:ReturnType<typeof capture>[]=[];
  const text="今天有件事，想和你说一声。";
  const reply={text:JSON.stringify({say:text,refs:[],intention:{decision:"none",offerRef:null}}),usage:{input:21,output:12}};
  const normal:TaskPort={async respond(r){
    queued.push(capture(r));
    assert.equal(r.data.intentionAt,"2026-12-07 17:10");
    if(r.data.intentionCheck===1){
      assert.equal(r.personaAudit,undefined);
      assert.ok((r.data.intentionActivity as string[]).length);
      assert.equal(r.data.profile,undefined);
      assert.match(r.system,/转述.*本轮没表态就是 none/u);
      assert.match(r.system,/旧事不能支持新的时间/u);
      assert.match(r.system,/没有 permittedSlot 不等于 unknown/u);
    }
    return r.data.intentionCheck===1 ?
      {...reply,text:JSON.stringify({verdict:"match",decision:"none",offerRef:null,quote:text,reason:null})}:reply;
  }};
  const boot=open(normal,false);
  try{
    boot.submit({type:"pause",paused:true});
    await boot.interact(g=>g.advance(scheduled-boot.observe().time));
    assert.equal(state(boot.save()).intents.lead?.at,scheduled);
    assert.equal(queued.length,0);
  }finally{boot.close();}
  assert.ok(raw);
  const start=raw;

  const noBudget=open(normal,false);
  let skipped:string;
  try{
    noBudget.submit({type:"pause",paused:false});
    await noBudget.interact(g=>g.drain());
    skipped=noBudget.save();
    assert.equal(notes(skipped).length,1);
    assert.deepEqual(notes(skipped)[0]?.payload,{actor:"lead",owner:null,reason:"budget_required",created:scheduled});
    assert.deepEqual(state(skipped).turns,{});
    assert.deepEqual(state(skipped).lastInitiated,state(boot.save()).lastInitiated);
    assert.equal(queued.length,0);
  }finally{noBudget.close();}

  raw=start;
  const allowed=open(normal,true);
  let delivered:string;
  try{
    await allowed.interact(g=>g.drain());
    assert.equal(queued.length,0);
    allowed.submit({type:"pause",paused:false});
    await allowed.interact(g=>g.drain());
    delivered=allowed.save();
    assert.equal(queued.length,2);
    assert.equal(Object.values(state(delivered).turns)[0]?.reply?.text,text);
    const used=await ledger.read(), [root]=Object.values(used.roots);
    assert.equal(root?.lane,"proactive");
    assert.equal(root?.actor,"lead");
    assert.equal(root?.virtualAt,scheduled);
    assert.equal(used.budget.opportunities.length,1);
    assert.deepEqual(used.budget.opportunities[0]?.attempts.map(a=>a.kind),["express","verify"]);
    assert.equal(used.used.requests,2);
    assert.equal(used.used.costMicros,0);
  }finally{allowed.close();}
  const reopened=open(normal,true);
  try {
    await reopened.interact(g=>g.drain());
    assert.equal(queued.length,2);
    assert.deepEqual(state(reopened.save()).turns,state(delivered).turns);
  }finally{reopened.close();}

  const successfulBudget=budgetRaw;
  raw=start;
  budgetRaw=null; // Independent negative control at the same initial save.
  const interrupted:typeof queued=[];
  let signal:AbortSignal|undefined, entered!:()=>void, release!:(r:typeof reply)=>void;
  const inFlight=new Promise<void>(resolve=>{entered=resolve;}), waiting=new Promise<typeof reply>(resolve=>{release=resolve;});
  const stopping=open({async respond(r){interrupted.push(capture(r));
    signal=r.signal;entered();return waiting;}},true);
  stopping.submit({type:"pause",paused:false});
  const task=stopping.interact(g=>g.drain());
  await Promise.race([inFlight,task.then(()=>{throw Error("程序夹具没有到在途关口");})]);
  const midway=stopping.save(), [draft]=Object.values(state(midway).turns);
  assert.ok(draft&&!draft.reply);
  stopping.close();
  assert.equal(signal?.aborted,true);
  release(reply);
  await task;
  await stopping.settled();
  const savedOnClose=raw;
  assert.ok(savedOnClose);
  const closedState=readRuntimeCache(savedOnClose).snapshot.world.attributes["interaction.world"] as InteractionState;
  assert.equal(closedState.jobs["v-"+draft.id]?.status,"running");
  const recovery=open(normal,true);
  let recovered:string;
  try{
    await recovery.interact(g=>g.retryConversation(draft.id));
    recovered=recovery.save();
    assert.equal(state(recovered).jobs["v-"+draft.id]?.status,"expired");
    assert.equal(state(recovered).turns[draft.id]?.reply,null);
    assert.equal(queued.length,2);
    assert.equal((await ledger.read()).used.requests,1);
    assert.deepEqual(notes(recovered).at(-1)?.payload,{actor:"lead",owner:draft.id,reason:"outside_foreground",created:scheduled});
  }finally{recovery.close();}
  assert.equal(network.mock.callCount(),0);
  if(process.env.SHOUJO_FOREGROUND_EVIDENCE)
    await writeFile(process.env.SHOUJO_FOREGROUND_EVIDENCE,JSON.stringify({seed:20261206,scheduled,offlineFixture:true,networkCalls:0,
      queued,initial:JSON.parse(start),skipped:JSON.parse(skipped),delivered:JSON.parse(delivered),
      booked:successfulBudget===null?null:JSON.parse(successfulBudget),savedOnClose:JSON.parse(savedOnClose),
      interrupted,discardedLateReply:reply,recovered:JSON.parse(recovered),closedLedger:await ledger.read()},null,2)+"\n",{flag:"wx"});
});
