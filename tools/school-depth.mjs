// Offline by default. One approved two-life trial, bounded across all waves.
// Every day is a barrier. A stopped or incomplete wave cannot be resubmitted.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,existsSync,mkdirSync,readdirSync} from "node:fs";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {interactionView} from "../src/interaction/state.ts";
import {ANSWER,ISSUE,records,stamp} from "../src/interaction/school-days.ts";
import {materials} from "../src/interaction/pair-life.ts";
import {portraitEdition} from "../src/interaction/school-hearing.ts";
import {pairView} from "../src/adapters/pair-runner.ts";
import {schoolWire,schoolConnection} from "./school-wire.mjs";
import {playerRuntime} from "../src/player/runtime.ts";
import {DAY_MS} from "../src/core/clock.ts";

const task=process.argv[2]??"dry",live=["read","week","extend","meeting"].includes(task);
assert.ok(live||task==="dry"||task==="replay"||task==="prepare");
const dist=new URL("../dist/",import.meta.url),dir=new URL(task==="dry"?"depth-dry/":"depth-live/",dist);
const file=f=>new URL(f,dir),read=f=>JSON.parse(readFileSync(file(f+".json"),"utf8"));
const write=(f,v)=>writeFileSync(file(f+".json"),typeof v==="string"?v:JSON.stringify(v));
mkdirSync(dir,{recursive:true});
const previous=readdirSync(dist).filter(n=>n.startsWith("pair-")&&existsSync(new URL(n+"/calls.json",dist)))
  .flatMap(n=>read("../"+n+"/calls"));
const cost=a=>a.reduce((s,c)=>s+(c.estimate??c.reserved),0);
assert.equal(previous.length,376);assert.equal(cost(previous).toFixed(7),"10.4508328");
const calls=existsSync(file("calls.json"))?read("calls"):[];
const risk=()=>cost(previous)+cost(calls);
const settled=c=>c.status==="completed"&&c.http===200&&Number.isFinite(c.estimate)&&!!c.usage&&typeof c.raw==="string";
assert.ok(previous.every(settled)&&calls.every(settled));
const town=officialTown(),life=town.config.life,policy=town.options.schoolPair;
const fresh=()=>readManualSave(playerRuntime(new Date(),()=>0,undefined,false,true).save());
const test=task==="read"||task==="prepare",replay=task==="replay",fork=task==="meeting";
const prior=task==="extend"?Number(process.argv[4]):0;
const days=task==="week"?7:task==="extend"?Number(process.argv[5]):replay?Number(process.argv[3]):1;
const routes=["A","B"];
if(task==="extend")assert.ok(Number.isInteger(prior)&&prior>=7&&days>prior);
assert.ok(Number.isInteger(days)&&days>0&&days<=14);
const opening=test||fork?null:replay||prior?readManualSave(readFileSync(file("opening.json"),"utf8")):fresh();
if(live){
  if(test)assert.equal(calls.length,0);
  else if(fork){
    assert.ok(!calls.some(c=>c.route==="fork"));
    const last=Math.max(...calls.map(c=>c.day??0));
    assert.ok(last>=7&&routes.every(k=>existsSync(file(k+"-"+last+".json"))));
  }else{
    assert.equal(calls.filter(c=>c.route==="trial").length,6);
    assert.ok(calls.every(c=>c.route==="trial"||c.day<=prior));
    if(prior)for(const r of routes)assert.ok(existsSync(file(r+"-"+prior+".json")));
  }
  writeFileSync(file("start-"+(test?"read":fork?"meeting":prior)+".json"),JSON.stringify({prior,days,cost:risk()}),{flag:"wx"});
}
const send=live?schoolConnection(process.argv[3]):null;
let failure;
const limit=test?11.35:30;
async function ask(r,meta){
  if(failure)throw Error("Stopped");
  try{
    assert.ok(["express","daily","story"].includes(r.task));
    const wire=schoolWire(r);
    if(!live){assert.equal(task,"prepare");return;}
    if(risk()+wire.reserved>limit)throw Error("budget");
    const entry={...meta,task:r.data.pair?"pair":r.task,reserved:wire.reserved};
    calls.push(entry);
    write("calls",calls);
    write("request-"+calls.length,wire.body);
    try{
      const response=await send(r,entry,wire);
      assert.ok(settled(entry));
      return response;
    }finally{
      write("calls",calls);
      if(test||!settled(entry)||calls.length%20===0)console.log(meta.route,meta.at,entry.task,entry.http,entry.status,entry.code,risk().toFixed(7));
    }
  }catch(err){
    failure??=err.code??err.name;
    if(err.message==="budget")failure="budget";
    throw err;
  }
}
function pair(parts){
  return {task:"express",system:parts.system,data:{pair:parts.data},prompt:JSON.stringify(parts.data),
    settings:{maxOutput:2048},signal:AbortSignal.timeout(60000)};
}
async function readTogether(){
  // Isolated reading. No real pupil is made to deliver this hypothetical line.
  const e=town.restore(fresh()),at=Date.UTC(2026,11,7,7,50);
  e.advanceVirtual(at-e.nowMs);
  for(const actor of policy.actors){
    const cue={actor,place:"classroom",at,id:"step-0",why:"meet",version:portraitEdition,peers:[],depth:0,reply:null,reminder:null};
    const {system}=materials(pairView(e),life,town.options,cue);
    const data={time:stamp(at),place:"高二教室",minutes:10,doing:["整理自己的桌面"],peers:[{id:"classmate",name:"同班同学"}],
      classmates:[{source:"亲耳听到的说法",time:stamp(at),text:"身旁的同学对你说：「啊，昨天我们几个说好今天早一点来布置后面的空墙，结果就我一个人来了。你看，连胶带都忘带了。」"}],
      now:"同学把一叠纸放在了旁边的桌上。再过十分钟晨读。你还没拿出自己的书。",choices:[],booked:[],revisions:[]};
    await ask(pair({system,data}),{route:"trial",actor,id:"wall",at:stamp(at)});
  }
  const context=read("../depth-control/contexts");
  let common;
  for(const id of ["original","revised"]){
    const e=town.restore(readManualSave(readFileSync(file("../depth-control/lead-"+id+".json"),"utf8")));
    const c=records(e).at(-1);
    assert.equal(c.actor,"lead");assert.ok(!c.thought);
    const m=materials(pairView(e),life,town.options,c);
    const captured=(id==="original"?context.same:context.after).lead;
    assert.equal(m.system,captured.system);assert.deepEqual(m.data,JSON.parse(captured.prompt));
    // Hold the next revision opportunity constant for this reading only.
    m.data.revisions=[];
    common??=m.data;assert.deepEqual(common,m.data);
    const res=await ask(pair(m),{route:"trial",id,actor:c.actor,at:stamp(c.at)});
    if(!live)continue;
    const result=JSON.parse(res.text);
    delete result.edit;
    e.runBehavior(ANSWER,{id:c.id,actor:c.actor,timeline:interactionView(e).timeline,cursor:e.historySize,result});
    e.advanceVirtual(60000);e.setPaused(true);
    const save=writeManualSave(e.snapshot());write("control-"+id,save);
    const row=records(town.restore(readManualSave(save))).at(-1);
    console.log(id,row.thought?.choice,row.delivery?.status);
  }
}
const line=r=>calls.flatMap((c,i)=>c.route===r&&c.day<=days?[{c,i:i+1}]:[]);
const world=route=>town.restore(prior?readManualSave(readFileSync(file(route+"-"+prior+".json"),"utf8")):structuredClone(opening));
function tapeEntry(p){
  if(!replay)return;
  const day=p.tape[p.cursor]?.c.day;
  if(day===undefined)return;
  const snap=readManualSave(readFileSync(file(p.route+"-"+day+".json"),"utf8"));
  return records(town.restore(snap)).at(-1)?.version;
}
async function run(){
  const progress=routes.map(route=>({route,e:world(route),cursor:0,tape:replay?line(route):[]}));
  if(!prior){
    assert.deepEqual(progress[0].e.snapshot(),progress[1].e.snapshot());
    if(!replay)write("opening",writeManualSave(opening));
  }
  for(let day=prior+1;day<=days;day++){
    if(live&&day>7){
      const daily=cost(calls.filter(c=>c.day))/Math.max(1,day-1);
      if(risk()+daily+.63>30){console.log("Paired stop",day-1,risk(),daily);break;}
    }
    const before=risk();
    const results=await Promise.allSettled(progress.map(async p=>{
      const {route,e}=p;
      // Both recordings crossed the same edition boundary after the first
      // week. New trials always use the current rules; replay never upgrades.
      const cue=tapeEntry(p);
      const session=bindMioSession(e,replay&&cue==="school-circle.v2"?
        {...town,options:{...town.options,schoolPair:{...policy,replayEdition:cue}}}:town);
      const respond=async r=>{
        const step=r.data.pair?records(e).at(-1):null;
        const meta={route,day,at:stamp(e.nowMs),...(step?{actor:step.actor,id:step.id,why:step.why}:{})};
        if(live)return ask(r,meta);
        if(replay){
          const {c,i}=p.tape[p.cursor++]??{};
          if(!c||c.at!==meta.at||c.day!==day||c.id!==meta.id||JSON.stringify(schoolWire(r).body)!==JSON.stringify(read("request-"+i))){
            failure="request mismatch "+route+" "+i;throw Error(failure);
          }
          return {text:c.raw};
        }
        schoolWire(r);
        return {text:JSON.stringify(step?{mind:"今天天气不错。",choice:"pass"}:r.task==="story"?
          {candidate:r.data.director.options[0].id,reason:"离线"}:r.task==="daily"?{diary:"今天。",refs:[],summaries:[]}:{say:"嗯。",refs:[]})};
      };
      session.ordinary({respond},true);session.enablePairs();
      try{await session.advance(DAY_MS);}finally{session.close();}
      assert.ok(!failure,failure);
      assert.equal(e.nowMs,opening.world.nowMs+day*DAY_MS);
      assert.ok(!Object.values(interactionView(e).turns).some(v=>v.input));
      e.setPaused(true);
      const f=route+"-"+day;
      const saved=writeManualSave(e.snapshot());
      if(replay)assert.deepEqual(JSON.parse(saved),read(f));
      else write(f,saved);
      p.e=town.restore(readManualSave(saved));
      assert.ok(!session.pairProblem,session.pairProblem);
    }));
    if(failure)throw Error(failure);
    for(const x of results)if(x.status==="rejected")throw x.reason;
    console.log(day,progress.map(p=>[p.route,records(p.e).length]),calls.length,(risk()-before).toFixed(6),risk().toFixed(7));
  }
  if(replay)for(const p of progress)assert.equal(p.cursor,p.tape.length);
}
async function contrast(){
  const {meeting}=await import("./school-reconsider.mjs");
  const scenes=meeting();
  assert.ok(risk()+scenes.reduce((s,x)=>s+schoolWire(pair(x.m)).reserved,0)<limit);
  for(const {e,cue,m,changed} of scenes){
    const id=changed?"applied":"held";
    e.runBehavior(ISSUE,cue);
    const result=await ask(pair(m),{route:"fork",actor:cue.actor,id,at:stamp(cue.at)});
    e.runBehavior(ANSWER,{id:cue.id,cursor:e.historySize,timeline:interactionView(e).timeline,actor:cue.actor,result:JSON.parse(result.text)});
    e.advanceVirtual(60000);e.setPaused(true);
    const save=writeManualSave(e.snapshot());write("meeting-"+id,save);
    const last=records(town.restore(readManualSave(save))).at(-1);
    console.log("Controlled",id,stamp(cue.at),last.thought?.choice,last.thought?.peer,last.delivery?.status);
  }
}
try{if(test)await readTogether();else if(fork)await contrast();else await run();}
catch(err){if(!live)throw err;console.error("STOP",failure??err.name,calls.length,risk().toFixed(7));process.exitCode=1;}
