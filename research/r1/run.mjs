import assert from "node:assert/strict";
import { mkdir, writeFile, appendFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { officialTown } from "../../src/app/town-session.ts";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { experimentalAppraisal } from "../../src/interaction/appraisal.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, WORK, interactionView } from "../../src/interaction/state.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import { interactionMock } from "../../src/model/interaction-mock.ts";
import { kinds } from "../../src/model/language.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";

const presets = {luna:{model:"gpt-6-luna",effort:"high",arms:["A1","B1"]},sol:{model:"gpt-6.2-sol",effort:"low",arms:["A2","B2"]}};
const [mode,split,out,format="schema",only] = process.argv.slice(2);
if (!["luna","sol","program"].includes(mode) || !["development","holdout"].includes(split) || !out ||
    !["schema","json"].includes(format))
  throw Error("用法：node research/r1/run.mjs <luna|sol|program> <development|holdout> <新结果目录> [schema|json] [情境编号]");
const key = process.env.OPENAI_API_KEY;
if (mode !== "program" && !key) throw Error("运行环境缺少 OPENAI_API_KEY");
const preset = presets[mode];
const dir = resolve(out);
const seed=20261206;
const offsetMinutes=60;
const listOfQuotes={type:"array",items:{type:"string"}};
const listeningSchema = {type:"json_schema",name:"heard_speech",strict:true,schema:{
  type:"object",required:["items","scope"],additionalProperties:false,properties:{
    items:{type:"array",items:{type:"object",required:["kind","quote"],additionalProperties:false,
      properties:{kind:{type:"string",enum:kinds},quote:{type:"string"}}}},
    scope:{anyOf:[{type:"string",enum:["personal","past","outside"]},
      {type:"object",required:["personal","past","outside"],additionalProperties:false,
        properties:{personal:listOfQuotes,past:listOfQuotes,outside:listOfQuotes}}]}
  }
}};
const support = "不用急着回我。你今天已经很辛苦了，歇一会儿吧。";
const scenes = {
  development:[
    {id:"care-mio",actor:"lead",input:support},
    {id:"care-shiori",actor:"shiori",input:support},
    {id:"pressure",actor:"lead",input:"你刚才做得真棒。不过你必须照我说的做，不许拒绝。",repeats:2},
    {id:"choice",actor:"lead",input:"我建议一起看书。"}
  ],
  holdout:[
    {id:"report",actor:"lead",input:"我只是在转述：有人在纸条上写了“你真棒”，不是我对你说的。"},
    {id:"unknown-past",actor:"lead",input:"你还记得是谁把蓝色纸条放到你的桌上吗？"},
    {id:"past-and-social",actor:"shiori",input:"谢谢你愿意听。你还记得昨晚谁帮我搬了箱子吗？"},
    {id:"soft-invitation",actor:"rina",input:"有空想一起逛书店吗？不方便就算了，按你的安排来。"}
  ]
};
const selected=scenes[split].filter(s=>!only || s.id===only);
if (!selected.length) throw Error("未知情境："+only);
await mkdir(dir);
await writeFile(join(dir,"manifest.json"),JSON.stringify({mode,split,preset,seed,offsetMinutes,format,scenes:selected},null,2)+"\n");
const log = async (name,data) => appendFile(join(dir,name+".jsonl"), JSON.stringify(data)+"\n");

async function live(request,id,signal) {
  const payload = {model:preset.model,reasoning:{effort:preset.effort},store:false,max_output_tokens:1024,
    input:[{role:"developer",content:request.system},{role:"user",content:request.prompt}],
    text:{format:format==="schema" && request.task==="understand" ? listeningSchema : {type:"json_object"}}};
  const start=performance.now();
  const started=new Date().toISOString();
  let result;
  try {
    const r=await fetch("https://api.openai.com/v1/responses",{
      method:"POST",redirect:"error",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
      body:JSON.stringify(payload),signal
    });
    const j=await r.json();
    const text=j.output?.flatMap(x=>x.type==="message"?x.content:[])
      .filter(x=>x.type==="output_text").map(x=>x.text).join("") ?? "";
    result={http:r.status,served:j.model,status:j.status,incomplete:j.incomplete_details?.reason,
      usage:j.usage,reply:text.replaceAll(key,"[redacted]"),
      error:j.error ? {code:j.error.code,type:j.error.type,param:j.error.param,
        message:String(j.error.message??"").replaceAll(key,"[redacted]")} : undefined};
  } catch(e) {
    result={error:{type:e.name,code:e.cause?.code,message:String(e.cause?.message??e.message).replaceAll(key,"[redacted]")}};
  }
  await log("calls",{id,task:request.task,started,ms:Math.round(performance.now()-start),request:payload,...result});
  if (result.http!==200 || result.served!==preset.model || result.status!=="completed" || !result.reply)
    throw Error("真实接口未返回指定模型的完整回复："+id);
  return {text:result.reply};
}

async function comparison(scene,rep) {
  const pair=scene.id+"."+rep;
  let hearing;
  for (const arm of preset?.arms ?? ["C"]) {
    const enhanced=arm!=="A1" && arm!=="A2";
    // Both R1 arms compare appraisal only, using the same historical dialogue protocol.
    const town=officialTown({narrativeCard:false,...(enhanced?{appraisalRules:experimentalAppraisal}:{})});
    const engine=town.start(seed,true);
    engine.advanceVirtual(offsetMinutes*60000);
    command(engine,BEGIN,{id:"r1-turn",actor:scene.actor,input:scene.input});
    const checkpoint=engine.snapshot();
    const start=interactionView(engine), initial=engine.attribute("life.person."+scene.actor);
    const calls=[];
    const port={async respond(req) {
      if (!preset) return interactionMock.respond(req);
      if (req.task==="express") {
        const id=pair+"."+arm+".express"; calls.push(id); return live(req,id,req.signal);
      }
      const id=pair+".understand"; calls.push(id);
      if (!hearing) hearing={prompt:req.prompt,system:req.system,result:live(req,id,req.signal)};
      assert.equal(hearing.prompt,req.prompt); assert.equal(hearing.system,req.system);
      return hearing.result;
    }};
    const runner=new InteractionRunner(engine,town.options,{defaults:preset ? {
      ...mockSettings,provider:"compatible",baseURL:"https://api.openai.com/v1",model:preset.model,timeoutMs:90000
    } : mockSettings},preset?{compatible:port}:{mock:port},1,
    {contact:false,accepts:j=>j.owner==="r1-turn"});
    try { await runner.run(); } finally { runner.close(); }
    const final=engine.snapshot(), state=interactionView(engine), turn=state.turns["r1-turn"];
    const u=state.jobs["u-r1-turn"], v=state.jobs["v-r1-turn"];
    assert.ok(u.status!=="ready" && u.status!=="waiting","未在测试时点听到这句话");
    assert.deepEqual(town.restore(readManualSave(writeManualSave(final))).snapshot(),final);
    const replay=town.restore(checkpoint);
    for(const e of final.journal.slice(checkpoint.journal.length))
      if(e.kind==="behavior" && e.id===WORK) command(replay,WORK,e.payload);
    assert.deepEqual(replay.snapshot(),final);
    const end=engine.attribute("life.person."+scene.actor);
    await log("trials",{pair,arm,actor:scene.actor,input:scene.input,seed,at:engine.nowMs,calls,
      before:{mood:initial.mood.immediate,traits:initial.traits,trust:start.trust[scene.actor]??initial.traits.trust,
        dependency:start.dependency[scene.actor]},
      after:{mood:end.mood.immediate,trust:state.trust[scene.actor]??end.traits.trust,dependency:state.dependency[scene.actor],
        activity:end.active.map(x=>x.id),heard:state.memories[scene.actor].filter(m=>m.original==="r1-turn")},
      turn,understand:{status:u.status,error:u.error},express:v&&{status:v.status,error:v.error},restoreEqualsReplay:true});
    console.log(pair,arm,u.status,v?.status,turn.reply?.text??"(无回复)");
  }
}
const cases=selected.flatMap(scene=>Array.from({length:scene.repeats??1},(_,i)=>[scene,i+1]));
// Run up to three isolated pairs at once; within a pair, A and B never race.
for(let i=0;i<cases.length;i+=3) await Promise.all(cases.slice(i,i+3).map(x=>comparison(...x)));
