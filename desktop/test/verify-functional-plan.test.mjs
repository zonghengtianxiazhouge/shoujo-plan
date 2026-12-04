import test from "node:test";
import assert from "node:assert/strict";
import {functionalPlan,runFunctionalJobs,nativeOnlyJob} from "../verify/functional-plan.mjs";
test("a full soak never shares the restart job; smoke omits only the soak",()=>{
  assert.deepEqual(functionalPlan("all",900),["interaction","native-files","model","restart","endurance","assets"]);
  assert.deepEqual(functionalPlan("all",0),["interaction","native-files","model","restart","assets"]);
  assert.deepEqual(functionalPlan("restart",900),["restart"]);
  assert.throws(()=>functionalPlan("endurance",0),/duration|soak/);
  assert.throws(()=>functionalPlan("typo",900),/Unknown/);
});
test("a failed check cannot suppress remaining independent functional launches",async()=>{
  const names=functionalPlan("all",900);
  for(const broken of names){const entered=[],failed=[];
    await runFunctionalJobs(names,async n=>{entered.push(n);if(n===broken)throw Error(n);},async(n,e)=>{assert.equal(e.message,n);failed.push(n);});
    assert.deepEqual(entered,names);assert.deepEqual(failed,[broken]);
  }
});
test("native-io opens exactly two distinct sequential top-level profiles and never starts the outer 3D interaction job",async()=>{
 const io=functionalPlan("native-io",900);
 assert.deepEqual(io,["native-files","model"]);assert.ok(io.every(nativeOnlyJob));assert.ok(!nativeOnlyJob("interaction"));
 assert.deepEqual(functionalPlan("native-files"),["native-files"]);assert.deepEqual(functionalPlan("model"),["model"]);
 for(const f of io)assert.equal(functionalPlan().filter(s=>s===f).length,1);
 let active=0;const ran=[];await runFunctionalJobs(io,async n=>{assert.equal(active,0);active++;ran.push(n);await Promise.resolve();active--;},e=>{throw Error(e);});assert.deepEqual(ran,io);
});
