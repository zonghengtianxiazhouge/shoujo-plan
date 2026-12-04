import test from "node:test";
import assert from "node:assert/strict";
import {functionalPlan,runFunctionalJobs} from "../verify/functional-plan.mjs";
test("a full soak never shares the restart job; smoke omits only the soak",()=>{
  assert.deepEqual(functionalPlan("all",900),["interaction","restart","endurance","assets"]);
  assert.deepEqual(functionalPlan("all",0),["interaction","restart","assets"]);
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
