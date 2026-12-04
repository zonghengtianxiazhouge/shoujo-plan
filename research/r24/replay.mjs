import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { deliveredVoice } from "../../src/model/persona-expression.ts";
import { modelJson } from "../../src/model/language.ts";
import { revisedHearing, scopedMeanings, speechInput } from "../../src/model/speech-scope.ts";
import { r22Commit } from "./plan.mjs";

const lines = text=>text.trim().split(/\r?\n/u).map(line=>JSON.parse(line));
const read=(s,f)=>readFile(new URL("../r23/evidence/"+s+"/"+f+".jsonl",import.meta.url),"utf8").then(lines);
const git=(path)=>execFileSync("git",["show",r22Commit+":"+path],{encoding:"utf8",maxBuffer:16*1024*1024});
const [calls, reqs, trials, hCalls, hTrials, hReqs]=await Promise.all([
  read("trajectory","calls"),read("trajectory","requests"),read("trajectory","trials"),
  read("holdout","calls"),read("holdout","trials"),read("holdout","requests"),
]);
const byId=(rows,id)=>{const r=rows.find(x=>x.id===id);assert.ok(r,id);return r;};
const scene=(rows,id,arm)=>{const r=rows.find(x=>x.scene===id&&x.arm===arm);assert.ok(r,id);return r;};
for(const [id,nature] of [["day2-3","habit"],["day2-4","player-action"]]){
  const row=byId(calls,id+".A.understand"), text=scene(trials,id,"A").text, raw=modelJson(row.raw);
  const before=scopedMeanings(raw,text), after=revisedHearing(raw,text);
  assert.equal(after.scope,"personal");
  if(nature==="habit")assert.equal(before.scope,"past");
  else {
    assert.notEqual(speechInput(text,before.scope).input,text);
    assert.equal(after.items.at(-1).kind,"inform");
  }
  console.log(JSON.stringify({id,nature,text,before,after,inputBefore:speechInput(text,before.scope).input,inputAfter:text}));
}
const day2=byId(calls,"day2-1.V2.understand");
const schema=byId(reqs,day2.id).request.text.format.schema.properties.scope.anyOf[1];
const actual=byId(reqs,day2.id).request.input[0].content;
assert.deepEqual(schema.required,["personal","past","outside"]);
assert.ok(actual.includes("省略空类"));
assert.equal(day2.status,"incomplete");
assert.equal(day2.incomplete.reason,"max_output_tokens");
assert.throws(()=>modelJson(day2.raw));
console.log(JSON.stringify({id:day2.id,incomplete:day2.incomplete.reason,scopeSchema:schema.required,promptOmittedClasses:true,
  archivedDelivered:["V2","V2+","V2±"].map(a=>scene(trials,"day2-1",a).reply?.text),
  inference:"提示与协议冲突，旧回包未闭合；单次回包不能证明因果"}));

const replacements=[];
for (const [cs,ts,rs] of [[calls,trials,reqs],[hCalls,hTrials,hReqs]]){
  for(const t of ts){
    const id=t.scene+"."+t.arm+".express", call=cs.find(row=>row.id===id);
    if (!call?.raw||!t.reply)continue;
    let original;
    try { const raw=modelJson(call.raw); original=raw.say??raw.impression??raw.text; } catch{continue;}
    if(typeof original==="string"&&original!==t.reply.text) replacements.push({case:t.scene,id,original,delivered:t.reply.text,
      text:t.text,request:JSON.parse(byId(rs,id).request.input.at(-1).content),raw:modelJson(call.raw)});
  }
}
for(const row of replacements.filter(r=>r.request.unconfirmedPast===true)){
  const isHabit=row.case==="day2-3";
  const input={task:"express",data:{...row.request,expressionRevision:"r24",originalSpeech:row.text,
    ...(isHabit?{unconfirmedPast:false,speechScope:"personal"}:{})}};
  let revised;
  try { revised=deliveredVoice(input,row.raw,[]).text; } catch(e){ revised={failure:e.message}; }
  console.log(JSON.stringify({id:row.id,original:row.original,delivered:row.delivered,revised,
    ...(isHabit?{reason:"应重新生成普通接话；旧回包是旧协议的 impression，不拿它冒充新结果"}:{})}));
}
assert.ok(replacements.some(x=>/day2-3/.test(x.id)));
assert.equal(replacements.filter(x=>x.case==="unavailable").length,6);

const oral=JSON.parse(git("research/r22/evidence/oral-luna/manifest.json"));
const historic=lines(execFileSync("git",["show",
  oral.oral+":research/r2/evidence/spoken-v01/luna/trials.jsonl"],{encoding:"utf8",maxBuffer:16*1024*1024}));
const oldBook=historic.find(r=>r.scene==="s14"&&r.arm==="A");
assert.equal(oldBook?.reply?.text,"我没印象。");
console.log(JSON.stringify({id:"历史原版·口语第 14 条",source:oral.oral,reply:oldBook.reply.text,
  manifestRecords:oral.cases.length,remark:"#58 主表未覆盖编号 7、14、19、57；本轮直接从固定原话文件读取 64 条"}));
