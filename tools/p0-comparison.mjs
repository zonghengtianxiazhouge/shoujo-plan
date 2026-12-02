import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";

// The same input runs against either the pinned original worktree or this branch.
// Usage: node tools/p0-comparison.mjs [source-directory] [output-file]
const source=resolve(process.argv[2]??"."), output=resolve(process.argv[3]??"research/p0/after.json");
const from=(file)=>import(pathToFileURL(resolve(source,file)).href);
const {officialTown}=await from("src/app/town-session.ts");
const {bindMioSession}=await from("src/app/mio-session.ts");
const {DAY_MS}=await from("src/core/clock.ts");
const {interactionView}=await from("src/interaction/state.ts");
const {storyView}=await from("src/story/runtime.ts");
const {townInteractionMock}=await from("src/model/town-mock.ts");
const def=officialTown(),engine=def.start(20261206),session=bindMioSession(engine,def);
let storyCalls=0;
const candidate={candidate:{activity:"reading",earliest:960,latest:1080}};
session.ordinary({async respond(request){
  if(request.task==="story") {storyCalls++;return {text:JSON.stringify(candidate)};}
  return townInteractionMock.respond(request);
}},true);
await session.advance(3*DAY_MS); session.close();
const state=interactionView(engine),story=storyView(engine);
const modelIds=Object.keys({...story.active,...story.archive}).filter(id=>id.startsWith("model-"));
const report={base:execFileSync("git",["rev-parse","HEAD"],{cwd:source,encoding:"utf8"}).trim(),
  workingTreeModified:!!execFileSync("git",["status","--porcelain"],{cwd:source,encoding:"utf8"}).trim(),
  mode:"deterministic protocol fixture; not live model",seed:20261206,virtualDays:3,candidate,storyCalls,
  storyJobs:Object.values(state.jobs).filter(job=>job.task==="story"),modelChains:modelIds,
  modelFacts:story.facts.filter(f=>modelIds.includes(f.chain)),dependencyPresent:Object.hasOwn(state,"dependency")};
await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify({output,storyCalls,jobs:report.storyJobs.map(j=>[j.id,j.status]),chains:modelIds,
  actualOutcomes:report.modelFacts.map(f=>f.tag),dependencyPresent:report.dependencyPresent}));
