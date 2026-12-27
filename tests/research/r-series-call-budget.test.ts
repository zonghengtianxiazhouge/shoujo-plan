import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

test("普通/确认等段共用 150 次总账，另一个 Node 进程不能从零开始",()=>{
  const wave=createCallBudget("development-1","development",auth);
  for(let n=0;n<150;n++){
    const id=`case-${n}`;
    registerOpportunity(wave,id,time,n<36?"development":"confirmation");
    recordAttempt(wave,id,reserve(wave,id,"express").id,time+1,"success",est);
  }
  const temp=mkdtempSync(join(tmpdir(),"shoujo-budget-")), src=join(temp,"wave.json");
  writeFileSync(src,JSON.stringify(wave));
  try{
    const result=spawnSync(process.execPath,["--input-type=module","-e",`
      import {readFileSync} from 'node:fs';
      import {registerOpportunity,reserveAttempt,waveUsage} from './src/model/call-budget.ts';
      const w=JSON.parse(readFileSync(process.argv[1]));
      registerOpportunity(w,'after-restart',1000,'confirmation');
      console.log(JSON.stringify({ denial:reserveAttempt(w,'after-restart','verify',1000,
        {inputTokens:120,outputTokens:40,costMicros:25}),used:waveUsage(w),opportunities:w.opportunities.length }));
    `,src],{encoding:"utf8"});
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),{denial:{ok:false,reason:"request_limit"},
      used:{requests:150,inputTokens:18_000,outputTokens:6_000,costMicros:3_750,unknownReceipts:0},
      opportunities:151});
  }finally{unlinkSync(src);rmdirSync(temp);}
});

test("核对和修复计在 5 次内；只有明确冲突才能修复，技术重试最多一次",()=>{
  const wave=createCallBudget("development-2","development",auth);
  const id="promise";
  registerOpportunity(wave,id,time);
  assert.deepEqual(reserveAttempt(wave,id,"repair",time,est),{ok:false,reason:"repair_not_allowed"});
  const input=reserve(wave,id,"understand");
  assert.deepEqual(reserveAttempt(wave,id,"express",time+1,est),{ok:false,reason:"attempt_in_flight"});
  recordAttempt(wave,id,input.id,time+1,"success",est);
  recordAttempt(wave,id,reserve(wave,id,"express",time+2).id,time+3,"success",est);
  recordAttempt(wave,id,reserve(wave,id,"verify",time+4).id,time+5,"semantic_conflict",est,"侧车未定，正文却已答应");
  assert.deepEqual(reserveAttempt(wave,id,"verify",time+6,est),{ok:false,reason:"phase_already_attempted"});
  recordAttempt(wave,id,reserve(wave,id,"repair",time+6).id,time+7,"success",est);
  recordAttempt(wave,id,reserve(wave,id,"repair_verify",time+8).id,time+9,"success",est);
  assert.deepEqual(reserveAttempt(wave,id,"express",time+10,est),{ok:false,reason:"attempt_limit"});
  const offline="connection-lost";
  registerOpportunity(wave,offline,time);
  const first=reserve(wave,offline,"express");
  recordAttempt(wave,offline,first.id,time+1,"transport_failure",null);
  const retry=reserve(wave,offline,"transport_retry",time+2);
  assert.equal(retry.retryOf,first.id);
  recordAttempt(wave,offline,retry.id,time+3,"transport_failure",null);
  assert.deepEqual(reserveAttempt(wave,offline,"transport_retry",time+4,est),{ok:false,reason:"retry_not_allowed"});
});

test("额度、输入、输出、截止、用户终止和晚到付费分开记录",()=>{
  for(const [stage,cost,next,stop] of [
    ["local",auth,est,"local_only"],
    ["development",null,est,"authorization_missing"],
    ["development",auth,{...est,inputTokens:1_200_001},"input_limit"],
    ["development",auth,{...est,outputTokens:200_001},"output_limit"],
    ["expanded",auth,{...est,costMicros:10_001},"cost_limit"],
  ] as const) {
    const wave=createCallBudget(stage,stage,cost);
    registerOpportunity(wave,"case",time);
    assert.deepEqual(reserveAttempt(wave,"case","express",time,next),{ok:false,reason:stop});
    assert.equal(waveUsage(wave).requests,0);
  }
  const wave=createCallBudget("development-3","development",auth);
  registerOpportunity(wave,"late",time);
  const attempt=reserve(wave,"late","express");
  assert.deepEqual(reserveAttempt(wave,"late","express",46_000,est),{ok:false,reason:"deadline"});
  closeOpportunity(wave,"late",46_000,"timed_out");
  assert.deepEqual(recordAttempt(wave,"late",attempt.id,46_100,"success",{inputTokens:99,outputTokens:30,costMicros:null}),
    {recorded:true,usable:false});
  assert.deepEqual(recordAttempt(wave,"late",attempt.id,46_100,"success",null),{recorded:false,usable:false});
  assert.deepEqual(waveUsage(wave),{requests:1,inputTokens:99,outputTokens:30,costMicros:25,unknownReceipts:1});
  assert.deepEqual(reserveAttempt(wave,"late","transport_retry",46_101,est),{ok:false,reason:"closed"});
  assert.equal(wave.opportunities[0]!.terminal?.outcome,"timed_out");
});
