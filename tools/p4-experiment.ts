import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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

const start={seed:20261201,startMs:Date.UTC(2026,11,7,7)};
let networkAttempts=0;
globalThis.fetch=async()=>{networkAttempts++;throw new Error("离线实验禁止联网");};
const life=interactionLife(), options=interactionOptions(), registry=createInteractionRegistry(life,campusStories(),options);
const direct=startInteractionWorld(registry,start);
direct.setRate("offline",1);
const initial=direct.snapshot();
direct.advanceVirtual(90*DAY_MS);
let split=restoreInteractionWorld(registry,life,options,initial);
for(let d=0;d<90;d++) {
  split.catchUp(DAY_MS);
  if(d===44) split=restoreInteractionWorld(registry,life,options,readManualSave(writeManualSave(split.snapshot())));
}
const expected=direct.snapshot(), actual=split.snapshot();
const digest=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
assert.equal(digest(actual),digest(expected));
const pages=Object.values(interactionView(split).pages);
assert.equal(pages.length,180);
assert.ok(pages.every(p=>p.result===null));
const calls:Record<Task,number>={understand:0,express:0,daily:0,story:0};
const runner=new InteractionRunner(split,options,{defaults:mockSettings},{mock:{async respond(q){
  calls[q.task]++; return interactionMock.respond(q);
}}});
await runner.run(); runner.close();
const settled=interactionView(split);
assert.equal(calls.daily,180);
assert.equal(Object.values(settled.pages).filter(p=>p.result?.mode==="mock").length,180);
const loaded=restoreInteractionWorld(registry,life,options,readManualSave(writeManualSave(split.snapshot())));
assert.equal(digest(loaded.snapshot()),digest(split.snapshot()));
assert.equal(networkAttempts,0);
const report={start,days:90,actors:Object.keys(life.actors),checkpointDay:45,offlineNetworkCalls:networkAttempts,
  purePending:pages.length,pureDiaries:pages.filter(p=>p.result).length,mockDiaries:calls.daily,mockCalls:calls,expiredStories:Object.values(settled.jobs)
    .filter(j=>j.task==="story" && j.status==="expired").length,worldDigest:digest(expected),segmentedDigest:digest(actual),
  roundTripDigest:digest(loaded.snapshot()),memories:Object.fromEntries(Object.entries(settled.memories).map(([id,m])=>[id,m.length]))};
await mkdir("dist/p4-evidence",{recursive:true});
await writeFile("dist/p4-evidence/90-days.json",JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report));
