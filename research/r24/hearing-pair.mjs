import assert from "node:assert/strict";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { client, requestForApi } from "../r23/api.mjs";
import { mockSettings } from "../../src/model/tasks.ts";
import { kinds, modelJson } from "../../src/model/language.ts";
import { revisedHearing } from "../../src/model/speech-scope.ts";
import { repetitions, shuffled, explorationSeed } from "./plan.mjs";

const original=(await readFile(new URL("../r23/evidence/trajectory/requests.jsonl",import.meta.url),"utf8"))
  .split("\n").filter(Boolean).map(JSON.parse).find(row=>row.id==="day2-1.V2.understand").request;
const frozen={task:"understand",data:JSON.parse(original.input[1].content),system:original.input[0].content,
  prompt:original.input[1].content,settings:mockSettings};
const edited={...frozen,system:frozen.system.replace("逐字摘取、省略空类。","逐字摘取，混合时三个数组必须齐全，空类写 []。")};
const api=requestForApi(frozen,kinds);
assert.deepEqual(api,original);
assert.deepEqual({...requestForApi(edited,kinds),input:api.input},api);
assert.notEqual(edited.system,frozen.system);
const schedule=shuffled(Array.from({length:repetitions},(_,i)=>[
  {id:"old-"+(i+1),req:frozen},{id:"aligned-"+(i+1),req:edited},
]).flat(),explorationSeed);
const [mode,out]=process.argv.slice(2);
if(mode==="offline"){
  console.log("固定旧请求逐字段一致；新组只改混合范围的空数组说明；两组各 3 次。");
} else {
  assert.equal(mode,"luna");
  assert.ok(out);
  await mkdir(out);
  const log=(name,value)=>appendFile(join(out,name+".jsonl"),JSON.stringify(value)+"\n");
  const service=client(log,kinds);
  // Dispatch in registered order, with no retries or discarded attempts.
  await Promise.all(schedule.map(async ({id,req})=>{
    try{
      const value=await service.call(id,{...req,signal:new AbortController().signal});
      const decoded=revisedHearing(modelJson(value.text),frozen.data.original);
      await log("outcome",{id,decoded});
      console.log(id+" complete");
    }catch(e){await log("outcome",{id,error:e.message});console.error(id+" "+e.message);}
  }));
  if(service.blocked())process.exitCode=1;
}
