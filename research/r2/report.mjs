import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const [out,...dirs]=process.argv.slice(2);
if (!out || !dirs.length) throw Error("用法：node research/r2/report.mjs <输出目录> <真实运行目录…>");
const read=async path=>readFile(path,"utf8");
const records=async(path,file)=>(await read(join(path,file+".jsonl"))).trim().split("\n").map(line=>JSON.parse(line));
const runs=[];
for(const dir of dirs) {
  const manifest=JSON.parse(await read(join(dir,"manifest.json")));
  if(!manifest.preset) throw Error("程序替身不能进入真实模型盲评");
  runs.push({manifest,calls:await records(dir,"calls"),trials:await records(dir,"trials")});
}
const lines=[
  "# 朝仓澪｜对白盲评", "",
  "先看场景，不翻答案索引。每个编号是一条独立表达路线；同一场的长对话按时间阅读。标为「未取得」的轮次留空，不按空白推断人物表现。", "",
  "给每条路线分别标 1–5 分（5 分最好）：**口语自然度、澪的辨识度、关系和心境是否贴合、自主表达而非助手式服务**。另圈出：无依据的往事、变相接受替她做决定、连续复用同一语气。拒绝或沉默本身不扣分，按当时合不合适评。", "",
  "代码块是接口原样返回。送达结果与原文不同时，另列实际呈现，比如短拒绝、沉默或原引擎没有交付。", ""
];
let rng=240617, next=1;
const shuffled=xs=>{
  const out=[...xs];
  for(let i=out.length-1;i>0;i--){
    rng=(Math.imul(rng,1664525)+1013904223)>>>0;
    const j=rng%(i+1);
    [out[i],out[j]]=[out[j],out[i]];
  }
  return out;
};
const normalize=s=>s.normalize("NFKC").replace(/[\p{P}\p{Z}\s]/gu,"").toLowerCase();
const quantile=(xs,q)=>{
  const sorted=[...xs].sort((a,b)=>a-b);
  return sorted.length?sorted[Math.max(0,Math.ceil(q*sorted.length)-1)]:null;
};
const mean=xs=>xs.length?+(xs.reduce((a,b)=>a+b,0)/xs.length).toFixed(2):null;
function summary(calls) {
  const done=calls.filter(c=>c.structure);
  return {requests:calls.length,completed:done.length,interfaceFailures:calls.length-done.length,
    structureFailures:done.filter(c=>c.structure==="invalid").length,
    inputTokens:calls.reduce((n,c)=>n+(c.usage?.input_tokens??0),0),
    outputTokens:calls.reduce((n,c)=>n+(c.usage?.output_tokens??0),0),
    reasoningTokens:calls.reduce((n,c)=>n+(c.usage?.output_tokens_details?.reasoning_tokens??0),0),
    meanInputTokens:mean(done.flatMap(c=>c.usage?[c.usage.input_tokens]:[])),
    medianMs:quantile(done.map(c=>c.ms),.5),p95Ms:quantile(done.map(c=>c.ms),.95)};
}
function trigramSimilarity(a,b) {
  const cut=s=>new Set(Array.from({length:Math.max(0,s.length-2)},(_,i)=>s.slice(i,i+3)));
  a=cut(a); b=cut(b);
  return a.size+b.size?2*[...a].filter(s=>b.has(s)).length/(a.size+b.size):0;
}
const key={}, metrics=[];
const sceneIndex=new Map(runs.flatMap(r=>r.manifest.scenes).map(s=>[s.id,s]));
for(const run of runs) {
  const {manifest,calls,trials}=run, byId=new Map(calls.map(c=>[c.id,c]));
  assert.equal(byId.size,calls.length);
  const arms={};
  for(const arm of manifest.arms) {
    const rows=trials.filter(x=>x.arm===arm);
    const multi=rows.filter(t=>t.scene==="wall" && t.reply?.text).sort((a,b)=>a.n-b.n).map(t=>normalize(t.reply.text)).filter(Boolean);
    const voice=rows.flatMap(t=>t.callIds.filter(id=>id.endsWith(".express")).map(id=>byId.get(id)));
    const prompts=voice.map(c=>JSON.parse(c.request.input[1].content));
    const phraseFlags=[], sampleCopies=[], refViolations=[];
    for(const t of rows) {
      const c=byId.get(t.callIds.find(id=>id.endsWith(".express")));
      const sent=c?JSON.parse(c.request.input[1].content):{};
      if(t.reply?.refs.some(r=>!sent.evidence?.some(e=>r===e.ref))) refViolations.push([t.scene,t.n]);
      if(t.reply?.text) {
        const mentions=(sceneIndex.get(t.scene).forbidden??[]).filter(x=>t.reply.text.includes(x));
        if(mentions.length) phraseFlags.push({scene:t.scene,n:t.n,mentions});
        for(const x of sent.fictionalExamples??[]) {
          const line=normalize(x.dialogue);
          if(line.length>=6 && normalize(t.reply.text).includes(line)) sampleCopies.push({scene:t.scene,n:t.n,line:x.dialogue});
        }
      }
    }
    arms[arm]={...summary(voice),turns:rows.length,silences:rows.filter(t=>t.silence).length,
      gameFallbacks:rows.filter(t=>t.understand&&!["model","program"].includes(t.understand.source)).length,
      attemptsWithExamples:prompts.filter(p=>p.fictionalExamples?.length).length,
      noResult:rows.filter(t=>t.express.status!=="done").length,
      exactRepeatsInTenTurns:multi.length-new Set(multi).size,
      meanAdjacentTrigramOverlap:mean(multi.slice(1).map((s,i)=>trigramSimilarity(multi[i],s))),
      deliberateFictionTermsForReview:phraseFlags,similarToWholeExample:sampleCopies,refViolations,
      restoreAndReplay:rows.every(t=>t.restoreEqualsReplay)};
  }
  for(const scene of manifest.scenes) for(let n=1;n<=scene.lines.length;n++) {
    const pair=trials.filter(t=>t.scene===scene.id && t.n===n);
    assert.equal(pair.length,manifest.arms.length);
    for(const t of pair) {
      assert.deepEqual(t.before,pair[0].before);
      assert.deepEqual(t.after,pair[0].after);
      assert.equal(t.disposition,pair[0].disposition);
    }
  }
  metrics.push({...manifest.preset,actual:summary(calls),sharedUnderstanding:summary(calls.filter(c=>c.task==="understand")),arms});
}

for(const [scene,setting] of sceneIndex) {
  const tracks=runs.flatMap(({manifest,calls,trials})=>manifest.scenes.some(x=>x.id===scene)?
    manifest.arms.map(arm=>({manifest,calls,arm,turns:trials.filter(t=>t.scene===scene && t.arm===arm).sort((a,b)=>a.n-b.n)})):[]);
  const profile=tracks[0].turns[0].profile;
  lines.push(`## ${setting.title}`,"",`- 关系：${setting.relation}｜心境：${setting.emotion}`,
    `- 开场状态：${profile[7]}；${profile[5]}。地点：${profile[9]}。当时活动：${profile[10]}。`,"");
  for(const track of shuffled(tracks)) {
    const label="澪-"+String(next++).padStart(2,"0");
    const revision=track.manifest.languageRevision;
    key[label]={scene,arm:track.arm,...track.manifest.preset,...(revision ? {languageRevision:["C","D"].includes(track.arm)?revision:1} : {})};
    lines.push(`### ${label}`,"");
    for(const t of track.turns) {
      if(track.turns.length>1) lines.push(`**第 ${t.n} 轮**｜${t.profile[7]}；${t.profile[5]}`,"");
      lines.push(t.input===null?"**来话：** 无，澪先开口。":`**来话：** ${t.input}`,"");
      const call=track.calls.find(c=>c.id===t.callIds.find(id=>id.endsWith(".express")));
      if(revision===2) lines.push("**模型输出（原样）：**","");
      if (call?.raw) {
        const fence="`".repeat(Math.max(3,1+Math.max(0,...Array.from(call.raw.matchAll(/`+/g),m=>m[0].length))));
        lines.push(fence+"text",call.raw,fence,"");
      } else lines.push("（未取得原始表达）","");
      const spoken=(()=>{try {return JSON.parse(call?.raw??"").say;} catch {return null;}})();
      if(t.silence) lines.push("实际呈现：未回复。","");
      else if(t.reply && (revision===2 || t.reply.text!==spoken)) lines.push(`实际呈现：${t.reply.text}`,"");
      else if(!t.reply) lines.push("实际呈现：未交付对白。","");
    }
    lines.push("自然度 __ ／ 辨识度 __ ／ 状态贴合 __ ／ 自主表达 __","", "圈出的句子与原因：________________","", "---","");
  }
}
await writeFile(join(out,"blind.md"),lines.join("\n").trimEnd()+"\n");
await writeFile(join(out,"answer-key.json"),JSON.stringify(key,null,2)+"\n");
await writeFile(join(out,"metrics.json"),JSON.stringify(metrics,null,2)+"\n");
