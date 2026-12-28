import { test } from "node:test";
import { diary } from "../../src/model/language.ts";
import assert from "node:assert/strict";
import { hearingStudy } from "../fixtures/mechanism-town.ts";
import { pairRunner } from "../fixtures/pair-runner.ts";
import { personalScenes,records,scenes,socialEvidence,note,START,ISSUE,ANSWER } from "../../src/interaction/school-days.ts";
import { heardBy,privateReadings } from "../../src/interaction/school-hearing.ts";
import { storyView } from "../../src/story/runtime.ts";
import { MINUTE } from "../../src/life/types.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";

const town=hearingStudy(),life=town.config.life;
const start=()=>{
  const e=town.start(undefined,"aoniwa");
  e.advanceVirtual(Date.UTC(2026,11,9,7,57)-e.nowMs);
  return e;
};
const load=(e:SimulationEngine)=>town.restore(readManualSave(writeManualSave(e.snapshot())));
const state=(e:SimulationEngine,id:string)=>personalScenes(records(e),life,storyView(e),e.nowMs,id);
const publicView=(e:SimulationEngine)=>scenes(records(e),life,storyView(e),e.nowMs);
const say=(peer:string,line:string,floor="ask",scope="near")=>({choice:"talk",peer,say:line,floor,scope});
type Reply=Record<string,unknown>;
function connect(e:SimulationEngine,respond:(id:string,d:ReturnType<typeof JSON.parse>,actor:string)=>Reply){
  const r=pairRunner(e,town.options);
  r.enable({async respond(req){
    const t=records(e).at(-1)!;
    return {text:JSON.stringify({mind:"私人想法"+t.actor,...respond(t.id,JSON.parse(req.prompt),t.actor)})};
  }});
  return r;
}

function repeat(e:SimulationEngine){
  const file=writeManualSave(e.snapshot());
  const roundTrip=town.restore(readManualSave(file));
  assert.equal(writeManualSave(roundTrip.snapshot()),file);
  const replay=start();
  for(const event of roundTrip.snapshot().journal){
    if(event.kind!=="behavior"||![START,ISSUE,ANSWER].includes(event.id))continue;
    replay.advanceVirtual(event.atMs-replay.nowMs);
    replay.runBehavior(event.id,event.payload);
    replay.advanceVirtual(0);
  }
  assert.deepEqual(records(replay),records(roundTrip));
  return records(roundTrip);
}
function library(stance:string){
  const actions:Record<string,Reply>={
    "step-0":say("chinatsu","有两本。","ask","only"),
    "step-1":say("lead","两本都要吗？"),
    "step-2":{choice:stance,take:{ref:"step-1",idea:"我猜她已经借过了",keep:true}},
    "step-3":say("chinatsu","先放在这里吧。"),
    "step-4":{...say("lead","只是挑了两本，还没借。"),relay:{kind:"correct",ref:"step-0"}},
    "step-5":say("chinatsu","好。","end")
  };
  const speak=(id:string,d:ReturnType<typeof JSON.parse>,actor:string)=>{
    if(actor==="rina"){
      assert.equal(d.currentLine.ref,"step-1");
      assert.doesNotMatch(JSON.stringify(d),/有两本。|私人想法/);
    }
    return actions[id]!;
  };
  return speak;
}

for(const stance of ["listen","ignore","leave"])test("旁听意愿 "+stance+"：只在允许听取后得到纠正，不能改档扩大听众",async()=>{
  const e=start(),speak=library(stance);
  const first=connect(e,speak);
  await first.drain();e.advanceVirtual(MINUTE);await first.drain();first.stop();
  const after=load(e);
  after.advanceVirtual(MINUTE);
  const next=connect(after,speak);
  await next.drain();next.stop();
  const rows=repeat(after);
  assert.equal(rows.length,6);
  assert.ok(rows.every(row=>!heardBy(row).includes("shiori")));
  assert.deepEqual(heardBy(rows[0]!),["chinatsu"]);
  const rina=socialEvidence(rows,life,storyView(after),after.nowMs,"rina");
  const permitted=stance==="listen";
  assert.deepEqual([heardBy(rows[4]!).includes("rina"),state(after,"rina").some(x=>x.text.includes("还没借")),
    rina.some(x=>x.ref==="step-4")],[permitted,permitted,permitted]);
  assert.deepEqual(privateReadings(rows,"lead"),[]);
  assert.equal(privateReadings(rows,"rina")[0]?.keep,true);
  assert.doesNotMatch(JSON.stringify(publicView(after)),/私人想法|有两本。|已经借过了/);
  const noList=structuredClone(rows[0]!);
  delete noList.delivery!.listeners;
  assert.deepEqual(heardBy(noList),[],"指名交谈不能单独证明对方听见");
  const bad=after.snapshot();
  const entry=bad.journal.find(x=>x.id===note&&(x.payload as {id:string}).id==="step-0"&&"delivery" in (x.payload as object))!;
  const delivery=(entry.payload as {delivery:{listeners?:string[]}}).delivery;
  delete delivery.listeners;
  assert.throws(()=>town.restore(bad),/接收人/);
  delivery.listeners=["chinatsu","shiori"];
  assert.throws(()=>town.restore(bad),/接收人/);
});

test("转述的听众只能接到新说法，插话不能代答",async()=>{
  const e=start();
  const prompt=(id:string,d:ReturnType<typeof JSON.parse>,actor:string)=>{
    if(id==="step-0")return say("chinatsu","我本来想看的那本放回架子了。","ask","only");
    if(id==="step-1")return {...say("lead","没选到合适的？"),relay:{ref:"step-0",kind:"retell"}};
    if(id==="step-2"){
      assert.equal(actor,"rina");
      assert.equal(d.classmates[0].source,"在旁听到的说法（转述）");
      assert.doesNotMatch(JSON.stringify(d),/放回架子了/);
      return {...say("chinatsu","你们说的是哪一本？"),take:{ref:"step-1",idea:"她可能在找书。",keep:false}};
    }
    if(id==="step-3")return {...say("rina","她还在挑。"),relay:{ref:"step-0",kind:"retell"}};
    if(id==="step-4"){
      assert.equal(d.invitation,null);
      return {choice:"accept",peer:"chinatsu",say:"我替她答应。",take:{ref:"step-0",idea:"冒用",keep:false}};
    }
    return {choice:"pass"};
  };
  const run=connect(e,prompt);
  for(let round=0;round<3;round++){
    await run.drain();
    e.advanceVirtual(MINUTE);
  }
  run.stop();
  const rows=records(load(e)),listener=rows[2]!,response=rows[4]!;
  assert.deepEqual([listener.why,listener.delivery?.status],["listen","heard"]);
  for(const field of ["action","take"] as const)assert.ok(response.thought?.ignored?.includes(field));
  assert.equal(response.delivery?.booking,null);
  assert.doesNotMatch(JSON.stringify(state(e,"shiori")),/我替她答应|放回架子了|她可能在找书/);
});

test("要求保密不转发原话，仍记得本人的私人判断",async()=>{
  const e=start();
  const script:Reply[]=[say("chinatsu","给你一个惊喜。","ask","only"),{...say("lead","听说有人准备了惊喜。"),
    take:{ref:"step-0",idea:"想保密。",keep:true},relay:{ref:"step-0",kind:"retell"}}];
  const r=connect(e,id=>script[Number(id.slice(5))]??{choice:"pass"});
  await r.drain();e.advanceVirtual(MINUTE);await r.drain();r.stop();
  const after=load(e),rows=records(after),second=rows[1]!;
  assert.ok(second.thought?.ignored?.includes("relay"));
  assert.deepEqual([second.thought?.say,heardBy(second)],[null,[]]);
  assert.equal(privateReadings(rows,"chinatsu")[0]?.keep,true);
  assert.doesNotMatch(JSON.stringify([publicView(after),state(after,"rina")]),/惊喜|想保密/);
});

test("多人摘要的例外只认冻结来源；正文和摘要各自核验",()=>{
  const ids=Array.from({length:9},(_,i)=>"step-"+i);
  const permit=new Set(["step-2"]);
  const entry=(refs:string[],full=false)=>({diary:"这几件事碰到一块了。",refs:full?ids:[],summaries:[{text:"经过",refs}]});
  const valid=entry(ids,true);
  assert.deepEqual(diary(valid,ids,true,permit),valid);
  for(const missing of [undefined,new Set(["other"])])assert.throws(()=>diary(valid,ids,true,missing),/超出预算/);
  for(const [ref,error] of [["other",/可见证据/],["step-2",/重复引用/]] as const){
    assert.throws(()=>diary(entry([...ids.slice(1),ref]),ids,true,permit),error);
  }
});
