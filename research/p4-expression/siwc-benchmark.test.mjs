import assert from "node:assert/strict";
import test from "node:test";
import {runBatch} from "./siwc-benchmark.mjs";
const rows = ["A","B","C","D"].map(arm=>({caseId:"demo",arm,prompt:"合成测试资料"}));
const fake=(sharing=true, fail=0)=> {
  let calls=0, discovery=0;
  return {
    get calls(){return calls},get discovery(){return discovery},
    getSession:async()=>({sharing}),
    listModels:async()=>{discovery++;return [{slug:"same"}]},
    streamResponse:async ({input,instructions,model,onDelta})=>{
      assert.equal(input[0].content,rows[0].prompt);assert.ok(instructions);assert.equal(model,"same");
      calls++;
      if (calls===fail) throw Object.assign(Error("SECRET"),{code:"subscription_sharing_usage_limit_exceeded"});
      onDelta("测");return {text:"测试"};
    },
  };
};
test("identity alone never queries models or sends an inference request",async()=>{
  const c=fake(false);await assert.rejects(runBatch(c,rows,{model:"same"}),/NOT_GRANTED/);
  assert.equal(c.calls,0);assert.equal(c.discovery,0);
});
test("bounded official route, same model, times known and token counts absent",async()=>{
  const c=fake();let r=await runBatch(c,rows,{model:"same",limit:2});
  assert.equal(c.calls,2);assert.deepEqual(r.results.map(v=>v.arm),["A","B"]);
  assert.ok(r.results.every(x=>x.totalMs>=x.ttftMs&&x.inputTokens===null&&x.cachedInputTokens===null));
  await assert.rejects(runBatch(c,rows,{model:"same",limit:9}),/只允许/);
});
test("limit stops batch immediately without retry, billing fallback or raw errors",async()=>{
  const c=fake(true,2), r=await runBatch(c,rows,{model:"same"});
  assert.equal(c.calls,2);assert.equal(r.results.length,1);
  assert.equal(r.stopped.code,"subscription_sharing_usage_limit_exceeded");assert.ok(!JSON.stringify(r).includes("SECRET"));
});
