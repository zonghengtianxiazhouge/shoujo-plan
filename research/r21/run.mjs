import assert from "node:assert/strict";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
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
import { fixture,development,holdout,longScript,MIN,seed } from "./fixtures.mjs";

const models={luna:{model:"gpt-6-luna",effort:"high"},sol:{model:"gpt-6.2-sol",effort:"low"},
  nano:{model:"gpt-5.4-nano-2026-03-17",effort:"none"}};
const lane={A:null,B:"profile",C:"context",D:"intent",E:"profile",F:"context",X:"context",C2:"context"};
const [mode,suite,out,armArg,...filter]=process.argv.slice(2);
if(!out||!["program",...Object.keys(models)].includes(mode)||!["development","holdout","long","archived-c"].includes(suite))
  throw Error("用法：node research/r21/run.mjs <program|luna|sol|nano> <development|holdout|long|archived-c> <新目录> [A,C,D,E,F] [情境…]");
const arms=(armArg??(suite==="archived-c"?"C2":"A,C,D,E,F")).split(",");
assert.ok(arms.length&&new Set(arms).size===arms.length&&arms.every(a=>Object.hasOwn(lane,a)));
assert.ok(suite!=="archived-c"||(["luna","sol","program"].includes(mode)&&arms.length===1&&arms[0]==="C2"));
const preset=models[mode], key=process.env.OPENAI_API_KEY;
if(preset&&!key)throw Error("尚未配置 OPENAI_API_KEY");
const priorBatch=process.env.R21_REUSE;
const previous=priorBatch?new Map((await readFile(join(priorBatch,"calls.jsonl"),"utf8")).trim().split("\n")
  .map(line=>JSON.parse(line)).filter(row=>row.structure==="valid").map(row=>[row.id,row])):new Map();
const archive="9d3f335f2d1cf739180f85a9f58d51cd8effdca5";
const archivedFile=path=>execFileSync("git",["show",archive+":"+path],{encoding:"utf8"});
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
const universe=suite==="archived-c"?archivedSetup.spokenScenes:suite==="development"?development:suite==="holdout"?holdout:[];
const cases=universe.filter(x=>!filter.length||filter.includes(x.id));
if(suite!=="long")assert.ok(cases.length&&filter.every(id=>cases.some(c=>c.id===id)));
const target=resolve(out);
await mkdir(target);
const maximum=suite==="archived-c"?2048:preset?.model.startsWith("gpt-5.4-nano")?480:2048;
await writeFile(join(target,"manifest.json"),JSON.stringify({suite,mode,preset,arms,seed,maximum,
  ...(priorBatch?{reusedBatch:priorBatch}:{}),
  ...(suite==="long"?{trajectory:longScript}:{cases}),...(suite==="archived-c"?{reused:archive}:{})},null,2)+"\n");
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
async function provider(id,req,reusedId){
  const request={model:preset.model,reasoning:{effort:preset.effort},store:false,max_output_tokens:maximum,
    input:[{role:"developer",content:req.system},{role:"user",content:req.prompt}],
    text:{format:req.task==="understand"?hearingSchema:{type:"json_object"}}};
  let row;
  const started=new Date().toISOString(), begin=performance.now();
  const candidate=previous.get(id);
  if(reusedId) {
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
    scene?fixture(town,scene):town.start(seed,true);
  return {arm,town,engine,expression:revised?naturalVoice(arm):undefined};
}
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
  if(suite!=="long"&&prepared.length>1){
    const comparable=l=>({...l.checkpoint,world:{...l.checkpoint.world,ruleset:"common"}});
    for(const l of prepared.slice(1))assert.deepEqual(comparable(l),comparable(prepared[0]),id+" 初始快照不一致");
  }
  await Promise.all(prepared.map(async ({arm,town,engine:e,expression,checkpoint,before})=>{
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
      if(req.task==="express")return provider(name,req,prior&&arm==="A"?prior+".A.express":undefined);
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
    for(const h of final.journal.slice(checkpoint.journal.length))
      if(h.kind==="behavior"&&(h.id===WORK||h.id===BEGIN)){
        playback.advanceVirtual(h.atMs-playback.nowMs);command(playback,h.id,h.payload);
      }
    if(playback.nowMs<e.nowMs)playback.advanceVirtual(e.nowMs-playback.nowMs);
    assert.deepEqual(playback.snapshot(),final);
    await log("trials",{id,arm,number,scene,input,before,after:meter(e),packet,calls,deferred,profile:turn?.frame?.profile,
      disposition:turn?.receipt?.disposition,scope:turn?.receipt?.scope,
      reply:turn?.reply,silence:turn?.silence,hearing:u&&{status:u.status,error:u.error,source:turn?.receipt?.appraisal?.source},
      expression:v&&{status:v.status,error:v.error,refs:v.refs},restore:true,replay:true});
    console.log(id,arm,v?.status??u?.status??"no-turn",turn?.silence?"silent":"");
  }));
  if(interfaceRejected)throw Error("API 拒收请求配置；原始错误已写入日志，已停止该批次");
}

if(suite==="long"){
  // First contact is still guarded. No subsequent relationship/affect resets.
  const start={id:"long-start",offset:56,text:"",trust:29,ease:38};
  const sessions=arms.map(arm=>session(arm,start));
  for(const [i,line] of longScript.entries())
    await compare("l"+String(i+1).padStart(2,"0"),line.text,sessions,{offset:line.offset,number:i+1,scene:{day:line.day}});
}else{
  for(let i=0;i<cases.length;i+=2)await Promise.all(cases.slice(i,i+2).map(scene=>
    compare(scene.id,suite==="archived-c"?scene.lines[0]:scene.text,arms.map(a=>session(a,scene)),{scene})));
}
