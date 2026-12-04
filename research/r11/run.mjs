import assert from "node:assert/strict";
import {appendFile,mkdir,writeFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {officialTown} from "../../src/app/town-session.ts";
import {InteractionRunner} from "../../src/adapters/interaction-runner.ts";
import {evaluateHeard,experimentalAppraisal,heardImpact} from "../../src/interaction/appraisal.ts";
import {subjectiveAppraisal} from "../../src/interaction/subjective-appraisal.ts";
import {command} from "../../src/interaction/runtime.ts";
import {BEGIN,STATE,WORK,interactionView} from "../../src/interaction/state.ts";
import {interactionMock} from "../../src/model/interaction-mock.ts";
import {kinds,modelJson} from "../../src/model/language.ts";
import {decodeTurnExpression} from "../../src/model/persona-expression.ts";
import {scopedMeanings} from "../../src/model/speech-scope.ts";
import {links,readSubjectiveHearing,signals} from "../../src/model/social-hearing.ts";
import {mockSettings} from "../../src/model/tasks.ts";
import {project} from "../../src/life/attributes.ts";
import {readManualSave,writeManualSave} from "../../src/storage/schemas.ts";
import {storyView} from "../../src/story/runtime.ts";
import {scenes} from "./scenes.mjs";

const presets={luna:{model:"gpt-6-luna",effort:"high"},sol:{model:"gpt-6.2-sol",effort:"low"}};
const [mode,split,out,...ids]=process.argv.slice(2);
const preset=presets[mode], key=process.env.OPENAI_API_KEY;
if ((!preset&&mode!=="program") || !scenes[split] || !out || ids.some(id=>!scenes[split].some(x=>x.id===id)))
  throw Error("用法：node research/r11/run.mjs <luna|sol|program> <development|holdout> <新目录> [场景…]");
if (preset&&!key) throw Error("缺少 OPENAI_API_KEY");
const dir=resolve(out), seed=20261206, minute=60_000, base="https://api.openai.com/v1";
const fixedLanguage={languageRules:"intent",languageRevision:2};
const selected=scenes[split].filter(x=>!ids.length||ids.includes(x.id));
const arms=preset ? {A:undefined,B:experimentalAppraisal,C:subjectiveAppraisal,D:subjectiveAppraisal} : {D:subjectiveAppraisal};
await mkdir(dir,{recursive:true}).then(async created=>{
  if (!created) throw Error("结果目录已存在，不能覆盖："+dir);
});
await writeFile(join(dir,"manifest.json"),JSON.stringify({preset:preset??null,split,seed,language:fixedLanguage,arms:Object.keys(arms),scenes:selected},null,2)+"\n");
let queue=Promise.resolve();
const log=(file,value)=>queue=queue.then(()=>appendFile(join(dir,file+".jsonl"),JSON.stringify(value)+"\n"));

const str={type:"string"};
const enumeration=values=>({...str,enum:[...values]});
const list=items=>({type:"array",items});
const object=properties=>({type:"object",properties,required:Object.keys(properties),additionalProperties:false});
const common={items:list(object({kind:enumeration(kinds),quote:str})),
  scope:{anyOf:[enumeration(["personal","past","outside"]),object({personal:list(str),past:list(str),outside:list(str)})]}};
function schema(req) {
  if (req.task==="express") return {type:"json_object"};
  const menu=req.data.socialContext;
  const social={};
  if (menu) {
    // The model cannot combine a belief ID with a goal-only relation in the
    // transport schema; the runtime's evidence and authorization checks remain.
    const alternatives=[
      [menu.beliefs,["touches"]], [menu.goals,links.filter(x=>x!=="touches")]
    ].filter(([candidates])=>candidates.length)
      .map(([candidates,relations])=>object({id:enumeration(candidates.map(c=>c.id)),relation:enumeration(relations),quote:str}));
    const association=alternatives.length>1 ? {anyOf:alternatives} :
      alternatives[0]??object({id:str,relation:enumeration(links),quote:str});
    social.social=object({signals:{...list(object({kind:enumeration(signals),quote:str})),maxItems:4},
      links:{...list(association),maxItems:alternatives.length ? 4 : 0}});
  }
  return {type:"json_schema",name:menu?"subjective_hearing":"heard_speech",strict:true,schema:object({...common,...social})};
}
const redact=s=>String(s??"").replaceAll(key||"\0","[redacted]");
async function live(req,id) {
  const request={model:preset.model,reasoning:{effort:preset.effort},store:false,max_output_tokens:2304,
    input:[{role:"developer",content:req.system},{role:"user",content:req.prompt}],text:{format:schema(req)}};
  const start=performance.now(), started=new Date().toISOString();
  let r;
  try {
    const response=await fetch(base+"/responses",{method:"POST",redirect:"error",signal:req.signal,
      headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(request)});
    const j=await response.json();
    const raw=redact(j.output?.flatMap(x=>x.type==="message"?x.content:[]).filter(x=>x.type==="output_text").map(x=>x.text).join(""));
    r={http:response.status,served:j.model,status:j.status,incomplete:j.incomplete_details?.reason,usage:j.usage,raw,
      ...(j.error?{error:{code:j.error.code,type:j.error.type,param:j.error.param,message:redact(j.error.message)}}:{})};
  } catch(e) { r={error:{code:e.cause?.code??e.name,message:redact(e.cause?.message??e.message)}}; }
  const ms=Math.round(performance.now()-start);
  if (r.http===200 && r.served===preset.model && r.status==="completed" && r.raw) {
    try {
      const refs=(req.data.evidence??[]).map(e=>e.ref);
      if(req.task==="express") decodeTurnExpression(req,r.raw,refs);
      else if(req.data.socialContext) readSubjectiveHearing(modelJson(r.raw),req.data.original,req.data.socialContext);
      else scopedMeanings(modelJson(r.raw),req.data.original);
      r.structure="valid";
    } catch(e) { r.structure="invalid"; r.structureError=redact(e.message); }
  }
  await log("calls",{id,task:req.task,started,ms,request,...r});
  if (r.http!==200 || r.served!==preset.model || r.status!=="completed" || !r.raw)
    throw Error("真实接口未完成指定模型请求："+id);
  return {text:r.raw};
}

const person=(e,actor)=>e.attribute("life.person."+actor);
function state(town,e,actor) {
  const p=person(e,actor), i=interactionView(e), s=storyView(e);
  return {at:e.nowMs,ease:project(town.config.life,p,e.nowMs).immediate.ease,trust:i.trust[actor]??p.traits.trust,
    dependency:i.dependency[actor],traits:p.traits,place:p.place,active:p.active.map(a=>a.id),resources:p.resources,
    goals:town.options.cards[actor].goals.filter(g=>s.active[g.id] && s.active[g.id].status!=="paused").map(g=>g.id)};
}
async function dispatch(town,e,actor,id,input,port,liveModel) {
  command(e,BEGIN,{id,actor,input});
  assert.equal(interactionView(e).jobs["u-"+id].status,"ready","入话时间必须可听");
  const runner=new InteractionRunner(e,town.options,{defaults:liveModel ? {
    ...mockSettings,provider:"compatible",baseURL:base,model:preset.model,timeoutMs:85_000
  } : mockSettings},liveModel ? {compatible:port} : {mock:port},1,{contact:false,accepts:j=>j.owner===id});
  try { await runner.run(); } finally { runner.close(); }
}
async function fixture(town,scene) {
  let e=town.start(seed,true), offset=60;
  e.advanceVirtual(offset*minute);
  if(scene.activity) {
    // Search the actual schedule instead of inserting an "already did it" fact.
    while (!person(e,scene.actor).active.some(a=>a.id===scene.activity) && offset<5*1440) {
      e.advanceVirtual(5*minute); offset+=5;
    }
    assert.ok(person(e,scene.actor).active.some(a=>a.id===scene.activity),"找不到真实活动时点");
  }
  if(scene.goal) assert.ok(storyView(e).active[scene.goal],"此情境必须有该本人目标");
  if(scene.history) {
    // A controlled prior exchange through the real engine, not a fake fact.
    // The input does not establish the speaker's motive or any undisclosed event.
    await dispatch(town,e,scene.actor,"preceding",scene.history.player,{async respond(req){
      if(req.task==="understand"){
        const items=[{kind:"chat",quote:scene.history.player}];
        const value={items,scope:"personal",...(req.data.socialContext ? {social:{signals:[],links:[]}} : {})};
        return {text:JSON.stringify(value)};
      }
      return {text:JSON.stringify({say:scene.history.reply,refs:[]})};
    }},false);
    assert.equal(interactionView(e).turns.preceding.reply?.text,scene.history.reply);
  }
  const snap=e.snapshot(), p=snap.world.attributes["life.person."+scene.actor], s=snap.world.attributes[STATE];
  p.mood.immediate.ease=scene.ease;
  s.trust[scene.actor]=scene.trust;
  return town.restore(snap);
}

async function compare(scene) {
  const shared=new Map(), initial=[];
  const rows=await Promise.all(Object.entries(arms).map(async ([arm,appraisalRules])=>{
    const town=officialTown({...fixedLanguage,...(appraisalRules ? {appraisalRules} : {}),
      ...(scene.noBeliefs ? {appraisalBeliefs:{}} : {})});
    const e=await fixture(town,scene);
    const before=state(town,e,scene.actor), checkpoint=e.snapshot();
    initial.push(before);
    const calls=[];
    const liveModel=Boolean(preset&&arm!=="D");
    const port={async respond(req) {
      if (!liveModel) return interactionMock.respond(req);
      const id=scene.id+"."+(req.task==="express" ? arm+".express" : (arm==="C" ? "C" : "AB")+".understand");
      calls.push(id);
      if (req.task==="express") return live(req,id);
      if (!shared.has(id)) shared.set(id,{prompt:req.prompt,system:req.system,result:live(req,id)});
      const hearing=shared.get(id);
      assert.equal(req.prompt,hearing.prompt); assert.equal(req.system,hearing.system);
      const answer=await hearing.result;
      return answer;
    }};
    await dispatch(town,e,scene.actor,"trial",scene.input,port,liveModel);
    const final=e.snapshot(), s=interactionView(e), t=s.turns.trial, replay=town.restore(checkpoint);
    for(const entry of final.journal.slice(checkpoint.journal.length)) {
      if(entry.kind==="behavior" && [BEGIN,WORK].includes(entry.id)) command(replay,entry.id,entry.payload);
    }
    assert.deepEqual(replay.snapshot(),final);
    assert.deepEqual(town.restore(readManualSave(writeManualSave(final))).snapshot(),final);
    const row={scene:scene.id,arm,actor:scene.actor,input:scene.input,seed,before,after:state(town,e,scene.actor),
      calls,turn:t,understand:s.jobs["u-trial"],express:s.jobs["v-trial"],restoreEqualsReplay:true};
    await log("trials",row);
    console.log(scene.id,arm,row.understand.status,row.express?.status,t.receipt?.appraisal?.source??"-",t.reply?.text??"(未开口)");
    return {row,town};
  }));
  for (const start of initial.slice(1)) assert.deepEqual(start,initial[0],"分组世界起点不一致");
  const c=rows.find(x=>x.row.arm==="C"), a=c?.row.turn.receipt?.appraisal;
  if (a?.rules===subjectiveAppraisal && a.source==="model") {
    const {row,town}=c, receipt=row.turn.receipt;
    const common={event:a.event,actor:a.actor,timeline:a.timeline,at:a.at,source:a.source,original:row.input,items:receipt.meanings,scope:receipt.scope};
    const menus=row.turn.appraisalOffer.goals;
    const {ease,trust,temperament,autonomy}=a.subject;
    const legacySubject={ease,trust,temperament,autonomy,goals:menus.filter(g=>a.subject.goals.includes(g.id.slice(5))).map(g=>g.label)};
    // Project the accepted C result into the shared old fields. Recompute each
    // policy with the same clauses, recipient, and interpreted social signals.
    const fixed=[["A",evaluateHeard(common,legacySubject)],["B",evaluateHeard(common,legacySubject,experimentalAppraisal)],
      ["C",a],["C-no-links",evaluateHeard({...common,social:{signals:a.evidence.signals,links:[]}},a.subject,subjectiveAppraisal)]];
    for(const [arm,value] of fixed) await log("fixed",{scene:scene.id,arm,meaning:common.items,scope:common.scope,
      sharedSocial:a.evidence,value,impact:heardImpact(value,a.subject,town.options)});
  }
}
for(let i=0;i<selected.length;i+=4) await Promise.all(selected.slice(i,i+4).map(compare));
