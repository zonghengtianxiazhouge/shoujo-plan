import {heldResponse} from "./held-response.ts";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import { budgetLedger } from "../../src/adapters/r-series-budget-ledger.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import { initiativeSkipNote } from "../../src/interaction/work.ts";
import type { TaskPort,TaskRequest } from "../../src/model/tasks.ts";
import { playerRuntime } from "../../src/player/runtime.ts";
import { readManualRecord,readRuntimeCache } from "../../src/storage/schemas.ts";

const wall=Date.UTC(2026,11,6,18), scheduled=Date.UTC(2026,11,7,17,10);
const state=(raw:string)=>(readManualRecord(raw).snapshot.world.attributes["interaction.world"] as InteractionState);
const notes=(raw:string)=>readManualRecord(raw).snapshot.journal.filter(e=>e.id===initiativeSkipNote);
const capture=(r:TaskRequest)=>({task:r.task,prompt:r.prompt,history:r.history??null});

async function seed(){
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
  const start=store.read();
  assert.ok(start);
  return {start,text,queued,reply,open,ledger,normal,store,reset(){raw=start;budgetRaw=null;},budget:()=>budgetRaw};
}

test("前台机会分叉：未授权、授权实送、失去前台三者分别结算",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("前台程序验证不应外连");});
  const {start,text,queued,reply,open,ledger,normal,store,reset,budget}=await seed();
  async function run(funded:boolean){
    reset();
    const p=open(normal,funded);
    try{
      await p.interact(g=>g.drain());
      assert.equal(queued.length,0);
      p.submit({type:"pause",paused:false});
      await p.interact(g=>g.drain());
      return p.save();
    }finally{p.close();}
  }
  const skipped=await run(false);
  const skipReason={actor:"lead",owner:null,reason:"budget_required",created:scheduled};
  assert.deepEqual(notes(skipped).map(n=>n.payload),[skipReason]);
  assert.deepEqual(state(skipped).turns,{});
  const initial=readRuntimeCache(start).snapshot.world.attributes["interaction.world"] as InteractionState;
  assert.deepEqual(state(skipped).lastInitiated,initial.lastInitiated);
  assert.equal(queued.length,0);

  const delivered=await run(true);
  assert.deepEqual(Object.values(state(delivered).turns).map(v=>v.reply?.text),[text]);
  assert.equal(queued.length,2);
  const {used,roots,budget:book}=await ledger.read();
  assert.deepEqual(Object.values(roots).map(r=>[r.lane,r.actor,r.virtualAt]),[["proactive","lead",scheduled]]);
  assert.deepEqual(book.opportunities.map(o=>o.attempts.map(a=>a.kind)),[["express","verify"]]);
  assert.deepEqual([used.requests,used.costMicros],[2,0]);
  const reopened=open(normal,true);
  try{
    await reopened.interact(g=>g.drain());
    assert.deepEqual(state(reopened.save()).turns,state(delivered).turns);
    assert.equal(queued.length,2);
  }finally{reopened.close();}
  const successfulBudget=budget();

  reset();
  const gate=heldResponse<typeof reply>();
  const stopping=open(gate,true);
  stopping.submit({type:"pause",paused:false});
  const task=stopping.interact(g=>g.drain());
  const req=await gate.reached(task),interrupted=[capture(req)];
  const [draft]=Object.values(state(stopping.save()).turns);
  assert.ok(draft&&!draft.reply);
  stopping.close();assert.ok(req.signal?.aborted);
  gate.answer(reply);
  await task;await stopping.settled();
  const savedOnClose=store.read();assert.ok(savedOnClose);
  const pending=readRuntimeCache(savedOnClose).snapshot.world.attributes["interaction.world"] as InteractionState;
  assert.equal(pending.jobs["v-"+draft.id]?.status,"running");
  const recovery=open(normal,true);
  let recovered:string;
  try{
    await recovery.interact(g=>g.retryConversation(draft.id));
    recovered=recovery.save();
    const {jobs,turns}=state(recovered);
    assert.deepEqual([jobs["v-"+draft.id]?.status,turns[draft.id]?.reply,queued.length,(await ledger.read()).used.requests],
      ["expired",null,2,1]);
    assert.deepEqual(notes(recovered).at(-1)?.payload,{...skipReason,owner:draft.id,reason:"outside_foreground"});
  }finally{recovery.close();}
  assert.equal(network.mock.callCount(),0);
  if(process.env.SHOUJO_FOREGROUND_EVIDENCE)
    await writeFile(process.env.SHOUJO_FOREGROUND_EVIDENCE,JSON.stringify({seed:20261206,scheduled,offlineFixture:true,networkCalls:0,
      queued,initial:JSON.parse(start),skipped:JSON.parse(skipped),delivered:JSON.parse(delivered),
      booked:successfulBudget===null?null:JSON.parse(successfulBudget),savedOnClose:JSON.parse(savedOnClose),
      interrupted,discardedLateReply:reply,recovered:JSON.parse(recovered),closedLedger:await ledger.read()},null,2)+"\n",{flag:"wx"});
});
