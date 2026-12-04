import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { api, client, preset, requestForApi } from "../r23/api.mjs";
import { freeze } from "../r23/frozen.mjs";
import { holdout as oldHoldout, trajectory } from "../r23/scenes.mjs";
import { authorCommit, loadMaterials } from "./materials.mjs";
import { pathRequests } from "./paths.mjs";
import { heldStudy } from "./held.mjs";
import { diagnostic, repetitions, r22Commit, r23Commit, screeningArms, screeningNumbers, explorationSeed, shuffled } from "./plan.mjs";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { personaTown } from "../../src/app/persona-v2-town.ts";
import { townStart } from "../../src/content/town/simulation.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, WORK, interactionView } from "../../src/interaction/state.ts";
import { kinds, modelJson } from "../../src/model/language.ts";
import { townInteractionMock } from "../../src/model/town-mock.ts";
import { authorStudy } from "../../src/model/r24-materials.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";

const [mode,suite,out,selection,privateSource]=process.argv.slice(2);
assert.ok(["offline","luna"].includes(mode)&&["diagnostic","paths","screen","repair","oral","long","continuation","held","scripts"].includes(suite)&&out,
  "node research/r24/run.mjs offline|luna <阶段> <新目录> [组别或冻结名单] [本机私有题库]");
const live=mode==="luna", min=60_000;
assert.ok(resolve(out).toLowerCase().startsWith((resolve("research/r24/local")+sep).toLowerCase()),
  "真实记录、快照和内测材料只写入忽略目录");
const held=["held","scripts"].includes(suite)?await heldStudy(suite,selection,privateSource):null;
const arms=held?.pin.candidates??selection?.split(",")??(suite==="screen"?screeningArms:suite==="diagnostic"?["V2","L-A","A","A1R"]:["L-A"]);
assert.ok(new Set(arms).size===arms.length);
const settings={...mockSettings,...(live?{provider:"compatible",baseURL:api,model:preset.model,timeoutMs:118000}:{}),
  inputBudget:64000,maxOutput:4096};
const data=await loadMaterials();
const git=(commit,path)=>execFileSync("git",["show",commit+":"+path],{encoding:"utf8",maxBuffer:32*1024*1024});
const archive=await freeze();
try{
  const {fixture}=await archive.load("research/r21/fixtures.mjs");
  const {groups,spokenScenes,spokenFixture}=await archive.load("research/r2/spoken-v01.mjs");
  const source22=JSON.parse(git(r22Commit,"research/r22/evidence/oral-luna/manifest.json"));
  const archivedSetups=new Map(source22.cases.map(x=>[x.number,x.setup]));
  const originalSetups=new Map(spokenScenes.map(x=>[x.number,x]));
  const oral=groups.flatMap(({name,inputs},group)=>inputs.map((text,i)=>{
    const number=group*8+i+1, id="s"+String(number).padStart(2,"0");
    const chart=originalSetups.get(number), setup=chart??archivedSetups.get(number)??
      {offset:63,trust:group===0?13:82,ease:group===0?33:55};
    assert.equal(setup.lines?.[0]??setup.text??text,text);
    return {id,number,category:name,text,chart,setup};
  }));
  assert.equal(oral.length,64);
  const tracks=suite==="long"||suite==="continuation"?
    JSON.parse(git(r22Commit,`research/r22/evidence/${suite}-luna/manifest.json`)):null;
  const selected=held?(held.selected??held.tracks.flatMap(t=>t.turns.map((x,i)=>({...x,id:t.id+"-"+(i+1),cluster:t.id})))) :
    suite==="screen"?oral.filter(x=>screeningNumbers.includes(x.number)):suite==="oral"?oral:
    suite==="paths"?oral.filter(x=>[1,11,21,42].includes(x.number)):
    suite==="repair"?oral.filter(x=>[10,20,23,28,33,37,38,40,53,58,60,64].includes(x.number)):
    suite==="diagnostic"?diagnostic.map(id=>{
      const scene=[...oldHoldout,...trajectory].find(x=>x.id===id);
      return {...scene,setup:{trust:80,ease:55,...scene}};
    }):tracks.trajectory.map((x,i)=>({...x,id:suite+"-"+(i+1)}));
  await mkdir(out);
  const json=(name,value)=>writeFile(join(out,name+".json"),JSON.stringify(value,null,2)+"\n");
  const log=(name,value)=>appendFile(join(out,name+".jsonl"),JSON.stringify(value)+"\n");
  const service=live?client(log,kinds):null;
  const call=async(name,req)=>{
    const request=requestForApi(req,kinds);
    await log("packets",{id:name,task:req.task,digest:digest(request),data:req.data,...(req.diagnostics??{})});
    if(!live){
      await log("requests",{id:name,request});
      const response=await townInteractionMock.respond(req);
      await log("calls",{id:name,task:req.task,raw:response.text,origin:"offline-fixture"});
      return response;
    }
    return service.call(name,req);
  };
  const prime=arms.some(a=>a==="A"||a==="A1R")?await historical():null;
  const cohort=arms.map(arm=>{
    if(arm==="A"||arm==="A1R")return {arm,...prime,expression:prime.compiler(arm)};
    if(arm==="V2")return {arm,town:personaTown("V2",true),Runner:InteractionRunner};
    const [variant, setting]=arm.split(":");
    const name=arm==="P3-live"?"L-A":variant;
    const window=setting==="window2"?2:undefined;
    return {arm,town:personaTown(name==="L-E0"?"V2+":"V2",true,
      authorStudy(data,name,window,setting)),Runner:InteractionRunner};
  });
  const history=new Map(); // share the outcome, including failure; no expression reused
  const count=["screen","diagnostic","paths","held","repair"].includes(suite)?repetitions:suite==="scripts"?2:1;
  const manifest={mode,stage:suite,arms,seed:explorationSeed,authorCommit,r22Commit,r23Commit,settings:preset,
    fixedPrehistory:tracks?.prehistory??null,conditions:selected.map(({chart,...x})=>x),repetitions:count,
    variation:"same actual hearing packet shared only within condition; independent expression call per sample"};
  await json("manifest",manifest);
  if(held?.tracks){
    const work=shuffled(held.tracks.flatMap(t=>Array.from({length:count},(_,n)=>cohort.map(c=>({t,c,n:n+1}))).flat()),explorationSeed);
    await Promise.all(Array.from({length:Math.min(8,work.length)},async()=>{
      for(;;){
        if(service?.blocked())return;
        const task=work.shift();if(!task)return;
        const {t,c,n}=task;
        const e=t.unconditioned?c.town.start(explorationSeed,true):fixture(c.town,{...t.setup,id:t.id,text:t.turns[0].text});
        if(t.unconditioned)await advance(e,t.setup.offset);
        for(const [i,step] of t.turns.entries()){
          e.advanceVirtual(step.advance==="next-virtual-day"?1440*min:2*min);
          await visit(c,e,{...step,id:t.id+"-"+(i+1),cluster:t.id},n,false);
        }
      }
    }));
  } else if(tracks){
    const starter=personaTown("V2",true,{});
    const shared=starter.start(explorationSeed,true);
    for(const [i,x] of (tracks.prehistory??[]).entries()){
      await advance(shared,x.offset);
      await visit({arm:"history",town:starter,Runner:InteractionRunner},shared,{...x,id:"prefix-"+i},1,false);
    }
    await Promise.all(cohort.map(async c=>{
      const e=tracks.prehistory?c.town.restore(retarget(shared.snapshot(),c.town)):c.town.start(explorationSeed,true);
      for(const scene of selected){await advance(e,scene.offset);await visit(c,e,scene,1,false);}
    }));
  } else {
    const tasks=[];
    const fixtureTown=personaTown("V2",true,{});
    for(const condition of selected){
      const engine=condition.chart?spokenFixture(fixtureTown,condition.chart,condition.chart.seed??explorationSeed).engine:
        fixture(fixtureTown,{...condition.setup,id:condition.id,text:condition.text});
      if(condition.setup.priorCriticism){
        const id="held-known-prior", input="你很烦，怎么什么都要管。";
        command(engine,BEGIN,{id,actor:"lead",input});
        const s=interactionView(engine);
        const ticket={id:"u-"+id,task:"understand",timeline:s.timeline};
        command(engine,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
        command(engine,WORK,{...ticket,op:"result",attempt:1,mode:"mock",
          value:{items:[{kind:"criticize",quote:input}],scope:"personal"}});
        const speaker={...ticket,id:"v-"+id,task:"express"};
        command(engine,WORK,{...speaker,op:"claim",attempt:0,refs:[]});
        command(engine,WORK,{...speaker,op:"result",attempt:1,mode:"mock",value:{text:"这话挺难听的。",refs:[]}});
        assert.ok(interactionView(engine).turns[id]?.reply,"必须实际写入所需冒犯前史");
        engine.advanceVirtual(2*min);
      }
      const initial=engine.snapshot();
      const save=writeManualSave(initial);
      await writeFile(join(out,condition.id+".save.json.gz"),gzipSync(save));
      await log("snapshots",{id:condition.id,digest:digest(save)});
      for(let n=1;n<=count;n++)for(const c of cohort)tasks.push({condition,initial,n,c});
    }
    const queue=shuffled(tasks,explorationSeed);
    const workers=Array.from({length:Math.min(8,queue.length)},async()=>{
      for(;;){
        if(service?.blocked())return;
        const item=queue.shift(); if(!item)return;
        const {c,condition,initial,n}=item;
        await visit(c,c.town.restore(retarget(initial,c.town)),condition,n,suite!=="diagnostic"&&c.arm!=="P3-live");
      }
    });
    await Promise.all(workers);
  }
  if(service?.blocked())throw Error(service.blocked());
  await json("completed",{attempted:true});

  function digest(value){return createHash("sha256").update(typeof value==="string"?value:JSON.stringify(value)).digest("hex");}
  function retarget(s,town){
    // Only our seeded research fixture is retargeted. User imports never do so.
    return {...s,world:{...s.world,ruleset:town.registry.id,attributes:Object.fromEntries(
      Object.entries(s.world.attributes).filter(([k])=>k!=="persona-v2.revisions"))}};
  }
  async function advance(e,offset){
    const at=townStart.startMs+offset*min;
    if(at>e.nowMs)e.advanceVirtual(at-e.nowMs);
  }
  async function visit(c,e,scene,n,reuse){
    const name=`${scene.id}.${c.arm}.${n}`, id="r24-"+scene.id;
    const initial=e.snapshot();
    command(e,BEGIN,{id,actor:"lead",input:scene.text});
    const ids=[], decoded={}, errors=[];
    let expressionRequest;
    const port={async respond(req){
      let ref=name+"."+req.task, response;
      try{
        if(req.task==="express") expressionRequest=req;
        if(req.task==="understand"&&reuse){
          const key=scene.id+":"+digest(requestForApi(req,kinds));
          let saved=history.get(key);
          if(!saved){
            saved={ref,response:call(ref,req)};
            history.set(key,saved);
          }
          ({ref,response}=saved);
        } else response=call(ref,req);
        ids.push(ref);
        return await response;
      } catch(e){errors.push({id:ref,error:e.message});throw e;}
    }};
    const runner=new c.Runner(e,c.town.options,{defaults:settings},live?{compatible:port}:{mock:port},1,
      {accepts:j=>j.owner===id,contact:false,
        ...(c.town.trial?{compile:c.town.trial.compile}:{}),...(c.expression?{expression:c.expression}:{}),
        decoded:(j,value)=>{decoded[j.task]=value;}});
    try {
      await runner.run();
      for(let j=interactionView(e).jobs["u-"+id];j?.status==="waiting";j=interactionView(e).jobs["u-"+id]){
        const move=Math.min(j.until-e.nowMs,c.town.options.deferMin*min);
        if(move<=0)break;
        e.advanceVirtual(move);await runner.run();
      }
    } finally { runner.close(); }
    const final=e.snapshot(), view=interactionView(e), t=view.turns[id];
    const playback=c.town.restore(initial);
    for(const h of final.journal.slice(initial.journal.length))if(h.kind==="behavior"&&[BEGIN,WORK].includes(h.id)){
      playback.advanceVirtual(h.atMs-playback.nowMs);command(playback,h.id,h.payload);
    }
    playback.advanceVirtual(e.nowMs-playback.nowMs);
    assert.deepEqual(playback.snapshot(),final,name+" 确定性重放");
    const restored=c.town.restore(readManualSave(writeManualSave(final)));
    assert.deepEqual(restored.snapshot(),final,name+" 存读档");
    const p=e.attribute("life.person.lead"), hearing=view.jobs["u-"+id], expression=view.jobs["v-"+id]??null;
    await log("trials",{id:name,scene:scene.id,cluster:scene.cluster??scene.id,arm:c.arm,n,text:t.input,at:e.nowMs,
      initialDigest:digest(writeManualSave(initial)),state:{trust:view.trust.lead??p.traits.trust,ease:p.mood.immediate.ease,
        profile:t.frame?.profile},ids,decoded,receipt:t.receipt,reply:t.reply,
      savedReply:interactionView(restored).turns[id].reply,silence:t.silence??null,hearing,expression,errors});
    if(suite==="paths" && c.arm!=="P3-live" && expressionRequest){
      try {
        const {packetDigest,...paths}=pathRequests(expressionRequest);
        for(const [path,original] of shuffled(Object.entries(paths),explorationSeed+n)){
          const ref=name+"."+path;
          const req={...original,signal:new AbortController().signal};
          try {
            const {text}=await call(ref,req);
            let parsed;
            try {parsed=req.responseFormat?.type==="text"?text:modelJson(text);}
            catch(e){await log("path-trials",{ref,path,packetDigest,error:e.message,text});continue;}
            await log("path-trials",{ref,path,packetDigest,text,parsed,delivered:null});
          } catch(e){await log("path-trials",{ref,path,packetDigest,error:e.message});}
        }
      } catch(e){await log("path-trials",{ref:name,error:e.message,eligible:false});}
    }
    process.stdout.write(name+" "+(t.reply?"delivered":t.silence?"silence":hearing.error??expression?.error??"not-delivered")+"\n");
  }

  async function historical(){
    const {officialTown}=await archive.load("src/app/town-session.ts");
    const {experimentalAppraisal}=await archive.load("src/interaction/appraisal.ts");
    const {compiler}=await archive.load("treatments.mjs");
    const {projectNaturalVoice,naturalVoice}=await archive.load("src/model/natural-voice.ts");
    const {fitRequest}=await archive.load("src/model/tasks.ts");
    const {InteractionRunner:Runner}=await archive.load("src/adapters/interaction-runner.ts");
    return {town:officialTown({appraisalRules:experimentalAppraisal,languageRevision:2}),Runner,
      compiler:arm=>compiler(arm,{projectNaturalVoice,naturalVoice,fitRequest})};
  }
} finally {archive.close();}
