import assert from "node:assert/strict";
import test from "node:test";
import { budgetLedger } from "../../src/adapters/r-series-budget-ledger.ts";
import type { BudgetRoot,BudgetWave } from "../../src/adapters/r-series-budget-ledger.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { TownCacheConflict } from "../../src/adapters/town-cache.ts";

const t=1_000, known={inputTokens:80,outputTokens:18,costMicros:20}, cap={inputTokens:120,outputTokens:30,costMicros:30};
const grant={reference:"synthetic-budget-only",currency:"CNY",maxCostMicros:1000};
const wave=(id:string,authorization:BudgetWave["authorization"]=grant):BudgetWave=>
  ({id,stage:"development",opensAt:t,closesAt:t+95_000,authorization});
const root=(source:string,extra:Partial<BudgetRoot>={}):BudgetRoot=>
  ({world:"line-a",branch:"life-x",actor:"lead",source,lane:"player",purpose:"development",openedAt:t,virtualAt:DAY_MS*5+10,...extra});
function fixture() {
  let raw:string|null=null, loss=false;
  return {async readAuthority(){return raw;},async compareAndWrite(expected:string|null,next:string) {
    if(raw!==expected)throw new TownCacheConflict();
    raw=next;
    if(loss){loss=false;throw Error("fixture lost acknowledgement after commit");}
  },loseAcknowledgement(){loss=true;}};
}

test("真实总账的最后一项只能由一个客户端取得；另一个分支重开仍沿用同一波次",async()=>{
  const store=fixture(), p=wave("race",{...grant,maxCostMicros:50}), a=budgetLedger(store,p), b=budgetLedger(store,p);
  const roots=[root("first"),root("second",{branch:"life-y",purpose:"confirmation"})];
  const settled=await Promise.allSettled(roots.map((r,i)=>(i===0?a:b).reserve(r,"express",t,cap)));
  const i=settled.findIndex(x=>x.status==="fulfilled");
  assert.ok(i>=0);
  const accepted=settled[i] as PromiseFulfilledResult<Awaited<ReturnType<typeof a.reserve>>>;
  assert.ok(accepted.value.ok);
  assert.ok(settled[1-i]?.status==="rejected"&&(settled[1-i] as PromiseRejectedResult).reason instanceof TownCacheConflict);
  const reopened=budgetLedger(store,p);
  const spent=await reopened.read();
  assert.deepEqual(spent.used,{requests:1,inputTokens:120,outputTokens:30,costMicros:30,unknownReceipts:1});
  // The known CAS loser isn't a new request and hasn't used the funds.
  await reopened.close(roots[1-i]!,t+1,"storage_conflict");
  const next=root("third",{branch:"life-third",purpose:"confirmation"});
  assert.deepEqual(await reopened.reserve(next,"express",t+2,cap),{ok:false,reason:"cost_limit"});
  assert.deepEqual(await reopened.settle(roots[i]!,accepted.value.attempt.id,t+3,"success",known),{recorded:true,usable:true});
  const state=await budgetLedger(store,p).read();
  assert.equal(state.used.requests,1);
  assert.equal(state.used.costMicros,20);
  assert.equal(state.budget.opportunities.length,3);
  assert.deepEqual(state.budget.opportunities.slice(1).map(o=>o.terminal?.outcome),["storage_conflict","budget_cost_limit"]);
  await assert.rejects(()=>budgetLedger(store,{...p,closesAt:p.closesAt+1}).read(),/不能更换/u);
});

test("写成却未确认不会发给提供商；重启不重新领同一许可，保留未知费用",async()=>{
  const store=fixture(), p=wave("recover"), r=root("cannot-recover-permit");
  store.loseAcknowledgement();
  await assert.rejects(()=>budgetLedger(store,p).reserve(r,"express",t,cap),/lost acknowledgement/u);
  const reopened=budgetLedger(store,p);
  assert.deepEqual(await reopened.reserve(r,"express",t+1,cap),{ok:false,reason:"attempt_in_flight"});
  const past=await reopened.read();
  assert.equal(past.used.requests,1);
  assert.equal(past.used.unknownReceipts,1);
  const late=t+45_000;
  assert.deepEqual(await reopened.reserve(r,"express",late,cap),{ok:false,reason:"deadline"});
  const second=budgetLedger(store,p);
  assert.deepEqual(await second.reserve(r,"transport_retry",late+1,cap),{ok:false,reason:"closed"});
  await assert.rejects(()=>second.settle({...r,branch:"life-y"},past.budget.opportunities[0]!.attempts[0]!.id,late+1,"success",known),
    /另一分支/u);
  assert.equal((await second.read()).used.unknownReceipts,1);
});

test("限额围绕原根，不随新进程、传输重试、核对和修复重开；晚到仍记实耗",async()=>{
  const store=fixture(), p=wave("semantics"), r=root("one-promise");
  const ok=async(kind:Parameters<ReturnType<typeof budgetLedger>["reserve"]>[1],at:number)=>{
    const result=await budgetLedger(store,p).reserve(r,kind,at,cap);
    assert.ok(result.ok);
    return result;
  };
  const res=(attempt:string,at:number,verdict:Parameters<ReturnType<typeof budgetLedger>["settle"]>[3],conflict?:string)=>
    budgetLedger(store,p).settle(r,attempt,at,verdict,known,conflict);
  assert.deepEqual(await budgetLedger(store,p).reserve(r,"repair",t,cap),{ok:false,reason:"repair_not_allowed"});
  const hearing=await ok("understand",t);
  await res(hearing.attempt.id,t+1,"success");
  const draft=await ok("express",t+2);
  await res(draft.attempt.id,t+3,"success");
  const verdict=await ok("verify",t+4);
  await res(verdict.attempt.id,t+5,"semantic_conflict","原稿声称了没有的安排");
  const repair=await ok("repair",t+6);
  await res(repair.attempt.id,t+7,"transport_failure");
  const retry=await ok("transport_retry",t+8);
  assert.equal(retry.attempt.retryOf,repair.attempt.id);
  assert.deepEqual(await res(retry.attempt.id,t+45_000,"success"),{recorded:true,usable:false});
  assert.deepEqual(await res(retry.attempt.id,t+45_001,"success"),{recorded:false,usable:false});
  const read=await budgetLedger(store,p).read();
  assert.equal(read.used.requests,5);
  assert.equal(read.used.costMicros,100);
  assert.deepEqual(await budgetLedger(store,p).reserve(r,"repair_verify",t+45_002,cap),{ok:false,reason:"deadline"});
});

test("L1/L2/L3/日记按世界、角色和虚拟日分享限额；快进的真实时间不会送来多份日配额",async()=>{
  const store=fixture(), p=wave("autonomy"), combinations=[["proactive",4],["plan",2],["reflection",1],["diary",1]] as const;
  for(const [lane,limit] of combinations) {
    for(let n=0;n<=limit;n++){
      const r=root(lane+"-"+n,{lane,branch:"life-"+n});
      const got=await budgetLedger(store,p).reserve(r,"express",t,cap);
      if(n<limit)assert.ok(got.ok);
      else assert.deepEqual(got,{ok:false,reason:"day_limit"});
    }
  }
  const another=root("another-actor",{lane:"plan",actor:"shiori"});
  assert.ok((await budgetLedger(store,p).reserve(another,"express",t,cap)).ok);
  const following=root("next-day",{lane:"plan",virtualAt:DAY_MS*6,openedAt:t+1});
  assert.ok((await budgetLedger(store,p).reserve(following,"express",t+1,cap)).ok);
  const read=await budgetLedger(store,p).read();
  assert.equal(read.used.requests,10);
  assert.equal(read.budget.opportunities.filter(o=>o.terminal?.outcome==="budget_day_limit").length,4);
});

test("无既有费用授权不发许可；提供商报告超出已留天花板后，停波并保留实耗",async()=>{
  const notAllowed=budgetLedger(fixture(),wave("not-authorized",null)), r=root("no-real-grant");
  assert.deepEqual(await notAllowed.reserve(r,"express",t,cap),{ok:false,reason:"authorization_missing"});
  assert.equal((await notAllowed.read()).used.requests,0);
  const store=fixture(), p=wave("estimate"), a=budgetLedger(store,p);
  const shot=await a.reserve(r,"express",t,cap);
  assert.ok(shot.ok);
  assert.deepEqual(await a.settle(r,shot.attempt.id,t+1,"success",{...known,outputTokens:cap.outputTokens+1}),{recorded:true,usable:false});
  assert.deepEqual(await budgetLedger(store,p).reserve(root("next"),"express",t+2,cap),{ok:false,reason:"estimate_overrun"});
  assert.equal((await a.read()).used.outputTokens,31);
});
