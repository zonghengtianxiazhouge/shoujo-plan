import assert from "node:assert/strict";
import {commitPracticeChange,commitTownPractice,preparePracticeChange,prepareTownPractice} from "../../src/app/town-practice.ts";
import {MINUTE} from "../../src/life/types.ts";
import {readRuntimeCache,writeRuntimeCache} from "../../src/storage/schemas.ts";
import type {SimulationEngine} from "../../src/core/engine.ts";

type Args=Parameters<typeof prepareTownPractice>;
// All proposals cross the same serialized checkpoint. Advancing the live
// engine means taking a new checkpoint before submitting another change.
export function bench(town:Args[0],initial:SimulationEngine,timeline:Args[2]){
  let clock=0,engine=initial;
  const encode=()=>writeRuntimeCache({snapshot:engine.snapshot(),timeline,checkpointWallMs:clock,offline:{mode:"program"}});
  let raw=encode();
  const store={
    read:()=>raw,readAuthority:async()=>raw,
    async compareAndWrite(expected:string|null,next:string){assert.equal(raw,expected);raw=next;}
  };
  const commit=async(result:ReturnType<typeof commitTownPractice>)=>{
    const answer=await result;
    assert.ok(answer.status==="committed",answer.status);
    engine=answer.engine;
    assert.deepEqual(readRuntimeCache(raw).snapshot,engine.snapshot());
    return answer;
  };
  function proposal(actor:string,method:Args[4]){
    const draft=prepareTownPractice(town,engine,timeline,actor,method,method+"-propose",engine.nowMs+MINUTE);
    assert.ok(draft);
    return commit(commitTownPractice(town,store,draft,++clock));
  }
  function change(actor:string,method:Args[4],op:Parameters<typeof preparePracticeChange>[5]){
    const draft=preparePracticeChange(town,engine,timeline,actor,method,op,method+"-"+op,engine.nowMs+MINUTE);
    return commit(commitPracticeChange(town,store,draft,++clock));
  }
  return {proposal,change,store,get engine(){return engine;},sync(){clock++;raw=encode();},
    async shadow(actor:string,method:Args[4]){await proposal(actor,method);return change(actor,method,"shadow");}};
}
