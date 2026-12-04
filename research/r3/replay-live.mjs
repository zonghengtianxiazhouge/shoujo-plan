import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { officialTown } from "../../src/app/town-session.ts";
import { reconsiderLife } from "../../src/life/runtime.ts";
import { mechanisms } from "../../src/r3/types.ts";
import { decodeCandidate, submitCognitive, ticket } from "../../src/r3/runtime.ts";
import { installStudyFixture } from "./study-fixture.mjs";

const [dir,out]=process.argv.slice(2);
if(!dir || !out) throw Error("用法：node research/r3/replay-live.mjs <实际调用目录> <对照输出文件>");
const read=async name=>readFile(join(dir,name),"utf8");
const manifest=JSON.parse(await read("manifest.json"));
const result=JSON.parse(await read("result.json"));
const decodeRows=x=>x.trim().split("\n").filter(Boolean).map(JSON.parse);
const calls=decodeRows(await read("calls.jsonl"));
const real=calls.filter(x=>x.program?.status==="accepted");
const def=officialTown({r3:mechanisms});
const deliver=manifest.assessment===undefined?null:installStudyFixture(def);
def.registry.registerBehavior({id:"r3.lab-wake",run(ctx,actor){
  if(typeof actor!=="string"||!Object.hasOwn(def.config.life.actors,actor)) throw Error("留出实验唤醒角色不合法");
  reconsiderLife(ctx,actor,"r3-cognitive-candidate");
}});
const baseline=def.start(manifest.seed,true), matched=def.start(manifest.seed,true), replay=def.start(manifest.seed,true);
if(manifest.ruleset&&manifest.ruleset!==replay.snapshot().world.ruleset) throw Error("请在记录所用的规则版本重放");
const engines=[baseline,matched,replay];
if(deliver) for(const e of engines){e.advanceVirtual(manifest.start-e.nowMs);deliver(e,manifest.assessment);}
for(const x of real){
  for(const e of engines) if(!e.ended)e.advanceVirtual(x.at-e.nowMs);
  for(const e of [matched,replay]) if(e.ended) throw Error("模型时间线提前结束");
  const t=ticket({nowMs:replay.nowMs,getAttribute:id=>replay.attribute(id)},x.actor);
  if(!t||t.ticket!==x.ticket) throw Error("真实结果的工作票无法重放："+x.ticket);
  submitCognitive(replay,t,decodeCandidate(JSON.parse(x.raw)));
  matched.runBehavior("r3.lab-wake",x.actor);
}
for(const e of engines) if(!e.ended)e.advanceVirtual(manifest.until-e.nowMs);
const identity=r=>[r.atMs,r.payload.actor,r.payload.action,r.payload.phase,r.payload.place,r.payload.destination??null];
const actionRows=r=>r.filter(x=>x.atMs>=manifest.start&&x.id==="life.action").map(identity);
const action=e=>actionRows(e.historyTail(e.historySize));
const actual=actionRows(decodeRows(await read("model.jsonl")));
const exact=JSON.stringify(actual)===JSON.stringify(action(replay));
if(!exact) throw Error("实际动作流不能精确重放");
function compare(a,b){
  const ak=new Set(a.map(x=>JSON.stringify(x))), bk=new Set(b.map(x=>JSON.stringify(x)));
  const onlyA=a.filter(x=>!bk.has(JSON.stringify(x))), onlyB=b.filter(x=>!ak.has(JSON.stringify(x)));
  const counts=(items)=>Object.fromEntries([...new Set(items.map(x=>x[1]))].map(a=>[a,items.filter(x=>x[1]===a).length]));
  return {total:[a.length,b.length],only:[onlyA.length,onlyB.length],byActor:[counts(onlyA),counts(onlyB)],
    firstDifferences:[onlyA.slice(0,12),onlyB.slice(0,12)]};
}
const stats={manifest,calls:result.calls,accepted:real.length,exact,unmatched:compare(action(baseline),actual),
  equalDecisionTiming:compare(action(matched),actual),
  note:"比较虚拟时刻、角色、动作、阶段、地点和目的地，去掉内部编号；只唤醒的对照在完全相同的模型提交时间重算，不采用模型内容。"};
await writeFile(out,JSON.stringify(stats,null,2));
console.log(JSON.stringify({exact,baseline:stats.unmatched.only,equalTiming:stats.equalDecisionTiming.only}));
