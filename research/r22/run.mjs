import assert from "node:assert/strict";
import {appendFile,mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {freeze,fromGit,oral,original,pin} from "./frozen.mjs";
import {compiler,variants} from "./treatments.mjs";

const models={luna:{model:"gpt-6-luna",reasoning:{effort:"high"}},sol:{model:"gpt-6.2-sol",reasoning:{effort:"low"}}};
const [mode,suite,out,selection="A,A1,A2,A3",...only]=process.argv.slice(2);
const arms=selection.split(",");
assert.ok(out&&["luna","sol","program"].includes(mode)&&
  ["oral","long","continuation","diagnostic"].includes(suite)&&
  arms.every(a=>variants.includes(a))&&new Set(arms).size===arms.length,
  "node research/r22/run.mjs <luna|sol|program> <oral|long|continuation|diagnostic> <新目录> [A,A1,A2,A3] [场景…]");
const live=mode!=="program", key=process.env.OPENAI_API_KEY;
assert.ok(!live||key,"缺少 OPENAI_API_KEY");
const controls=arms.some(a=>["E","E0","D","D0"].includes(a));
assert.ok(!controls||suite==="diagnostic"&&["E,E0","D,D0"].includes(selection),"消融使用同一条原 E 或 D 路线的快照");
const archive=freeze();
try {await run(archive.load);} finally {archive.close();}

async function run(load) {
  const {officialTown}=await load("src/app/town-session.ts");
  const {InteractionRunner}=await load("src/adapters/interaction-runner.ts");
  const {experimentalAppraisal}=await load("src/interaction/appraisal.ts");
  const {command}=await load("src/interaction/runtime.ts");
  const {BEGIN,WORK,interactionView}=await load("src/interaction/state.ts");
  const {mockSettings,fitRequest}=await load("src/model/tasks.ts");
  const {projectNaturalVoice,naturalVoice}=await load("src/model/natural-voice.ts");
  const {interactionMock}=await load("src/model/interaction-mock.ts");
  const {decodeTurnExpression}=await load("src/model/persona-expression.ts");
  const {kinds,modelJson}=await load("src/model/language.ts");
  const {scopedMeanings}=await load("src/model/speech-scope.ts");
  const {readManualSave,writeManualSave}=await load("src/storage/schemas.ts");
  const {townStart}=await load("src/content/town/simulation.ts");
  const f=await load("research/r21/fixtures.mjs");
  const {groups,spokenScenes,spokenFixture}=await load("research/r2/spoken-v01.mjs");
  const town=officialTown({appraisalRules:experimentalAppraisal,languageRevision:2,
    ...(controls?(arms[0]==="E"?{languageRules:"profile",languageTrial:"r21-e"}:
      {languageRules:"intent",languageTrial:"r21-d"}):{})});
  const continuous=suite==="long"||suite==="continuation";
  assert.ok(!continuous||!only.length,"续谈必须从头完整回放");
  const priorPath="research/r21/evidence/";
  const batch=suite==="continuation"?"sol-continuation-mood":suite==="long"?"sol-long":null;
  const ref= suite==="long"?original:pin;
  const prior=live&&batch&&(mode==="sol"||suite==="continuation")?fromGit(ref,priorPath+batch+"/calls.jsonl"):[];
  const old=new Map((live&&controls?fromGit(pin,priorPath+mode+"-holdout-final/calls.jsonl"):
    live&&suite==="oral"?fromGit(oral,"research/r2/evidence/spoken-v01/"+mode+"/calls.jsonl"):prior)
    .map(x=>[x.id,x]));
  const historicalTrials=live&&(suite==="oral"||mode==="sol"&&batch)?
    fromGit(suite==="oral"?oral:ref,suite==="oral"?"research/r2/evidence/spoken-v01/"+mode+"/trials.jsonl":priorPath+batch+"/trials.jsonl"):[];
  const oldReplies=new Map(historicalTrials.filter(x=>x.arm==="A").map(x=>[x.id??x.scene,x.reply]));
  const v21=new Map(f.holdout.filter(h=>h.source&&(!h.id.startsWith("h-tease")||h.id==="h-tease-close")).map(h=>[h.source,h]));
  const byNumber=new Map(spokenScenes.map(s=>[s.number,s]));
  const oralCases=groups.flatMap(({name,inputs},category)=>inputs.map((text,i)=>{
    const n=category*8+i+1, id="s"+String(n).padStart(2,"0");
    const setup=byNumber.get(n)??v21.get(n)??{offset:n===64?60:n===63?60:n===56?390:n===52?1366:63,
      trust:category===0?13:82,ease:category===0?33:55};
    assert.equal(setup.lines?.[0]??setup.text??text,text);
    return {id,number:n,category:name,text,setup,archived:byNumber.has(n)};
  }));
  const cases=(suite==="oral"?oralCases:suite==="diagnostic"?[
    ...f.holdout.map(setup=>({id:setup.id,text:setup.text,setup})),
    ...f.sleepCases.map(setup=>({id:setup.id,text:setup.text,setup})),
  ]:[]).filter(x=>!only.length||only.includes(x.id));
  assert.ok(continuous||cases.length&&only.every(id=>cases.some(s=>s.id===id)));
  await mkdir(out);
  const manifest={mode,suite,model:models[mode],arms,pin,original,oral,seed:f.seed,
    ...(continuous?(suite==="long"?{trajectory:f.longScript}:{prehistory:f.followupHistory,trajectory:[...f.followupScript,...f.moodFollowup]}):{cases})};
  const write=(name,value)=>writeFile(join(out,name+".json"),JSON.stringify(value,null,2)+"\n");
  await write("manifest",manifest);
  const log=(name,row)=>appendFile(join(out,name+".jsonl"),JSON.stringify(row)+"\n");
  const strArray={type:"array",items:{type:"string"}};
  const hearingSchema={type:"json_schema",name:"heard_speech",strict:true,schema:{
    type:"object",required:["items","scope"],additionalProperties:false,properties:{
      items:{type:"array",items:{type:"object",required:["kind","quote"],additionalProperties:false,
        properties:{kind:{type:"string",enum:kinds},quote:{type:"string"}}}},
      scope:{anyOf:[{type:"string",enum:["personal","past","outside"]},
        {type:"object",required:["personal","past","outside"],additionalProperties:false,
          properties:{personal:strArray,past:strArray,outside:strArray}}]}
    }
  }};
  const base="https://api.openai.com/v1";
  const redact=x=>String(x??"").replaceAll(key||"\0","[redacted]");
  let stop;
  async function response(id,req,preset,canReuse=true){
    const request={...preset,store:false,max_output_tokens:2048,input:[
      {role:"developer",content:req.system},{role:"user",content:req.prompt}],
      text:{format:req.task==="understand"?hearingSchema:{type:"json_object"}}};
    const previous=canReuse&&old.get(id);
    let row;
    const started=new Date().toISOString(), begin=performance.now();
    if(previous) {
      assert.deepEqual(request,previous.request,"旧材料不等值："+id);
      row={...previous,reusedFrom:suite==="oral"?oral:ref};
    } else {
      if(stop)throw Error(stop);
      try {
        const response=await fetch(base+"/responses",{method:"POST",redirect:"error",
          signal:AbortSignal.any([req.signal,AbortSignal.timeout(80_000)]),
          headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(request)});
        const packet=await response.json();
        const raw=redact(packet.output?.flatMap(x=>x.type==="message"?x.content:[])
          .filter(x=>x.type==="output_text").map(x=>x.text).join(""));
        row={id,task:req.task,request,started,ms:Math.round(performance.now()-begin),http:response.status,
          served:packet.model,status:packet.status,raw,usage:packet.usage,
          incomplete:packet.incomplete_details?.reason,
          ...(packet.error?{error:{type:packet.error.type,code:packet.error.code,message:redact(packet.error.message)}}:{})};
        if([400,401,403,429].includes(response.status))stop=id+" HTTP "+response.status+": "+row.error?.message;
      } catch(error){
        row={id,task:req.task,request,started,error:{code:error.cause?.code??error.name,message:redact(error.cause?.message??error.message)}};
        if(error.cause?.code==="UND_ERR_CONNECT_TIMEOUT"||error.cause?.code==="ECONNREFUSED")stop=id+" "+row.error.code;
      }
    }
    const ok=row.http===200&&row.served===preset.model&&row.status==="completed"&&row.raw;
    if(ok) {
      try {
        if(req.task==="understand")scopedMeanings(modelJson(row.raw),req.data.original);
        else decodeTurnExpression(req,row.raw,(req.data.evidence??[]).map(e=>e.ref));
        row.structure="valid";
      } catch(e){row.structure="invalid";row.structureError=redact(e.message);}
    }
    await log("calls",row);
    if(!ok)throw Error("未取得指定模型完整返回："+id);
    return {text:row.raw};
  }

  function replay(e,journal,at){
    for(const h of journal)if(h.kind==="behavior"&&(h.id===WORK||h.id===BEGIN)){
      e.advanceVirtual(h.atMs-e.nowMs); command(e,h.id,h.payload);
    }
    if(e.nowMs<at)e.advanceVirtual(at-e.nowMs);
  }
  function meter(e){
    const s=interactionView(e), person=e.attribute("life.person.lead");
    return {at:e.nowMs,activity:person.active.map(a=>a.id),place:person.place,
      ease:person.mood.immediate.ease,trust:s.trust.lead??person.traits.trust,memories:s.memories.lead.length};
  }
  function start(s){
    const x=s?.setup;
    if(!x)return town.start(f.seed,true);
    if(s.archived)return spokenFixture(town,x,x.seed??f.seed).engine;
    if(x.naturalSeed){
      const e=town.start(x.naturalSeed,true);e.advanceVirtual(x.offset*f.MIN);return e;
    }
    return f.fixture(town,{...x,id:s.id,text:s.text});
  }
  async function turn({id,text,number,phase},cohorts,{offset,archived=false,snapshot}={}){
    const preset=live?(phase==="prehistory"?models.sol:models[mode]):null;
    const shared=new Map(), problems=[];
    if(offset!==undefined){
      const at=Math.max(townStart.startMs+offset*f.MIN,...cohorts.map(c=>c.engine.nowMs));
      for(const {engine} of cohorts)engine.advanceVirtual(at-engine.nowMs);
    }
    await Promise.all(cohorts.map(async ({arm,engine:e})=>{
      const checkpoint=snapshot??e.snapshot(), before=meter(e);
      const owner=text===null?"initiative-lead-"+e.nowMs:archived?"r2-turn-1":"r21-"+id;
      if(text===null)command(e,WORK,{op:"contact",actor:"lead",timeline:interactionView(e).timeline});
      else command(e,BEGIN,{id:owner,actor:"lead",input:text});
      let packet, expressionCallIds=[]; const expression=compiler(arm,{fitRequest,projectNaturalVoice,naturalVoice});
      const mark=(label,error)=>{if(error.code==="ERR_ASSERTION")problems.push([label,error]);throw error;};
      const port={async respond(req){
        if(req.task==="express") {
          packet=req.data;
          if(!preset)return interactionMock.respond(req);
          const name=(archived?id+".1":id)+"."+arm+".express";
          expressionCallIds.push(name);
          return response(name,req,preset,phase==="prehistory"||suite!=="continuation"||mode==="sol").catch(e=>mark(name,e));
        }
        if(!preset)return interactionMock.respond(req);
        const name=(archived?id+".1":id)+".understand";
        const item=shared.get(name);
        if(item){
          try{assert.equal(req.prompt,item.prompt);assert.equal(req.system,item.system);}
          catch(e){return mark(name,e);}
          return item.promise;
        }
        const promise=response(name,req,preset,phase==="prehistory"||suite!=="continuation"||mode==="sol").catch(e=>mark(name,e));
        shared.set(name,{prompt:req.prompt,system:req.system,promise});
        return promise;
      }};
      const runner=new InteractionRunner(e,town.options,{defaults:preset?
        {...mockSettings,provider:"compatible",baseURL:base,model:preset.model,timeoutMs:90_000}:mockSettings},
        preset?{compatible:port}:{mock:port},1,{accepts:j=>j.owner===owner,contact:false,...(expression?{expression}:{})});
      const deferred=[];
      try {
        await runner.run();
        for(let j=interactionView(e).jobs["u-"+owner];j?.status==="waiting";j=interactionView(e).jobs["u-"+owner]){
          const move=Math.min(j.until-e.nowMs,town.options.deferMin*f.MIN);
          if(move<=0)break;
          e.advanceVirtual(move);deferred.push(move);await runner.run();
        }
      } finally {runner.close();}
      const state=interactionView(e), t=state.turns[owner], u=state.jobs["u-"+owner], v=state.jobs["v-"+owner];
      const final=e.snapshot();
      assert.deepEqual(town.restore(readManualSave(writeManualSave(final))).snapshot(),final);
      const playback=town.restore(checkpoint);
      replay(playback,final.journal.slice(checkpoint.journal.length),e.nowMs);
      assert.deepEqual(playback.snapshot(),final);
      const historical=arm==="A"&&oldReplies.has(id);
      if(historical)assert.deepEqual(t?.reply,oldReplies.get(id),id+" A 实际送达不同");
      await log("trials",{id,arm,number,phase,text,before,after:meter(e),packet,
        reply:t?.reply,silence:t?.silence,scope:t?.receipt?.scope,disposition:t?.receipt?.disposition,
        hearing:u&&{status:u.status,error:u.error,source:t?.receipt?.appraisal?.source},expression:v&&{status:v.status,error:v.error,refs:v.refs},
        expressionCallIds,deferred,restore:true,replay:true,historical});
    }));
    for(const [name,error] of problems)await log("failures",{name,message:error.message});
    if(problems.length)throw Error(problems[0][0]+": "+problems[0][1].message.split("\n")[0]);
    if(stop)throw Error(stop);
  }
  if(!continuous){
    for(let i=0;i<cases.length;i+=2)await Promise.all(cases.slice(i,i+2).map(s=>{
      const initial=start(s).snapshot();
      return turn(s,arms.map(arm=>({arm,engine:town.restore(initial)})),{archived:s.archived,snapshot:initial});
    }));
  } else {
    let initial;
    if(suite==="long")initial=start({id:"long-start",text:"",setup:{offset:56,trust:29,ease:38}}).snapshot();
    else {
      const origin=start();
      for(const [i,line] of f.followupHistory.entries())
        await turn({id:"p"+(i+1),text:line.text,phase:"prehistory"},[{arm:"A",engine:origin}],line);
      initial=origin.snapshot();
    }
    const cohorts=arms.map(arm=>({arm,engine:town.restore(initial)}));
    const trajectory=suite==="long"?f.longScript:[...f.followupScript,...f.moodFollowup];
    for(const [i,line] of trajectory.entries()){
      const id=suite==="long"?"l"+String(i+1).padStart(2,"0"):i<17?"c"+String(i+1).padStart(2,"0"):"m"+(i-16);
      await turn({id,text:line.text,number:i+1,phase:"trajectory"},cohorts,line);
    }
  }
  await write("completed",{ok:true});
  console.log(mode,suite,"completed");
}
