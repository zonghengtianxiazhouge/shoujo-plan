import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { officialTown } from "../../src/app/town-session.ts";
import { castIds } from "../../src/content/town/cast.ts";
import { mechanisms } from "../../src/r3/types.ts";
import { decodeCandidate, submitCognitive, ticket } from "../../src/r3/runtime.ts";
import { townStart } from "../../src/content/town/simulation.ts";
import { installStudyFixture } from "./study-fixture.mjs";

const [profile,output,countArg="8",seedArg=String(townStart.seed),offsetArg="0",daysArg="3",scenario="natural"] = process.argv.slice(2);
const models={luna:{model:"gpt-6-luna",effort:"high"}, sol:{model:"gpt-6.2-sol",effort:"low"}, medium:{model:"gpt-6.2-sol",effort:"medium"}};
const preset=models[profile], count=Number(countArg), seed=Number(seedArg), offset=Number(offsetArg), days=Number(daysArg);
if(!preset || !output || !Number.isSafeInteger(count) || count<1 || count>16 ||
  !Number.isSafeInteger(seed) || seed<0 || !Number.isSafeInteger(offset) || offset<0 || offset>7*24||
  !Number.isSafeInteger(days)||days<1||days>14||!["natural","setback"].includes(scenario))
  throw Error("用法：node research/r3/live.mjs <luna|sol|medium> <新目录> [1–16] [种子] [开始采样的虚拟小时] [天数 1–14] [natural|setback]");
const key=process.env.OPENAI_API_KEY;
if(!key) throw Error("缺少 OPENAI_API_KEY");
const out=resolve(output);
await mkdir(out);
const def=officialTown({r3:mechanisms});
const deliver=scenario==="setback"?installStudyFixture(def):null;
const enhanced=def.start(seed,true), control=def.start(seed,true);
const HOUR=3600000, opening=enhanced.nowMs;
enhanced.advanceVirtual(offset*HOUR);control.advanceVirtual(offset*HOUR);
if(deliver){deliver(enhanced,61);deliver(control,61);}
const start=enhanced.nowMs, end=start+24*days*HOUR;
const considered=new Set();
const records=[];
const note=(file,x)=>appendFile(join(out,file),JSON.stringify(x)+"\n");
const clean=s=>String(s??"").replaceAll(key,"[hidden]");
const worldReader=e=>({nowMs:e.nowMs,getAttribute:key=>e.attribute(key)});
const developer="你是虚构角色生活模拟中的认知提议器。只读角色本人知情的资料。选择下一步值得考虑的方向，不写台词，不代替当事人行动，不宣称任何未发生的事，不决定其他人如何回应，不修改关系、世界或属性。允许搁置，理由写成一句自然中文，不超过 120 字。修复关系只用于已有具体关系困扰。steps 默认空数组；只有本人的休息、学习、消遣确实需要拟定做法时，按先后填一或两个 components 中不重复的 action ID（不是中文名）；不要假定物品一定可用。";
const schema={type:"json_schema",name:"r3_candidate",strict:true,schema:{
  type:"object",required:["ref","motive","strength","reason","steps"],additionalProperties:false,
  properties:{ref:{type:"string"}, motive:{type:"string",enum:["repair","study","explore","rest","share","defer"]},
    strength:{type:"string",enum:["low","moderate","strong"]},reason:{type:"string"},steps:{type:"array",items:{type:"string"}}},
}};
await writeFile(join(out,"manifest.json"),JSON.stringify({preset,ruleset:enhanced.snapshot().world.ruleset,seed,opening,offset,start,until:end,budget:count,
  ...(deliver?{assessment:61}:{})}));
let failures=0, calls=0;
while(!enhanced.ended && enhanced.nowMs<end){
  for(const actor of castIds){
    if(calls>=count) break;
    const t=ticket(worldReader(enhanced),actor);
    if(!t) continue;
    const signature=actor+":"+t.evidence[0].ref;
    if(considered.has(signature)) continue;
    considered.add(signature);
    const starting=enhanced.historySize;
    // Send fictional personality tendencies and scoped context only, never the save, headers, player text or the world log.
    const payload={model:preset.model,reasoning:{effort:preset.effort},max_output_tokens:625,store:false,
      input:[{role:"developer",content:developer},{role:"user",content:JSON.stringify({persona:t.persona,setting:t.setting,evidence:t.evidence,components:t.components})}],
      text:{format:{...schema,schema:{...schema.schema,properties:{...schema.schema.properties,
        steps:{type:"array",items:{type:"string",enum:t.components.map(c=>c.action)}}}}}}};
    let result={};
    const sent=performance.now();
    calls++;
    try{
      const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",redirect:"error",
        headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(95000)});
      const body=await response.json();
      result={http:response.status,served:body.model,status:body.status,usage:body.usage,incomplete:body.incomplete_details?.reason,
        raw:clean(body.output?.flatMap(i=>i.type==="message"?i.content:[]).filter(i=>i.type==="output_text").map(i=>i.text).join("")),
        ...(body.error?{error:{code:body.error.code,message:clean(body.error.message)}}:{})};
      if(!response.ok || body.status!=="completed" || !result.raw) throw Error(result.error?.message??result.incomplete??"模型未送回完整候选");
      const candidate=decodeCandidate(JSON.parse(result.raw));
      submitCognitive(enhanced,t,candidate);
      result.program=enhanced.historyTail(enhanced.historySize-starting).find(x=>x.id==="r3.model")?.payload;
      records.push({ticket:t.ticket,at:t.at,actor,candidate,program:result.program});
    }catch(e){
      failures++;
      result.failure=clean(e.cause?.message??e.message);
    }
    await note("calls.jsonl",{actor,ticket:t.ticket,at:t.at,latencyMs:Math.round(performance.now()-sent),request:payload,...result});
    console.log(t.ticket,result.program?.status??result.failure??"没有提交");
    if(calls===1&&failures===1) throw Error(result.failure);
  }
  enhanced.advanceVirtual(HOUR);
  if(!control.ended) control.advanceVirtual(HOUR);
}
const relevant=r=>r.id.startsWith("r3.")||r.id==="life.action"||r.id==="life.decision";
for(const [label,engine] of [["model",enhanced],["program",control]]){
  const relevantRows=engine.historyTail(engine.historySize).filter(r=>r.atMs>=start&&relevant(r));
  await writeFile(join(out,label+".jsonl"),relevantRows.map(r=>JSON.stringify(r)).join("\n")+"\n");
}
await writeFile(join(out,"result.json"),JSON.stringify({calls,failures,modelUntil:enhanced.nowMs,programUntil:control.nowMs,records},null,2));
