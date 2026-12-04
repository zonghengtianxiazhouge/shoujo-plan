import assert from "node:assert/strict";
import {appendFile,mkdir,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {gzipSync} from "node:zlib";
import { freeze,source57,source58 } from "./frozen.mjs";
import { api,client,preset,requestForApi } from "./api.mjs";
import { holdout,trajectory,evolutionScenes,threshold,seed } from "./scenes.mjs";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { personaTown } from "../../src/app/persona-v2-town.ts";
import { effectiveCard,PERSONA_REVIEW,PERSONA_STATE } from "../../src/content/persona-v2/evolution.ts";
import { townStart } from "../../src/content/town/simulation.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, WORK, interactionView } from "../../src/interaction/state.ts";
import { kinds } from "../../src/model/language.ts";
import { interactionMock } from "../../src/model/interaction-mock.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { evolutionBase,evolve } from "./evolution-fixture.mjs";

const [mode,suite,out,selection]=process.argv.slice(2);
const all=["A","A1R","V2","V2+","V2±","V2−policy"];
const isEvolution=["evolution","threshold","matched"].includes(suite);
const arms=selection?.split(",")??(suite==="trajectory"?all.slice(0,5):isEvolution?["before","after"]:all);
assert.ok(["luna","program"].includes(mode)&&["holdout","trajectory","evolution","threshold","matched"].includes(suite)&&out);
assert.ok(arms.length&&new Set(arms).size===arms.length&&arms.every(a=>(isEvolution?["before","after"]:all).includes(a)));
const scenes=suite==="holdout"?holdout:suite==="trajectory"?trajectory:suite==="threshold"?threshold:suite==="matched"?
  [1,2,3].map(n=>({...threshold.find(s=>s.id==="teacher-minute"),id:"teacher-minute-"+n})):evolutionScenes;
const frozenHearing=suite==="matched"? JSON.parse((await readFile(
  new URL("./evidence/threshold/calls.jsonl",import.meta.url),"utf8"))
  .split("\n").find(x=>x.includes('"id":"teacher-minute.after.understand"'))) : null;
if(frozenHearing)assert.ok(frozenHearing.status==="completed"&&frozenHearing.served===preset.model&&frozenHearing.reasoning.effort==="xhigh");
const live=mode==="luna", MIN=60000;
if(live)assert.ok(process.env.OPENAI_API_KEY,"本机进程未配置 OPENAI_API_KEY");
await mkdir(out);
const save=(name,data)=>writeFile(join(out,name+".json"),JSON.stringify(data,null,2)+"\n");
const log=(name,row)=>appendFile(join(out,name+".jsonl"),JSON.stringify(row)+"\n");
await save("manifest",{mode,suite,arms,scenes,seed,control:{source57,source58},
  ...(frozenHearing?{sharedHearing:{from:"threshold/calls.jsonl",id:frozenHearing.id,roleResponse:frozenHearing.raw}}:{}),
  ...(live?{model:preset,max_output_tokens:4096,store:false}:{}),sample:"V2+ 13 条正例；V2± 同一批正例加 6 条反例"});
const services=live?client(log,kinds):null;
const archive=arms.some(a=>a==="A"||a==="A1R")?await freeze():null;
try {
  const controls=archive&&await (async()=>{
    const {officialTown}=await archive.load("src/app/town-session.ts");
    const {experimentalAppraisal}=await archive.load("src/interaction/appraisal.ts");
    const {compiler}=await archive.load("treatments.mjs");
    const {projectNaturalVoice,naturalVoice}=await archive.load("src/model/natural-voice.ts");
    const {fitRequest}=await archive.load("src/model/tasks.ts");
    const {InteractionRunner:Runner}=await archive.load("src/adapters/interaction-runner.ts");
    const {fixture}=await archive.load("research/r21/fixtures.mjs");
    return {town:officialTown({appraisalRules:experimentalAppraisal,languageRevision:2}),Runner,
      compiler:a=>compiler(a,{projectNaturalVoice,naturalVoice,fitRequest}),fixture};
  })();
  const cohorts=arms.map(arm=>{
    if(arm==="A"||arm==="A1R")return {arm,town:controls.town,Runner:controls.Runner,expression:controls.compiler(arm)};
    const town=personaTown(arm==="before"||arm==="after"?"V2":arm,true);
    return {arm,town,Runner:InteractionRunner,compile:town.trial.compile};
  });
  // The #57 fixture sets only synthetic relationship and current mood.
  // Identical world clocks, RNG seed and fixture state are imported into all arms.
  if(suite==="holdout") {
    const fixture=controls?.fixture??await fixtureSource();
    const base=controls?.town??personaTown("V2",true);
    for(const scene of scenes) {
      const initial=fixture(base,scene).snapshot();
      await turn(scene,cohorts.map(c=>({...c,engine:c.town.restore(initial)})));
    }
  } else if(suite==="trajectory") {
    for(const c of cohorts)c.engine=c.town.start(seed,true);
    for(const scene of scenes) {
      const at=Math.max(townStart.startMs+scene.offset*MIN,...cohorts.map(c=>c.engine.nowMs));
      for(const c of cohorts)c.engine.advanceVirtual(at-c.engine.nowMs);
      await turn(scene,cohorts);
    }
  } else {
    const initial=evolutionBase(cohorts[0].town);
    if(suite==="evolution")await writeFile(join(out,"base.save.json.gz"),gzipSync(writeManualSave(initial)));
    const revised=cohorts[0].town.restore(initial);
    const proposal=evolve(revised);
    const after=revised.snapshot();
    assert.deepEqual(after.world.attributes[PERSONA_STATE].decisions.map(x=>x.status),["approved"]);
    assert.deepEqual({...after.world.attributes,[PERSONA_STATE]:initial.world.attributes[PERSONA_STATE]},initial.world.attributes);
    await save("proposal",proposal);
    if(suite==="evolution")await writeFile(join(out,"evolved.save.json.gz"),gzipSync(writeManualSave(after)));
    for(const scene of scenes)await turn(scene,cohorts.map(c=>({...c,engine:c.town.restore(c.arm==="after"?after:initial)})));
  }
  await save("completed",{ok:true});
} finally {archive?.close();}

async function fixtureSource() {
  const frozen=await freeze();
  try {return (await frozen.load("research/r21/fixtures.mjs")).fixture;}
  finally {frozen.close();}
}

async function turn(scene,cohorts) {
  const shared=new Map();
  // Same complete understanding request may be sent once and shared. Nothing
  // from high/low or from historical dialogue is used as xhigh output.
  await Promise.all(cohorts.map(async ({arm,town,Runner,expression,compile,engine:e})=>{
    const id="r23-"+scene.id;
    const initial=e.snapshot();
    command(e,BEGIN,{id,actor:"lead",input:scene.text});
    const ids=[], packets=[], errors=[], seen=[];
    const port={async respond(req) {
      const name=scene.id+"."+arm+"."+req.task;
      packets.push({task:req.task,data:req.data,system:req.system});
      if(req.task==="understand"&&frozenHearing)return {text:frozenHearing.raw};
      if(!live)return interactionMock.respond(req);
      const signature=JSON.stringify(requestForApi(req,kinds));
      let item=req.task==="understand"?shared.get(signature):undefined;
      if(!item){
        item={name,result:services.call(name,req)};
        if(req.task==="understand")shared.set(signature,item);
      }
      ids.push(item.name);
      try {const result=await item.result;seen.push({id:item.name,raw:result.text});return result;}
      catch(e) {errors.push(String(e.message));throw e;}
    }};
    const timeout=118000, defaults=live?{...mockSettings,provider:"compatible",baseURL:api,model:preset.model,timeoutMs:timeout}:mockSettings;
    const roles=compile?{understand:{inputBudget:64000,maxOutput:4096},express:{inputBudget:64000,maxOutput:4096}}:{};
    const runner=new Runner(e,town.options,{defaults,tasks:roles},live?{compatible:port}:{mock:port},1,
      {accepts:j=>j.owner===id,contact:false,...(compile?{compile}:{}),...(expression?{expression}:{})});
    const deferred=[];
    try {
      await runner.run();
      for(let j=interactionView(e).jobs["u-"+id];j?.status==="waiting";j=interactionView(e).jobs["u-"+id]){
        const move=Math.min(j.until-e.nowMs,town.options.deferMin*MIN);
        if(move<=0)break;
        e.advanceVirtual(move);deferred.push(move);await runner.run();
      }
    } finally {runner.close();}
    const final=e.snapshot();
    assert.deepEqual(town.restore(readManualSave(writeManualSave(final))).snapshot(),final,scene.id+" "+arm+" 存读档");
    const playback=town.restore(initial);
    for(const h of final.journal.slice(initial.journal.length)) if(h.kind==="behavior"&&[BEGIN,WORK,PERSONA_REVIEW].includes(h.id)){
      playback.advanceVirtual(h.atMs-playback.nowMs);command(playback,h.id,h.payload);
    }
    playback.advanceVirtual(e.nowMs-playback.nowMs);
    assert.deepEqual(playback.snapshot(),final,scene.id+" "+arm+" 重放");
    const s=interactionView(e), t=s.turns[id];
    const p=e.attribute("life.person.lead");
    const state={trust:s.trust.lead??p.traits.trust,ease:p.mood.immediate.ease,place:p.place,activity:p.active.map(a=>a.id)};
    if(isEvolution&&packets.some(x=>x.task==="express")){
      const pkt=packets.find(x=>x.task==="express");
      const status=effectiveCard(town.bundle.card,e.attribute(PERSONA_STATE),e.nowMs);
      await save(scene.id+"-"+arm+"-compiled",{revision:status.revision,...pkt});
    }
    await log("trials",{scene:scene.id,arm,text:scene.text,at:e.nowMs,state,ids,seen,errors,
      reply:t.reply,silence:t.silence,receipt:t.receipt,evidence:t.frame?.evidence,
      hearing:s.jobs["u-"+id],expression:s.jobs["v-"+id],deferred,restore:true,replay:true,
      ...(live?{}:{packets})});
    process.stdout.write(scene.id+" "+arm+" "+(t.reply?.text??(t.silence?"（沉默）":t.receipt?.disposition??"未送达"))+"\n");
  }));
  if(services?.blocked())throw Error(services.blocked());
}
