import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { DAY_MS } from "../src/core/clock.ts";
import { interactionLife, interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { createInteractionRegistry, startInteractionWorld, restoreInteractionWorld } from "../src/interaction/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { mockSettings } from "../src/model/tasks.ts";
import type { Task } from "../src/model/language.ts";

const start={seed:20261201,startMs:Date.UTC(2026,11,7,7)},days=90,checkpointDay=45;
const life=interactionLife(), options=interactionOptions();
const registry=createInteractionRegistry(life,campusStories(),options);
const actors=Object.keys(life.actors);
let attempts=0;
globalThis.fetch=async()=>{attempts++;throw Error("离线回放禁止联网");};

function open(){
  const e=startInteractionWorld(registry,start);
  e.setRate("offline",1);
  return e;
}
function reopen(e:ReturnType<typeof open>){
  const encoded=writeManualSave(e.snapshot());
  const restored=restoreInteractionWorld(registry,life,options,readManualSave(encoded));
  assert.equal(writeManualSave(restored.snapshot()),encoded);
  return restored;
}
function pagesAt(e:ReturnType<typeof open>,elapsed:number){
  const pages=Object.values(interactionView(e).pages);
  assert.equal(pages.length,elapsed*actors.length);
  for(const actor of actors){
    const calendar=pages.filter(p=>p.actor===actor).map(p=>p.day).sort((a,b)=>a-b);
    assert.equal(calendar.length,elapsed);
    assert.ok(calendar.every((day,i)=>day===calendar[0]!+i));
  }
  return pages;
}
const direct=open();
direct.advanceVirtual(days*DAY_MS);
let split=open();
for(let day=1;day<=days;day++){
  split.catchUp(DAY_MS);
  assert.equal(split.nowMs,start.startMs+day*DAY_MS);
  if(day===checkpointDay){
    assert.ok(pagesAt(split,day).every(p=>p.result===null));
    split=reopen(split);
  }
}
assert.deepEqual(split.snapshot(),direct.snapshot());
const pending=pagesAt(split,days);
assert.ok(pending.every(page=>page.result===null));

const calls:Record<Task,number>={understand:0,express:0,daily:0,story:0};
async function drain(e:ReturnType<typeof open>){
  const runner=new InteractionRunner(e,options,{defaults:mockSettings},{mock:{async respond(q){
    calls[q.task]++;
    return interactionMock.respond(q);
  }}});
  try{await runner.run();}finally{runner.close();}
}
await drain(split);
const filled=pagesAt(split,days);
for(const page of filled){
  assert.ok(page.result?.mode==="mock"&&page.result.diary.trim());
}
assert.equal(calls.daily,pending.length);
const loaded=reopen(split);
await drain(loaded);
assert.equal(calls.daily,pending.length,"存读后重复写日记");
assert.deepEqual(interactionView(loaded).pages,interactionView(split).pages);
assert.equal(attempts,0);
const settled=interactionView(loaded);
const report={start,days,actors,checkpointDay,offlineNetworkCalls:attempts,purePending:pending.length,pureDiaries:0,
  mockDiaries:filled.length,mockCalls:calls,expiredStories:Object.values(settled.jobs).filter(j=>j.task==="story"&&j.status==="expired").length,
  memories:Object.fromEntries(Object.entries(settled.memories).map(([actor,items])=>[actor,items.length])),
  replay:{continuousVsSplit:"identical",afterDiaryRestore:"identical",rerunDailyCalls:calls.daily-filled.length}};
await mkdir("dist/p4-evidence",{recursive:true});
await writeFile("dist/p4-evidence/90-days.json",JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report));
