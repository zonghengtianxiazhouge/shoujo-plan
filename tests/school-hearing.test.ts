import { test } from "node:test";
import { diary } from "../src/model/language.ts";
import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { pairRunner } from "../src/adapters/pair-runner.ts";
import { personalScenes,records,scenes,socialEvidence,note,START,ISSUE,ANSWER } from "../src/interaction/school-days.ts";
import { heardBy,privateReadings } from "../src/interaction/school-hearing.ts";
import { storyView } from "../src/story/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import type { SimulationEngine } from "../src/core/engine.ts";

const town=officialTown(),life=town.config.life;
const start=()=>{
  const e=town.start(undefined,"school");
  e.advanceVirtual(Date.UTC(2026,11,9,7,50)-e.nowMs);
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

test("旁听者可以留下、忽略或退出；迟到者只得到到场后那句，收档不能扩大听众",async()=>{
  for(const stance of ["listen","ignore","leave"]){
    const e=start(),actions:Record<string,Reply>={
      "step-0":say("chinatsu","有两本。","ask","only"),
      "step-1":say("lead","两本都要吗？"),
      "step-2":{choice:stance,take:{ref:"step-1",idea:"我猜她已经借过了",keep:true}},
      "step-3":say("chinatsu","先放在这里吧。"),
      "step-4":{...say("lead","只是挑了两本，还没借。"),relay:{kind:"correct",ref:"step-0"}},
      "step-5":{choice:"listen"},
      "step-6":say("chinatsu","好。","end")
    };
    const speak=(id:string,d:ReturnType<typeof JSON.parse>,actor:string)=>{
      if(actor==="rina"){
        assert.equal(d.currentLine.ref,"step-1");
        assert.doesNotMatch(JSON.stringify(d),/有两本。|私人想法/);
      }
      if(actor==="shiori"){
        assert.equal(d.currentLine.ref,"step-4");
        assert.deepEqual(d.classmates.map((x:{id:string})=>x.id),["step-4"]);
        assert.doesNotMatch(JSON.stringify(d),/先放在这里吧|私人想法|已经借过了|step-0/);
      }
      return actions[id]!;
    };
    const r=connect(e,speak);
    await r.drain();e.advanceVirtual(MINUTE);await r.drain();r.stop();
    const after=load(e);
    after.advanceVirtual(MINUTE);await connect(after,speak).drain();
    const rows=records(load(after));
    assert.equal(rows.length,7);
    const arrived=after.snapshot().journal.find(h=>{
      if(h.id!=="life.action")return false;
      const f=h.payload as import("../src/life/types.ts").Fact;
      return f.actor==="shiori"&&f.action==="walk"&&f.place==="classroom"&&f.phase==="complete"&&h.atMs>=rows[0]!.at;
    });
    assert.ok(arrived&&arrived.atMs>rows[3]!.delivery!.at&&arrived.atMs<=rows[4]!.delivery!.at);
    assert.deepEqual(heardBy(rows[0]!),["chinatsu"]);
    assert.equal(heardBy(rows[4]!).includes("rina"),stance==="listen");
    assert.equal(state(after,"rina").some(x=>x.text.includes("还没借")),stance==="listen");
    assert.equal(socialEvidence(rows,life,storyView(after),after.nowMs,"rina").some(x=>x.ref==="step-4"),stance==="listen");
    assert.deepEqual(privateReadings(rows,"lead"),[]);
    assert.equal(privateReadings(rows,"rina")[0]?.keep,true);
    assert.doesNotMatch(JSON.stringify(publicView(after)),/私人想法|有两本。|已经借过了/);
    const bad=after.snapshot();
    const h=bad.journal.find(x=>x.id===note&&(x.payload as {id:string}).id==="step-0"&&"delivery" in (x.payload as object))!;
    (h.payload as {delivery:{listeners:string[]}}).delivery.listeners.push("shiori");
    assert.throws(()=>town.restore(bad),/接收人/);
    const replay=start();
    for(const h of after.snapshot().journal)if(h.kind==="behavior"&&[START,ISSUE,ANSWER].includes(h.id)){
      replay.advanceVirtual(h.atMs-replay.nowMs);replay.runBehavior(h.id,h.payload);replay.advanceVirtual(0);
    }
    assert.deepEqual(records(replay),rows);
  }
});

test("插话不是代答，转述只给新说法，不能借听到的邀请替另一个人答应",async()=>{
  const e=start();
  const r=connect(e,(id,d,actor)=>{
    if(id==="step-0")return say("chinatsu","我本来想看的那本放回架子了。","ask","only");
    if(id==="step-1")return {...say("lead","没选到合适的？"),relay:{ref:"step-0",kind:"retell"}};
    if(id==="step-2"){
      assert.equal(actor,"rina");
      assert.equal(d.classmates[0].source,"在旁听到的说法（转述）");
      assert.doesNotMatch(JSON.stringify(d),/放回架子了/);
      return {...say("chinatsu","你们说的是哪一本？"),take:{ref:"step-1",idea:"她可能在找书。",keep:false}};
    }
    if(id==="step-3")return {...say("rina","她还在挑。"),relay:{ref:"step-0",kind:"retell"}};
    if(actor==="shiori"){
      assert.equal(d.invitation,null);
      return {choice:"accept",peer:"chinatsu",say:"我替她答应。",take:{ref:"step-0",idea:"冒用",keep:false}};
    }
    return {choice:"pass"};
  });
  for(let i=0;i<3;i++){await r.drain();e.advanceVirtual(MINUTE);}
  const rows=records(load(e));
  assert.equal(rows[2]?.why,"listen");
  assert.equal(rows[2]?.delivery?.status,"heard");
  assert.ok(rows[4]?.thought?.ignored?.includes("action")&&rows[4]?.thought?.ignored?.includes("take"));
  assert.equal(rows[4]?.delivery?.booking,null);
  assert.doesNotMatch(JSON.stringify(state(e,"shiori")),/我替她答应|放回架子了|她可能在找书/);
});

test("标为保密的转述整句不投递；私人判断仍在本人读档后保留",async()=>{
  const e=start();
  const r=connect(e,id=>{
    if(id==="step-0")return say("chinatsu","给你一个惊喜。","ask","only");
    if(id==="step-1")return {...say("lead","听说有人准备了惊喜。"),
      take:{ref:"step-0",idea:"想保密。",keep:true},relay:{ref:"step-0",kind:"retell"}};
    return {choice:"pass"};
  });
  await r.drain();e.advanceVirtual(MINUTE);await r.drain();r.stop();
  const after=load(e),rows=records(after);
  assert.ok(rows[1]?.thought?.ignored?.includes("relay"));
  assert.equal(rows[1]?.thought?.say,null);
  assert.deepEqual(heardBy(rows[1]!),[]);
  assert.equal(privateReadings(rows,"chinatsu")[0]?.keep,true);
  assert.doesNotMatch(JSON.stringify([publicView(after),state(after,"rina")]),/惊喜|想保密/);
});

test("涉及多人原话的九项摘要仍限冻结来源，不扩大普通日记、重复或越权引用",()=>{
  const refs=Array.from({length:9},(_,i)=>"step-"+i);
  const page=(refs:string[])=>({diary:"这几件事碰到一块了。",refs,summaries:[{text:"经过",refs}]});
  const shared=new Set(["step-2"]);
  assert.deepEqual(diary(page(refs),refs,true,shared),page(refs));
  assert.throws(()=>diary(page(refs),refs,true),/超出预算/);
  assert.throws(()=>diary(page(refs),refs,true,new Set(["other"])),/超出预算/);
  const onlySummary=(r:string[])=>({...page(r),refs:[]});
  assert.throws(()=>diary(onlySummary([...refs.slice(1),"other"]),refs,true,shared),/可见证据/);
  assert.throws(()=>diary(onlySummary([...refs.slice(1),"step-2"]),refs,true,shared),/重复引用/);
});
