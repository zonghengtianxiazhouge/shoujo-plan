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

function bank(p:BudgetWave){
  const store=fixture(),open=()=>budgetLedger(store,p);
  return {open,store,read:()=>open().read(),request:(r:BudgetRoot,at=t)=>open().reserve(r,"express",at,cap)};
}

test("两个客户端竞争最后一次许可：先占估算上限，结算后才释放差额",async()=>{
  const policy=wave("race",{...grant,maxCostMicros:50});
  const {open,read,request,store}=bank(policy);
  const contenders=[root("a"),root("b",{branch:"life-y",purpose:"confirmation"})];
  const results=await Promise.all(contenders.map(async client=>{
    try{return {client,permit:await request(client)};}
    catch(error){assert.ok(error instanceof TownCacheConflict);return {client};}
  }));
  const winner=results.find(x=>x.permit),loser=results.find(x=>!x.permit);
  assert.ok(winner?.permit?.ok&&loser);
  assert.deepEqual((await read()).used,{...cap,requests:1,unknownReceipts:1});
  await open().close(loser.client,t+1,"storage_conflict");
  assert.deepEqual(await request(root("c",{branch:"life-z",purpose:"confirmation"}),t+2),{ok:false,reason:"cost_limit"});
  const paid=await open().settle(winner.client,winner.permit.attempt.id,t+3,"success",known);
  assert.deepEqual(paid,{recorded:true,usable:true});
  const {used,budget}=await read();
  assert.deepEqual(used,{...known,requests:1,unknownReceipts:0});
  assert.deepEqual(budget.opportunities.map(o=>o.terminal?.outcome),[undefined,"storage_conflict","budget_cost_limit"]);
  await assert.rejects(budgetLedger(store,{...policy,closesAt:policy.closesAt+1}).read(),/不能更换/);
});

test("落盘后丢确认：跨客户端重领、跨线结算都不允许",async()=>{
  const {open,store,request,read}=bank(wave("lost")),r=root("pending");
  store.loseAcknowledgement();
  await assert.rejects(request(r),/lost acknowledgement/);
  const saved=await read();
  assert.deepEqual(saved.used,{requests:1,...cap,unknownReceipts:1});
  for(const [offset,reason] of [[1,"attempt_in_flight"],[45000,"deadline"]] as const)
    assert.deepEqual(await request(r,t+offset),{ok:false,reason});
  const late=t+45001,id=saved.budget.opportunities[0]!.attempts[0]!.id;
  assert.deepEqual(await open().reserve(r,"transport_retry",late,cap),{ok:false,reason:"closed"});
  await assert.rejects(open().settle({...r,branch:"other"},id,late,"success",known),/另一分支/);
  assert.deepEqual((await read()).used,saved.used);
});

test("每次核对都重开账本：冲突后修复断线，重试迟到仍计入五次",async()=>{
  const {open,read}=bank(wave("verify")),r=root("promise");
  assert.deepEqual(await open().reserve(r,"repair",t,cap),{ok:false,reason:"repair_not_allowed"});
  let at=t,previous="";
  for(const [phase,verdict] of [["understand","success"],["express","success"],["verify","semantic_conflict"],
    ["repair","transport_failure"],["transport_retry","success"]] as const){
    const next=await open().reserve(r,phase,at++,cap);
    assert.ok(next.ok);
    const {id,retryOf}=next.attempt;
    if(phase==="transport_retry"){
      assert.equal(retryOf,previous);
      at=t+45000;
      for(const recorded of [true,false])
        assert.deepEqual(await open().settle(r,id,at++,verdict,known),{recorded,usable:false});
    }else await open().settle(r,id,at++,verdict,known,phase==="verify"?"没有安排":undefined);
    previous=id;
  }
  const {used}=await read();
  assert.deepEqual([used.requests,used.costMicros],[5,100]);
  assert.deepEqual(await open().reserve(r,"repair_verify",at,cap),{ok:false,reason:"deadline"});
});

test("同一世界换分支不重置四条日上限，换本人或虚拟日则可另领",async()=>{
  const {read,request}=bank(wave("per-day"));
  for(const [lane,limit] of [["proactive",4],["plan",2],["reflection",1],["diary",1]] as const){
    const before=(await read()).used.requests;
    for(let i=0;i<limit;i++)
      assert.ok((await request(root(lane+i,{lane,branch:"branch-"+i}))).ok);
    assert.deepEqual(await request(root(lane+"excess",{lane})),{ok:false,reason:"day_limit"});
    assert.equal((await read()).used.requests-before,limit);
  }
  for(const client of [root("peer",{lane:"plan",actor:"shiori"}),root("tomorrow",{lane:"plan",virtualAt:6*DAY_MS,openedAt:t+1})])
    assert.ok((await request(client,client.openedAt)).ok);
  const {budget,used}=await read();
  assert.equal(used.requests,10);
  assert.equal(budget.opportunities.filter(o=>o.terminal?.outcome==="budget_day_limit").length,4);
});

test("未授权零请求；已授权超估算则保存实际开销并停止整波",async()=>{
  const r=root("check"),off=bank(wave("off",null));
  assert.deepEqual(await off.request(r),{ok:false,reason:"authorization_missing"});
  assert.equal((await off.read()).used.requests,0);
  const {open,request,read}=bank(wave("over"));
  const permit=await request(r);assert.ok(permit.ok);
  const actual={...known,outputTokens:cap.outputTokens+1};
  const receipt=await open().settle(r,permit.attempt.id,t+1,"success",actual);
  assert.deepEqual(receipt,{recorded:true,usable:false});
  assert.deepEqual(await request(root("next"),t+2),{ok:false,reason:"estimate_overrun"});
  assert.equal((await read()).used.outputTokens,actual.outputTokens);
});
