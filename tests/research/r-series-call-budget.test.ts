import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { closeOpportunity,createCallBudget,recordAttempt,registerOpportunity,reserveAttempt,waveUsage } from "../../src/model/call-budget.ts";
import type { CallBudget } from "../../src/model/call-budget.ts";

const time=1_000,est={inputTokens:120,outputTokens:40,costMicros:25};
const auth={reference:"synthetic-budget-test",currency:"CNY",maxCostMicros:10_000};
function reserve(wave:CallBudget,id:string,kind:Parameters<typeof reserveAttempt>[2],at=time) {
  const result=reserveAttempt(wave,id,kind,at,est);
  assert.ok(result.ok,JSON.stringify(result));
  return result.attempt;
}

test("波次内开发 36 次、确认 114 次后，重启进程继续拒绝第 151 次",()=>{
  const ledger=createCallBudget("split","development",auth);
  for(const [purpose,count] of [["development",36],["confirmation",114]] as const){
    for(let n=1;n<=count;++n){
      const key=purpose+"-"+n;
      registerOpportunity(ledger,key,time,purpose);
      recordAttempt(ledger,key,reserve(ledger,key,"express").id,time+1,"success",est);
    }
  }
  const child=spawnSync(process.execPath,["--input-type=module","-e",`
    import {readFileSync} from "node:fs";
    import {registerOpportunity,reserveAttempt,waveUsage} from "./src/model/call-budget.ts";
    const {ledger,est,time}=JSON.parse(readFileSync(0,"utf8"));
    registerOpportunity(ledger,"extra",time,"confirmation");
    const outcome=reserveAttempt(ledger,"extra","verify",time,est);
    console.log(JSON.stringify([outcome,waveUsage(ledger),ledger.opportunities.length]));
  `],{input:JSON.stringify({ledger,est,time}),encoding:"utf8",windowsHide:true});
  assert.equal(child.status,0,child.stderr);
  assert.deepEqual(JSON.parse(child.stdout),[{ok:false,reason:"request_limit"},
    {requests:150,inputTokens:18_000,outputTokens:6_000,costMicros:3_750,unknownReceipts:0},151]);
});

function conversation(){
  const w=createCallBudget("one-turn","development",auth),key="one";
  registerOpportunity(w,key,time);
  const denied=(kind:Parameters<typeof reserveAttempt>[2],reason:string,delta:number)=>
    assert.deepEqual(reserveAttempt(w,key,kind,time+delta,est),{ok:false,reason});
  return {w,key,denied};
}

test("五张许可：听、说、核、修、复核，失败的预检不占位置",()=>{
  const {w,key,denied}=conversation();
  denied("repair","repair_not_allowed",0);
  const phases=["understand","express","verify","repair","repair_verify"] as const;
  for(const [i,kind] of phases.entries()){
    const permit=reserve(w,key,kind,time+2*i);
    if(i===0)denied("express","attempt_in_flight",1);
    const conflict=kind==="verify";
    recordAttempt(w,key,permit.id,time+2*i+1,conflict?"semantic_conflict":"success",est,
      conflict?"侧车未定，正文却已答应":undefined);
    if(conflict)denied("verify","phase_already_attempted",6);
    assert.equal(waveUsage(w).requests,i+1);
  }
  denied("express","attempt_limit",10);
});

test("断线恢复只给一次技术重试，指向失败的原许可",()=>{
  const {w,key,denied}=conversation();
  const first=reserve(w,key,"express");
  recordAttempt(w,key,first.id,time+1,"transport_failure",null);
  const retry=reserve(w,key,"transport_retry",time+2);
  assert.equal(retry.retryOf,first.id);
  recordAttempt(w,key,retry.id,time+3,"transport_failure",null);
  denied("transport_retry","retry_not_allowed",4);
  assert.equal(waveUsage(w).requests,2);
});

for(const [stage,cost,change,reason] of [
  ["local",auth,{},"local_only"],["development",null,{},"authorization_missing"],
  ["development",auth,{inputTokens:1_200_001},"input_limit"],
  ["development",auth,{outputTokens:200_001},"output_limit"],
  ["expanded",auth,{costMicros:10_001},"cost_limit"],
] as const)test("预检不扣账："+reason,()=>{
  const w=createCallBudget(reason,stage,cost);
  registerOpportunity(w,"probe",time);
  const snapshot=waveUsage(w);
  assert.deepEqual(reserveAttempt(w,"probe","express",time,{...est,...change}),{ok:false,reason});
  assert.deepEqual(waveUsage(w),snapshot);
});

test("超时未收金额的迟到回执：费用先按上限记，同一回执只能入账一次",()=>{
  const {w,key,denied}=conversation();
  const {id}=reserve(w,key,"express"),end=time+45_000;
  denied("express","deadline",45_000);
  closeOpportunity(w,key,end,"timed_out");
  const results=[{inputTokens:99,outputTokens:30,costMicros:null},null].map(receipt=>
    recordAttempt(w,key,id,end+100,"success",receipt));
  assert.deepEqual(results,[{recorded:true,usable:false},{recorded:false,usable:false}]);
  denied("transport_retry","closed",45_101);
  assert.equal(w.opportunities[0]?.terminal?.outcome,"timed_out");
  assert.deepEqual(waveUsage(w),{requests:1,inputTokens:99,outputTokens:30,costMicros:25,unknownReceipts:1});
});
