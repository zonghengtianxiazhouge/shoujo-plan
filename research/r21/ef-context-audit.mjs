import assert from "node:assert/strict";
import { appendFile,readFile,writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { officialTown } from "../../src/app/town-session.ts";
import { experimentalAppraisal } from "../../src/interaction/appraisal.ts";
import { BEGIN,WORK,interactionView } from "../../src/interaction/state.ts";
import { command } from "../../src/interaction/runtime.ts";
import { packet } from "../../src/interaction/work.ts";
import { modelJson } from "../../src/model/language.ts";
import { scopedMeanings } from "../../src/model/speech-scope.ts";
import { decodeTurnExpression } from "../../src/model/persona-expression.ts";
import { naturalVoice } from "../../src/model/natural-voice.ts";
import { fitRequest,mockSettings } from "../../src/model/tasks.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";

const [out,mode]=process.argv.slice(2);
assert.ok(out&&(mode===undefined||mode==="sol-low"),"用法：node research/r21/ef-context-audit.mjs <新结果路径> [sol-low]");
const source=new URL("./evidence/sol-continuation/",import.meta.url);
const rows=async name=>(await readFile(new URL(name+".jsonl",source),"utf8")).trim().split("\n").map(s=>JSON.parse(s));
const calls=new Map((await rows("calls")).map(x=>[x.id,x]));
const trials=await rows("trials");
const archived=(id,arm)=>trials.find(t=>t.id===id&&t.arm===arm);
const request=id=>{
  const c=calls.get(id);
  assert.equal(c.status,"completed");
  assert.equal(c.structure,"valid");
  return c;
};
const E=officialTown({appraisalRules:experimentalAppraisal,languageRules:"profile",languageTrial:"r21-e"});
const F=officialTown({appraisalRules:experimentalAppraisal,languageRules:"context",languageTrial:"r21-f"});
const A=officialTown({appraisalRules:experimentalAppraisal});
const seed=20261206, model={defaults:mockSettings}, engine=E.start(seed,true);
const wire=req=>[{role:"developer",content:req.system},{role:"user",content:req.prompt}];
function commit(owner,task,refs,value,target=engine){
  const state=interactionView(target), job=state.jobs[(task==="understand"?"u-":"v-")+owner];
  assert.equal(job.status,"ready");
  const fields={id:job.id,task,timeline:state.timeline};
  command(target,WORK,{...fields,op:"claim",attempt:0,refs});
  command(target,WORK,{...fields,op:"result",attempt:1,mode:"model",value});
  assert.equal(interactionView(target).jobs[job.id].status,"done");
}
function expression(options,owner){
  const state=interactionView(engine),job=state.jobs["v-"+owner];
  return {context:{engine,state,job,model},input:packet(state,options,job,engine)};
}
function hear(t,options){
  const {id,input,before,deferred}=t, owner="r21-"+id;
  engine.advanceVirtual(before.at-engine.nowMs);
  command(engine,BEGIN,{id:owner,actor:"lead",input});
  for(const advance of deferred){
    assert.equal(interactionView(engine).jobs["u-"+owner].status,"waiting");
    engine.advanceVirtual(advance);
  }
  const state=interactionView(engine),u=state.jobs["u-"+owner];
  const hearing=request(id+".understand");
  assert.deepEqual(wire(fitRequest(model,packet(state,options,u,engine))),hearing.request.input);
  const value=scopedMeanings(modelJson(hearing.raw),input);
  commit(owner,"understand",[],value);
  return {owner,hearing:value};
}

const prefix=trials.filter(t=>t.scene.phase==="prehistory"&&t.arm==="A").sort((a,b)=>a.number-b.number)
  .concat([archived("c01","E"),archived("c02","E")]);
for(const t of prefix){
  const {owner}=hear(t,t.arm==="A"?A.options:E.options);
  const {input,context}=expression(t.arm==="A"?A.options:E.options,owner);
  const express=t.arm==="A"?fitRequest(model,input):naturalVoice("E")(input,context);
  const old=request(t.id+"."+t.arm+".express");
  assert.deepEqual(wire(express),old.request.input,"历史前缀请求不同："+t.id);
  const refs=express.data.evidence.map(e=>e.ref);
  commit(owner,"express",refs,decodeTurnExpression(express,old.raw,refs));
  assert.deepEqual(interactionView(engine).turns[owner].reply,t.reply);
  assert.equal(engine.nowMs,t.after.at);
}
const {owner,hearing}=hear(archived("c03","E"),E.options);
const frozen=engine.snapshot();
assert.deepEqual(E.restore(readManualSave(writeManualSave(frozen))).snapshot(),frozen);
const fromE=expression(E.options,owner),fromF=expression(F.options,owner);
const actualE=naturalVoice("E")(fromE.input,fromE.context), actualF=naturalVoice("F")(fromF.input,fromF.context);
const originalE=request("c03.E.express").request, originalF=request("c03.F.express").request;
assert.deepEqual(wire(actualE),originalE.input);

function different(a,b){
  return [...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>!isDeepStrictEqual(a[k],b[k])).sort();
}
const oldDiff=different(JSON.parse(originalE.input[1].content),JSON.parse(originalF.input[1].content));
assert.deepEqual(oldDiff,["fictionalExamples","r2Context","recent","tendency"]);
const sameStateDiff=different(actualE.data,actualF.data);
assert.deepEqual(sameStateDiff,["fictionalExamples","r2Context","tendency"]);
const {tendency,...common}=actualF.data;
assert.match(tendency,/推理小说/u);
assert.equal(Object.hasOwn(common,"fictionalExamples"),false);
const line="\n稳定偏好："+tendency;
const stat=fitRequest(model,{task:"express",data:common},()=>actualF.system+line);
const dyn=fitRequest(model,{task:"express",data:{...common,tendency}},()=>actualF.system);
assert.deepEqual(wire(dyn),wire(actualF));
assert.deepEqual(different(stat.data,dyn.data),["tendency"]);
assert.equal(stat.system,dyn.system+line);
assert.deepEqual(engine.snapshot(),frozen);
const envelope={...originalF}; delete envelope.input;
assert.deepEqual({...originalE,input:undefined},{...originalF,input:undefined});
const result={scene:"c03",seed,at:fromE.context.job.created,requestsSent:0,hearing,
  prefix:prefix.map(t=>({turn:t.id,sourceArm:t.arm,actual:t.reply.text})),
  original:{dataDiff:oldDiff,systemDiff:originalE.input[0].content!==originalF.input[0].content,
    delivered:{E:archived("c03","E").reply.text,F:archived("c03","F").reply.text}},
  sameStateOriginalCompilerDiff:sameStateDiff,controlledDiff:{data:["tendency"],system:["稳定偏好行"],examples:0,stableFact:tendency},
  requests:{staticPlacement:{...envelope,input:wire(stat)},compiledPlacement:{...envelope,input:wire(dyn)}}};
if(!mode){
  await writeFile(out,JSON.stringify(result,null,2)+"\n",{flag:"wx"});
  console.log("c03：同一冻结世界与理解；两份出站材料只移动同一句稳定偏好。外发 0 次。");
}else{
  const key=process.env.OPENAI_API_KEY;
  assert.ok(key,"尚未配置 OPENAI_API_KEY");
  const clean=s=>String(s??"").replaceAll(key,"[redacted]");
  assert.equal(envelope.model,"gpt-6.2-sol");
  assert.deepEqual(envelope.reasoning,{effort:"low"});
  assert.equal(envelope.store,false);
  await writeFile(out,JSON.stringify({scene:"c03",design:result.controlledDiff,seed,at:result.at,hearing,
    evidence:"ef-context-audit.json",expectedExpressions:2,understandingCalls:0})+"\n",{flag:"wx"});
  for(const [arm,compiled] of [["staticPlacement",stat],["compiledPlacement",dyn]]){
    const payload=result.requests[arm], started=new Date().toISOString(), start=performance.now();
    const row={arm,request:payload,started};
    try{
      const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",redirect:"error",signal:AbortSignal.timeout(80_000),
        headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(payload)});
      row.http=response.status;
      const j=await response.json();
      Object.assign(row,{served:j.model,status:j.status,usage:j.usage,
        raw:clean(j.output?.flatMap(x=>x.type==="message"?x.content:[]).filter(x=>x.type==="output_text").map(x=>x.text).join("")),
        ...(j.error?{error:{type:j.error.type,code:j.error.code,message:clean(j.error.message)}}:{}),
        incomplete:j.incomplete_details?.reason});
    }catch(error){row.error={code:error.cause?.code??error.name,message:clean(error.message)};}
    row.ms=Math.round(performance.now()-start);
    if(row.http===200&&row.served===envelope.model&&row.status==="completed"&&row.raw){
      try{
        const restored=E.restore(readManualSave(writeManualSave(frozen)));
        const refs=compiled.data.evidence.map(e=>e.ref);
        const spoken=decodeTurnExpression(compiled,row.raw,refs);
        row.structure="valid";
        commit(owner,"express",refs,spoken,restored);
        row.delivered=interactionView(restored).turns[owner].reply;
        row.delivery="done";
      }catch(error){row.error={stage:row.structure==="valid"?"delivery":"structure",message:clean(error.message)};}
    }
    await appendFile(out,JSON.stringify(row)+"\n");
    console.log(arm,row.http??"无 HTTP",row.status??"未完成",row.delivery??"未送达");
    if(!row.delivered){
      process.exitCode=1;
      if(!row.http||row.http>=400||row.served!==envelope.model)break;
    }
  }
}
