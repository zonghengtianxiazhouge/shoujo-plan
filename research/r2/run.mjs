import assert from "node:assert/strict";
import { mkdir, writeFile, appendFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { officialTown } from "../../src/app/town-session.ts";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { experimentalAppraisal } from "../../src/interaction/appraisal.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, STATE, WORK, interactionView } from "../../src/interaction/state.ts";
import { shareTopic } from "../../src/interaction/relationship.ts";
import { interactionMock } from "../../src/model/interaction-mock.ts";
import { kinds, modelJson } from "../../src/model/language.ts";
import { decodeTurnExpression } from "../../src/model/persona-expression.ts";
import { scopedMeanings } from "../../src/model/speech-scope.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";
import { scenes as legacyScenes } from "./scenes.mjs";
import { spokenFixture, spokenScenes } from "./spoken-v01.mjs";

const presets={luna:{model:"gpt-6-luna",effort:"high"},sol:{model:"gpt-6.2-sol",effort:"low"}};
const [mode,out,...args]=process.argv.slice(2);
const suite=args.find(x=>x.startsWith("--suite="))?.slice(8);
if (suite!==undefined && suite!=="spoken-v01") throw Error("未知试验集");
const scenes=suite ? spokenScenes : legacyScenes;
const arms=suite ? {A:undefined,D:"intent"} : {A:undefined,B:"profile",C:"context",D:"intent"};
const select=args.filter(x=>!["--output=","--revision=","--suite="].some(flag=>x.startsWith(flag)));
const maxOutput=Number(args.find(x=>x.startsWith("--output="))?.slice(9)??1024);
const languageRevision=Number(args.find(x=>x.startsWith("--revision="))?.slice(11)??2);
if (!["luna","sol","program"].includes(mode) || !out || select.some(x=>!scenes.some(s=>s.id===x)))
  throw Error("用法：node research/r2/run.mjs <luna|sol|program> <新结果目录> [情境编号…] [--suite=spoken-v01] [--output=1024] [--revision=1|2]");
if (!Number.isSafeInteger(maxOutput) || maxOutput<256 || maxOutput>4096) throw Error("输出预算应在 256–4096 之间");
if (languageRevision!==1 && languageRevision!==2) throw Error("表达修订版本必须为 1 或 2");
const key=process.env.OPENAI_API_KEY, preset=presets[mode];
if (preset&&!key) throw Error("缺少 OPENAI_API_KEY");
const dir=resolve(out), seed=20261206, minute=60_000, offsetMinutes=60, spacing=3;
const picked=scenes.filter(s=>!select.length||select.includes(s.id));
await mkdir(dir);
await writeFile(join(dir,"manifest.json"),JSON.stringify({mode,preset,arms:Object.keys(arms),languageRevision,seed,offsetMinutes,spacing,maxOutput,
  ...(suite ? {suite} : {}),scenes:picked},null,2)+"\n");
let queue=Promise.resolve();
const log=(file,value)=>queue=queue.then(()=>appendFile(join(dir,file+".jsonl"),JSON.stringify(value)+"\n"));

const quotes={type:"array",items:{type:"string"}};
const scopeSchema={type:"json_schema",name:"heard_speech",strict:true,schema:{
  type:"object",required:["items","scope"],additionalProperties:false,properties:{
    items:{type:"array",items:{type:"object",required:["kind","quote"],additionalProperties:false,
      properties:{kind:{type:"string",enum:kinds},quote:{type:"string"}}}},
    scope:{anyOf:[{type:"string",enum:["personal","past","outside"]},
      {type:"object",required:["personal","past","outside"],additionalProperties:false,
        properties:{personal:quotes,past:quotes,outside:quotes}}]}
  }
}};
const base="https://api.openai.com/v1";
const redact=s=>String(s??"").replaceAll(key||"\0","[redacted]");
async function live(req,id) {
  const payload={model:preset.model,reasoning:{effort:preset.effort},store:false,max_output_tokens:maxOutput,
    input:[{role:"developer",content:req.system},{role:"user",content:req.prompt}],
    text:{format:req.task==="understand"?scopeSchema:{type:"json_object"}}};
  const start=performance.now(), started=new Date().toISOString();
  let result;
  try {
    const r=await fetch(base+"/responses",{method:"POST",redirect:"error",signal:AbortSignal.timeout(85_000),
      headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const j=await r.json();
    const raw=redact(j.output?.flatMap(x=>x.type==="message"?x.content:[]).filter(x=>x.type==="output_text").map(x=>x.text).join(""));
    result={http:r.status,served:j.model,status:j.status,incomplete:j.incomplete_details?.reason,usage:j.usage,raw,
      ...(j.error?{error:{code:j.error.code,param:j.error.param,message:redact(j.error.message)}}:{})};
  } catch(e) { result={error:{code:e.cause?.code??e.name,message:redact(e.cause?.message??e.message)}}; }
  const ms=Math.round(performance.now()-start);
  if (result.http===200 && result.served===preset.model && result.status==="completed" && result.raw) {
    try {
      const refs=(req.data.evidence??[]).map(e=>e.ref);
      if(req.task==="understand") scopedMeanings(modelJson(result.raw),req.data.original);
      else decodeTurnExpression(req,result.raw,refs);
      result.structure="valid";
    } catch(e) { result.structure="invalid"; result.structureError=redact(e.message); }
  }
  await log("calls",{id,task:req.task,started,ms,request:payload,...result});
  if (result.http!==200 || result.served!==preset.model || result.status!=="completed" || !result.raw)
    throw Error("真实接口未完成指定模型请求："+id);
  return {text:result.raw};
}

function fixture(town,scene) {
  const e=town.start(seed,"aoniwa");
  e.advanceVirtual((scene.offsetMinutes??offsetMinutes)*minute);
  const snap=e.snapshot(), p=snap.world.attributes["life.person.lead"], s=snap.world.attributes[STATE];
  p.mood.immediate.ease=scene.emotion==="轻松"?82:21;
  p.attributes.energy=scene.energy??(scene.emotion==="轻松"?79:23);
  s.trust.lead=scene.relation==="熟悉"?82:13;
  if(scene.initiative) s.intents.lead={at:e.nowMs,topic:shareTopic};
  return town.restore(snap);
}

function clockAndState(e) {
  const p=e.attribute("life.person.lead"), s=interactionView(e);
  return {at:e.nowMs,mood:p.mood.immediate,trust:s.trust.lead,dependency:s.dependency.lead,
    activity:p.active.map(a=>a.id),attributes:p.attributes,resources:p.resources};
}

async function compare(scene) {
  const shared=new Map();
  const scenarioSeed=suite ? scene.seed??seed : seed;
  const lanes=Object.entries(arms).map(([arm,languageRules])=>{
    const town=officialTown({appraisalRules:experimentalAppraisal,languageRules,languageRevision});
    const initial=suite ? spokenFixture(town,scene,scenarioSeed) : {engine:fixture(town,scene)};
    return {arm,town,e:initial.engine,factual:initial.factual};
  });
  if(suite) {
    // Ruleset is the arm identifier. Everything the world actually knows,
    // including random state and any preconditioning journal, must match.
    const checkpoint=({e})=>{const snap=e.snapshot(); delete snap.world.ruleset; return snap;};
    assert.deepEqual(checkpoint(lanes[0]),checkpoint(lanes[1]),scene.id+" A/D 开场快照不同");
    assert.deepEqual(lanes[0].factual,lanes[1].factual,scene.id+" A/D 事实不同");
  }
  for(let index=0;index<scene.lines.length;index++) {
    const input=scene.lines[index], n=index+1;
    const rows=await Promise.all(lanes.map(async ({arm,town,e,factual})=>{
      if(index) e.advanceVirtual(spacing*minute);
      const before=clockAndState(e), checkpoint=e.snapshot();
      const id=input===null?`initiative-lead-${e.nowMs}`:`r2-turn-${n}`;
      if(input===null) command(e,WORK,{op:"contact",actor:"lead",timeline:interactionView(e).timeline});
      else command(e,BEGIN,{id,actor:"lead",input});
      const callIds=[], currentPackets={};
      const port={async respond(req){
        const {task}=req;
        currentPackets[task]=req.data;
        if(!preset) return interactionMock.respond(req);
        if(task==="express"){
          const call=`${scene.id}.${n}.${arm}.express`; callIds.push(call); return live(req,call);
        }
        const call=`${scene.id}.${n}.understand`; callIds.push(call);
        if(!shared.has(call)) shared.set(call,{system:req.system,prompt:req.prompt,result:live(req,call)});
        const existing=shared.get(call);
        assert.equal(req.system,existing.system); assert.equal(req.prompt,existing.prompt);
        return existing.result;
      }};
      const runner=new InteractionRunner(e,town.options,{defaults:preset?
        {...mockSettings,provider:"compatible",baseURL:base,model:preset.model,timeoutMs:90000}:mockSettings},
        preset?{compatible:port}:{mock:port},1,{contact:false,accepts:j=>j.owner===id});
      try { await runner.run(); } finally { runner.close(); }
      const s=interactionView(e), turn=s.turns[id], u=s.jobs["u-"+id], v=s.jobs["v-"+id];
      assert.ok(turn?.frame && (!u||u.status==="done"), `${scene.id} 未到达表达阶段：${u?.status}`);
      const final=e.snapshot(), restored=town.restore(readManualSave(writeManualSave(final)));
      assert.deepEqual(restored.snapshot(),final);
      const replay=town.restore(checkpoint);
      for(const event of final.journal.slice(checkpoint.journal.length))
        if(event.kind==="behavior" && (event.id===WORK||event.id===BEGIN)) command(replay,event.id,event.payload);
      assert.deepEqual(replay.snapshot(),final);
      const row={scene:scene.id,arm,n,input,seed:scenarioSeed,callIds,before,after:clockAndState(e),
        ...(suite ? {factual,recalls:turn.rolls,openingSnapshotEqual:true} : {}),
        profile:turn.frame.profile,scope:turn.receipt?.scope,disposition:turn.receipt?.disposition,packet:currentPackets.express,
        reply:turn.reply,silence:turn.silence,understand:u&&{status:u.status,error:u.error,source:turn.receipt?.appraisal?.source},
        express:{status:v.status,error:v.error,refs:v.refs},restoreEqualsReplay:true};
      await log("trials",row);
      return row;
    }));
    for(const row of rows) {
      assert.deepEqual(row.before,rows[0].before);
      assert.deepEqual(row.after,rows[0].after);
      assert.deepEqual(row.disposition,rows[0].disposition);
    }
    console.log(scene.id,n,rows.map(x=>x.arm+":"+x.express.status+(x.silence?"-silent":"")).join(" "));
  }
}

if (suite) {
  // Independent worlds, at most six requests in flight. No history can cross a scene.
  for(let i=0;i<picked.length;i+=3) await Promise.all(picked.slice(i,i+3).map(compare));
} else {
  for(const scene of picked) await compare(scene);
}
