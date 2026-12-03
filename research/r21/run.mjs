import assert from "node:assert/strict";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { officialTown } from "../../src/app/town-session.ts";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { experimentalAppraisal } from "../../src/interaction/appraisal.ts";
import { naturalVoice } from "../../src/model/natural-voice.ts";
import { BEGIN,WORK,interactionView } from "../../src/interaction/state.ts";
import { command } from "../../src/interaction/runtime.ts";
import { interactionMock } from "../../src/model/interaction-mock.ts";
import { kinds,modelJson } from "../../src/model/language.ts";
import { scopedMeanings } from "../../src/model/speech-scope.ts";
import { decodeTurnExpression } from "../../src/model/persona-expression.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import { townStart } from "../../src/content/town/simulation.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { fixture,development,holdout,longScript,followupHistory,followupScript,moodFollowup,sleepCases,MIN,seed } from "./fixtures.mjs";

const models={luna:{model:"gpt-6-luna",effort:"high"},sol:{model:"gpt-6.2-sol",effort:"low"},
  nano:{model:"gpt-5.4-nano-2026-03-17",effort:"none"}};
const lane={A:null,B:"profile",C:"context",D:"intent",E:"profile",F:"context",X:"context",C2:"context"};
const initialReview="738017cf679fdd5f4981699afda38522db490b87";
const mediumTargets=new Map([["l12","F"],["l49","C"]]);
const [mode,suite,out,armArg,...filter]=process.argv.slice(2);
if(!out||!["program",...Object.keys(models)].includes(mode)||!["development","holdout","long","archived-c","continuation","sleep","medium"].includes(suite))
  throw Error("用法：node research/r21/run.mjs <program|luna|sol|nano> <development|holdout|long|archived-c|continuation|sleep|medium> <新目录> [A,C,D,E,F] [情境…]");
const continuous=["long","continuation","medium"].includes(suite);
const arms=(armArg??(suite==="archived-c"?"C2":suite==="continuation"?"A,C,E,F":suite==="sleep"?"C":"A,C,D,E,F")).split(",");
assert.ok(arms.length&&new Set(arms).size===arms.length&&arms.every(a=>Object.hasOwn(lane,a)));
assert.ok(suite!=="archived-c"||(["luna","sol","program"].includes(mode)&&arms.length===1&&arms[0]==="C2"));
const historical=suite==="medium";
const moodTail=suite==="continuation"&&filter.length===1&&filter[0]==="later";
assert.ok(!historical||(["program","sol"].includes(mode)&&arms.join(",")==="A,C,D,E,F"&&!filter.length));
const preset=historical?models.sol:models[mode], key=process.env.OPENAI_API_KEY;
if(preset&&mode!=="program"&&!key)throw Error("尚未配置 OPENAI_API_KEY");
const priorBatch=process.env.R21_REUSE;
assert.ok(!moodTail||mode==="program"||priorBatch,"接续延伸需要 R21_REUSE 指向已完成的接续记录");
const previous=priorBatch?new Map((await readFile(join(priorBatch,"calls.jsonl"),"utf8")).trim().split("\n")
  .map(line=>JSON.parse(line)).filter(row=>row.structure==="valid").map(row=>[row.id,row])):new Map();
const archive="9d3f335f2d1cf739180f85a9f58d51cd8effdca5";
const archivedFile=path=>execFileSync("git",["show",archive+":"+path],{encoding:"utf8"});
const fromReview=path=>execFileSync("git",["show",initialReview+":"+path],{encoding:"utf8",maxBuffer:12*1024*1024});
const oldBatch="research/r21/evidence/sol-long/";
const jsonLines=s=>s.trim().split("\n").map(line=>JSON.parse(line));
const oldCalls=historical?new Map(jsonLines(fromReview(oldBatch+"calls.jsonl")).map(row=>[row.id,row])):new Map();
const oldTrials=historical?new Map(jsonLines(fromReview(oldBatch+"trials.jsonl")).map(row=>[row.id+"."+row.arm,row])):new Map();
let compileVoice=naturalVoice;
if(historical){
  const file=new URL("../../src/model/natural-voice.ts",import.meta.url);
  const source=fromReview("src/model/natural-voice.ts").replace(/from "(\.[^"]+)"/gu,(_,path)=>`from "${new URL(path,file).href}"`);
  ({naturalVoice:compileVoice}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64")));
}
let archivedSetup, archiveCalls=new Map();
if(suite==="archived-c"||suite==="development") {
  const source=archivedFile("research/r2/spoken-v01.mjs")
    .replaceAll("../../src/",new URL("../../src/",import.meta.url).href);
  archivedSetup=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
  if(preset&&mode!=="nano") {
    const old=archivedFile("research/r2/evidence/spoken-v01/"+mode+"/calls.jsonl");
    archiveCalls=new Map(old.trim().split("\n").map(x=>JSON.parse(x)).map(x=>[x.id,x]));
  }
}
const universe=suite==="archived-c"?archivedSetup.spokenScenes:suite==="development"?development:suite==="holdout"?holdout:suite==="sleep"?sleepCases:[];
const cases=universe.filter(x=>!filter.length||filter.includes(x.id));
if(!continuous)assert.ok(cases.length&&filter.every(id=>cases.some(c=>c.id===id)));
const target=resolve(out);
await mkdir(target);
const maximum=suite==="archived-c"?2048:preset?.model.startsWith("gpt-5.4-nano")?480:2048;
await writeFile(join(target,"manifest.json"),JSON.stringify({suite,mode,preset,arms,seed,maximum,
  ...(priorBatch?{reusedBatch:priorBatch}:{}),
  ...(suite==="continuation"?{prehistory:followupHistory,trajectory:moodTail?[...followupScript,...moodFollowup]:followupScript}:continuous?{trajectory:longScript}:{cases}),
  ...(historical?{replayOf:initialReview,archive:oldBatch,effortCompared:"medium",targets:Object.fromEntries(mediumTargets),replayOnly:mode==="program"}:{}),
  ...(suite==="archived-c"?{reused:archive}:{})},null,2)+"\n");
let pending=Promise.resolve();
const log=(name,data)=>pending=pending.then(()=>appendFile(join(target,name+".jsonl"),JSON.stringify(data)+"\n"));
const quoted={type:"array",items:{type:"string"}};
const hearingSchema={type:"json_schema",name:"heard_speech",strict:true,schema:{
  type:"object",required:["items","scope"],additionalProperties:false,properties:{
    items:{type:"array",items:{type:"object",required:["kind","quote"],additionalProperties:false,
      properties:{kind:{type:"string",enum:kinds},quote:{type:"string"}}}},
    scope:{anyOf:[{type:"string",enum:["personal","past","outside"]},
      {type:"object",required:["personal","past","outside"],additionalProperties:false,
        properties:{personal:quoted,past:quoted,outside:quoted}}]}
  }
}};
const base="https://api.openai.com/v1";
const redact=x=>String(x??"").replaceAll(key||"\0","[redacted]");
let interfaceRejected=false;
async function provider(id,req,reusedId,treatment=false){
  const request={model:preset.model,reasoning:{effort:preset.effort},store:false,max_output_tokens:maximum,
    input:[{role:"developer",content:req.system},{role:"user",content:req.prompt}],
    text:{format:req.task==="understand"?hearingSchema:{type:"json_object"}}};
  let row;
  const started=new Date().toISOString(), begin=performance.now();
  const candidate=previous.get(id);
  if(historical){
    const old=oldCalls.get(id);
    assert.ok(old,"缺少历史请求："+id);
    assert.deepEqual(request,old.request,"冻结请求与历史不同："+id);
    if(!treatment)return {text:old.raw};
    request.reasoning={effort:"medium"};
  }
  if(moodTail&&!id.startsWith("m")){
    assert.deepEqual(request,candidate?.request,"既有前史请求不可重发："+id);
    row={...candidate,reused:true,source:priorBatch};
  }else if(reusedId) {
    const old=archiveCalls.get(reusedId);
    assert.ok(old,"缺少归档请求："+reusedId);
    assert.deepEqual(request,old.request,"归档请求不是相同输入："+reusedId);
    row={...old,id,reused:true,source:archive,originalId:reusedId};
  }else if(candidate&&JSON.stringify(candidate.request)===JSON.stringify(request)){
    row={...candidate,reused:true,source:priorBatch};
  }else{
    try{
      const r=await fetch(base+"/responses",{method:"POST",redirect:"error",signal:AbortSignal.timeout(80_000),
        headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(request)});
      const j=await r.json(), raw=redact(j.output?.flatMap(x=>x.type==="message"?x.content:[])
        .filter(x=>x.type==="output_text").map(x=>x.text).join(""));
      row={id,task:req.task,started,ms:Math.round(performance.now()-begin),request,http:r.status,served:j.model,status:j.status,
        incomplete:j.incomplete_details?.reason,usage:j.usage,raw,
        ...(j.error?{error:{code:j.error.code,type:j.error.type,message:redact(j.error.message)}}:{})};
      if(r.status===400)interfaceRejected=true;
    }catch(e){row={id,task:req.task,started,ms:Math.round(performance.now()-begin),request,
      error:{code:e.cause?.code??e.name,message:redact(e.cause?.message??e.message)}};}
  }
  if(row.http===200&&row.served===preset.model&&row.status==="completed"&&row.raw){
    try {
      if(req.task==="understand")scopedMeanings(modelJson(row.raw),req.data.original);
      else decodeTurnExpression(req,row.raw,(req.data.evidence??[]).map(e=>e.ref));
      row.structure="valid";
    } catch(e){row.structure="invalid";row.structureError=redact(e.message);}
  }
  await log("calls",row);
  if(row.http!==200||row.served!==preset.model||row.status!=="completed"||!row.raw)throw Error("未取得指定模型完整结果："+id);
  return {text:row.raw};
}
function world(arm){
  const rule=lane[arm], revised=arm!=="A"&&arm!=="C2";
  return officialTown({appraisalRules:experimentalAppraisal,languageRevision:2,...(rule?{languageRules:rule}:{}),
    ...(revised?{languageTrial:"r21-"+arm.toLowerCase()}: {})});
}
function session(arm,scene){
  const town=world(arm), revised=arm!=="A"&&arm!=="C2";
  const fromOld=suite==="archived-c"?scene:suite==="development"?
    archivedSetup.spokenScenes.find(s=>s.number===scene.source):undefined;
  const engine=fromOld?archivedSetup.spokenFixture(town,fromOld,fromOld.seed??seed).engine:
    scene&&!scene.naturalSeed?fixture(town,scene):town.start(scene?.naturalSeed??seed,true);
  if(scene?.naturalSeed)engine.advanceVirtual(scene.offset*MIN);
  return {arm,town,engine,expression:revised?compileVoice(arm):undefined};
}
function replayCommands(e,commands,at){
  for(const h of commands)
    if(h.kind==="behavior"&&(h.id===WORK||h.id===BEGIN)){
      e.advanceVirtual(h.atMs-e.nowMs); command(e,h.id,h.payload);
    }
  if(e.nowMs<at)e.advanceVirtual(at-e.nowMs);
}
const compareWorld=s=>({...s,world:{...s.world,ruleset:"common"}});
function meter(engine){
  const s=interactionView(engine), p=engine.attribute("life.person.lead");
  return {at:engine.nowMs,activity:p.active.map(a=>a.id),place:p.place,earlierMood:p.mood.immediate.ease,
    trust:s.trust.lead??p.traits.trust,dependency:s.dependency.lead,memories:s.memories.lead.length};
}
async function compare(id,input,sessions,{offset,number,scene}={}){
  const shared=new Map();
  if(offset!==undefined){
    const at=Math.max(townStart.startMs+offset*MIN,...sessions.map(l=>l.engine.nowMs));
    for(const l of sessions)l.engine.advanceVirtual(at-l.engine.nowMs);
  }
  const prepared=sessions.map(l=>({...l,before:meter(l.engine),checkpoint:l.engine.snapshot()}));
  if(!continuous&&prepared.length>1){
    for(const l of prepared.slice(1))assert.deepEqual(compareWorld(l.checkpoint),compareWorld(prepared[0].checkpoint),id+" 初始快照不一致");
  }
  if(historical&&mode==="sol"&&mediumTargets.has(id)){
    const target=prepared.find(p=>p.arm===mediumTargets.get(id));
    prepared.push({...target,engine:target.town.restore(target.checkpoint),treatment:true});
  }
  await Promise.all(prepared.map(async ({arm,town,engine:e,expression,checkpoint,before,treatment=false})=>{
    const idOf=input===null?"initiative-lead-"+e.nowMs:suite==="archived-c"||suite==="development"?"r2-turn-1":"r21-"+id;
    const at=e.nowMs;
    if(input===null)command(e,WORK,{op:"contact",actor:"lead",timeline:interactionView(e).timeline});
    else command(e,BEGIN,{id:idOf,actor:"lead",input});
    let packet;const calls=[];
    const port={async respond(req){
      if(req.task==="express")packet=req.data;
      if(!preset)return interactionMock.respond(req);
      const commonId=suite==="archived-c"?id+".1":id;
      const name=req.task==="understand"?commonId+".understand":commonId+"."+arm+".express";
      calls.push(name);
      const prior=suite==="development"&&mode!=="nano"?"s"+String(scene.source).padStart(2,"0")+".1":undefined;
      if(req.task==="express")return provider(name,req,prior&&arm==="A"?prior+".A.express":undefined,treatment);
      const cached=shared.get(name);
      if(cached){assert.equal(cached.prompt,req.prompt);assert.equal(cached.system,req.system);return cached.result;}
      const result=provider(name,req,suite==="archived-c"?name:prior?prior+".understand":undefined);
      shared.set(name,{prompt:req.prompt,system:req.system,result});return result;
    }};
    const runner=new InteractionRunner(e,town.options,{defaults:preset?
      {...mockSettings,provider:"compatible",baseURL:base,model:preset.model,timeoutMs:90_000}:mockSettings},
      preset?{compatible:port}:{mock:port},1,{accepts:j=>j.owner===idOf,contact:false,...(expression?{expression}:{})});
    const deferred=[];
    try {
      await runner.run();
      for(let j=interactionView(e).jobs["u-"+idOf];j?.status==="waiting";j=interactionView(e).jobs["u-"+idOf]){
        const move=Math.min(j.until-e.nowMs,town.options.deferMin*MIN);
        if(move<=0)break;
        deferred.push(move);e.advanceVirtual(move);await runner.run();
      }
    }finally{runner.close();}
    const state=interactionView(e), turn=state.turns[idOf], u=state.jobs["u-"+idOf], v=state.jobs["v-"+idOf];
    const final=e.snapshot();
    assert.deepEqual(town.restore(readManualSave(writeManualSave(final))).snapshot(),final);
    const playback=town.restore(checkpoint);
    replayCommands(playback,final.journal.slice(checkpoint.journal.length),e.nowMs);
    assert.deepEqual(playback.snapshot(),final);
    const trial={id,arm,number,scene,input,before,after:meter(e),packet,calls,deferred,profile:turn?.frame?.profile,
      disposition:turn?.receipt?.disposition,scope:turn?.receipt?.scope,
      reply:turn?.reply,silence:turn?.silence,hearing:u&&{status:u.status,error:u.error,source:turn?.receipt?.appraisal?.source},
      expression:v&&{status:v.status,error:v.error,refs:v.refs},restore:true,replay:true,
      ...(suite==="sleep"?{actions:e.historyBetween(at-2*86_400_000,at-1,new Set(["life.action"]))
        .filter(h=>h.payload.actor==="lead"&&h.payload.action==="sleep").map(h=>({at:h.atMs,phase:h.payload.phase,serial:h.payload.serial}))}:{})};
    if(historical&&!treatment){
      assert.deepEqual(JSON.parse(JSON.stringify(trial)),oldTrials.get(id+"."+arm),"历史送达或状态不能重放："+id+"."+arm);
      return;
    }
    await log("trials",trial);
    console.log(id,arm,v?.status??u?.status??"no-turn",turn?.silence?"silent":"");
  }));
  if(interfaceRejected)throw Error("API 拒收请求配置；原始错误已写入日志，已停止该批次");
}

if(suite==="continuation"){
  const origin=session("A");
  for(const [i,line] of followupHistory.entries())
    await compare("p"+(i+1),line.text,[origin],{offset:line.offset,number:i+1,scene:{phase:"prehistory"}});
  const past=origin.engine.snapshot();
  const cohorts=arms.map(arm=>session(arm));
  for(const entry of cohorts){
    replayCommands(entry.engine,past.journal,origin.engine.nowMs);
    assert.deepEqual(compareWorld(entry.engine.snapshot()),compareWorld(past),"接续前史不一致");
  }
  for(const [i,line] of followupScript.entries())
    await compare("c"+String(i+1).padStart(2,"0"),line.text,cohorts,{offset:line.offset,number:i+1,scene:{phase:"continuation"}});
  if(moodTail)for(const [i,line] of moodFollowup.entries())
    await compare("m"+(i+1),line.text,cohorts,{offset:line.offset,number:followupScript.length+i+1,scene:{phase:"continuation"}});
}else if(suite==="long"||suite==="medium"){
  // First contact is still guarded. No subsequent relationship/affect resets.
  const start={id:"long-start",offset:56,text:"",trust:29,ease:38};
  const sessions=arms.map(arm=>session(arm,start));
  for(const [i,line] of longScript.entries())
    await compare("l"+String(i+1).padStart(2,"0"),line.text,sessions,{offset:line.offset,number:i+1,scene:{day:line.day}});
  if(historical)console.log(mode==="program"?"低思考版请求与送达逐条匹配；没有外发请求。":"低思考版请求与送达逐条匹配；仅两条表达请求改为 medium。");
}else{
  for(let i=0;i<cases.length;i+=2)await Promise.all(cases.slice(i,i+2).map(scene=>
    compare(scene.id,suite==="archived-c"?scene.lines[0]:scene.text,arms.map(a=>session(a,scene)),{scene})));
}
