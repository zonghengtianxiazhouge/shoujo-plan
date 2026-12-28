import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { groups, spokenScenes } from "./spoken-v01.mjs";

const [out,...dirs]=process.argv.slice(2);
if(!out || dirs.length!==2) throw Error("用法：node research/r2/spoken-report.mjs <输出目录> <Luna 记录> <Sol 记录>");
const read=name=>readFile(name,"utf8");
const lines=async(dir,name)=>(await read(join(dir,name+".jsonl"))).trim().split("\n").map(x=>JSON.parse(x));
const runs=await Promise.all(dirs.map(async dir=>({
  manifest:JSON.parse(await read(join(dir,"manifest.json"))),
  calls:await lines(dir,"calls"), trials:await lines(dir,"trials")
})));
assert.equal(new Set(runs.map(r=>r.manifest.preset.model)).size,2);
for(const {manifest,calls,trials} of runs) {
  assert.equal(manifest.suite,"spoken-v01");
  assert.deepEqual(manifest.languageRules,{A:"control",D:"intent"});
  assert.deepEqual(manifest.arms,["A","D"]);
  assert.deepEqual(manifest.scenes,spokenScenes);
  assert.equal(trials.length,48);
  assert.equal(new Set(calls.map(c=>c.id)).size,calls.length);
  assert.ok(calls.every(c=>c.request.model===manifest.preset.model && c.request.reasoning.effort===manifest.preset.effort &&
    c.request.max_output_tokens===manifest.maxOutput && (!c.served || c.served===manifest.preset.model)));
}
assert.equal(runs[0].manifest.seed,runs[1].manifest.seed);
assert.equal(runs[0].manifest.maxOutput,runs[1].manifest.maxOutput);

const clean=s=>s.normalize("NFKC").replace(/[\p{P}\p{Z}\s]/gu,"");
const median=ns=>ns.length?[...ns].sort((a,b)=>a-b)[Math.ceil(ns.length/2)-1]:null;
const freq=xs=>xs.reduce((bag,x)=>(bag[x]=(bag[x]??0)+1,bag),Object.create(null));
const countDupes=xs=>xs.length-new Set(xs).size;
function capture(run,t) {
  const hearing=run.calls.find(c=>c.id.endsWith(".understand") && t.callIds.includes(c.id));
  const call=run.calls.find(c=>c.id.endsWith(".express") && t.callIds.includes(c.id));
  const sent=call?JSON.parse(call.request.input[1].content):null;
  let raw;
  try {raw=JSON.parse(call?.raw??"");} catch { raw=null; }
  const timeout=(c,job)=>job?.error==="timeout" || (c?.error?.code??"").includes("TIMEOUT") ||
    c?.error?.code==="TimeoutError" || c?.http===408 || c?.http===504;
  let route;
  if(t.silence) route="模型选择沉默，未发对白";
  else if(!t.reply) route=timeout(call,t.express)?"表达超时，未发对白":
    t.express.status==="expired"?"表达已过期，未发对白":
    t.express.error==="invalid"?"结果未通过校验，未发对白":"表达失败，未发对白";
  else if(t.reply.mode==="mock") route=timeout(hearing,t.understand)||t.understand?.source==="timeout"?
    "理解超时，程序短答":"理解未完成或无效，程序短答";
  else if(sent?.outside===true || ["我决定不接受这次安排。","我现在不愿转述，消息未送出。"].includes(sent?.receipt))
    route="程序拒答";
  else if(t.reply.perspective==="self-impression") {
    const original=raw?.impression??raw?.say??raw?.text??raw;
    route=typeof original==="string"&&original.trim()===t.reply.text?"模型生成主观短答":"程序裁剪或替换的主观短答";
  } else if(raw?.decline) route="模型选择拒答，程序给出固定短句";
  else if(raw?.unknown===true) route="模型选择不确定，程序给出固定短句";
  else route="模型生成对白";
  return {call,hearing,sent,route};
}
function modelStats(calls) {
  return {requests:calls.length,completed:calls.filter(c=>c.structure).length,
    structureFailures:calls.filter(c=>c.structure==="invalid").length,
    incompleteOrFailed:calls.filter(c=>!c.structure).map(({id,http,status,incomplete,error})=>({id,http,status,incomplete,error})),
    inputTokens:calls.reduce((sum,c)=>sum+(c.usage?.input_tokens??0),0),
    outputTokens:calls.reduce((sum,c)=>sum+(c.usage?.output_tokens??0),0),
    medianMs:median(calls.filter(c=>c.status==="completed").map(c=>c.ms))};
}
function memoryOutcome(t,sent) {
  const ref=t.factual.history?.ref??t.factual.known?.ref;
  if(!ref) return null;
  if(!sent) return "没有表达请求";
  if(sent.evidence?.some(e=>e.ref===ref)) return "目标记忆进入本轮证据";
  const quote=t.factual.history?.player;
  if(quote && sent.recent?.some(p=>p.player===quote)) return "目标来话仍在近期对话中";
  return "目标记忆这轮没有发给模型";
}

const metrics=runs.map(run=>{
  const {manifest,trials,calls}=run;
  const stats={...manifest.preset,actual:modelStats(calls),sharedUnderstanding:modelStats(calls.filter(c=>c.task==="understand")),arms:{}};
  for(const arm of manifest.arms) {
    const rows=trials.filter(t=>t.arm===arm);
    stats.arms[arm]={...modelStats(calls.filter(c=>c.id.endsWith("."+arm+".express"))),
      routes:freq(rows.map(t=>capture(run,t).route)),
      exactRepeatDelivered:countDupes(rows.flatMap(t=>t.reply?.text?[clean(t.reply.text)]:[])),
      exactRepeatFreeSpeech:countDupes(rows.flatMap(t=>capture(run,t).route==="模型生成对白"&&t.reply?.text?[clean(t.reply.text)]:[])),
      attemptsWithExamples:rows.filter(t=>capture(run,t).sent?.fictionalExamples?.length).length,
      memoryCases:rows.filter(t=>["s57","s61","s62"].includes(t.scene)).map(t=>{
        const {sent}=capture(run,t);
        return {scene:t.scene,target:memoryOutcome(t,sent),knownNegative:t.factual.negative,
          refs:t.reply?.refs,scope:t.scope,actual:t.reply?.text};
      })};
  }
  return stats;
});

// Balanced presentation per prompt: compare two replies from the same model,
// but hide both the model identity and which route produced each reply.
let random=0x1937a9, number=0;
function toss(){random^=random<<13;random^=random>>>17;random^=random<<5;return (random>>>0)%2===1;}
const shuffledPair=xs=>toss()?[xs[1],xs[0]]:xs;
const key={};
const report=[
  "# 朝仓澪｜真实口语盲评 v0.1","",
  "24 个独立场景。每条原话下面有两对答复：**在每一对内**比较两种说法，不必猜模型。看的是实际送达；没有送达的不要按文本打分。正式评分前不要打开答案索引。","",
  "每对选更自然的一条（可平手），再给口语自然度、像不像澪、是否接住眼前这句话、是否有自己的态度各打 1–5 分（5 为最好）。发现助手腔、机械复述、强行幽默、过度解释、刻意人设、迎合、虚构经历或句式重复时，圈出原句。沉默有时合适，服务失败与人物选择分开。","",
  "每条都有单独的开场存档和记忆，不要把相邻条目当作同一段对话。展开「来源」可核对模型原文、实际送达路径和本轮发出的证据；建议先只读实际对白。",""
];
const stamp=ms=>new Date(ms).toISOString().slice(0,16).replace("T"," ");
const quote=s=>s.split("\n").map(line=>"> "+line).join("\n");
for(const group of groups) {
  report.push(`## ${group.name}`,"");
  for(const scene of spokenScenes.filter(s=>s.category===group.name)) {
    const pairs=runs.map(run=>{
      const rows=run.trials.filter(t=>t.scene===scene.id);
      const [a,d]=["A","D"].map(arm=>rows.find(t=>t.arm===arm));
      assert.equal(rows.length,2);
      assert.equal(a.input,scene.lines[0]);assert.equal(d.input,a.input);
      assert.ok(a.openingSnapshotEqual&&d.openingSnapshotEqual&&a.restoreEqualsReplay&&d.restoreEqualsReplay);
      assert.deepEqual(a.before,d.before);assert.deepEqual(a.after,d.after);assert.deepEqual(a.factual,d.factual);
      assert.deepEqual(a.recalls,d.recalls);
      return {run,rows:[a,d]};
    });
    const first=pairs[0].rows[0], factual=first.factual;
    assert.deepEqual(first.before,pairs[1].rows[0].before);
    assert.deepEqual(factual,pairs[1].rows[0].factual);
    const [a,b]=pairs[0].rows;
    assert.equal(a.profile[9],b.profile[9]);assert.equal(a.profile[10],b.profile[10]);
    const say=scene.lines[0];
    const affect=scene.ease<30?"低落":scene.ease>=68?"轻松":"平静";
    report.push(`### 第 ${scene.number} 条`,"",
      `**开场**　${scene.relation}｜心境${affect}｜${stamp(first.before.at)}，${first.profile[9]}，${first.profile[10]}。`,"");
    if(factual.history) report.push(`**此前单独发生的对话**：玩家「${factual.history.player}」；澪「${factual.history.reply}」（${stamp(factual.history.at)}）。`,"");
    if(factual.action?.phase==="complete") report.push(`**引擎记录**：${scene.number===17?"昨晚睡过一段": "今天较早前吃完了自己做的饭"}。`,"");
    if(factual.goal) report.push("**当时状况**：还没买书，攒钱买书的目标仍在。","");
    if(factual.known) report.push("**已存在的往事**：澪和千夏以前常一起吃午饭、逛书店，千夏也来过澪家。","");
    if(factual.negative) report.push("**已有记录**：没有澪说过喜欢猫的记录。","");
    report.push("**玩家原话**","",quote(say),"");
    for(const [i,{run,rows}] of shuffledPair(pairs).entries()) {
      report.push(`**对照 ${i+1}**`,"");
      for(const t of shuffledPair(rows)) {
        const label="澪-"+String(++number).padStart(3,"0");
        const {call,hearing,sent,route}=capture(run,t);
        key[label]={number:scene.number,pair:i+1,arm:t.arm,...run.manifest.preset};
        report.push(`**${label}**`, "",t.reply?.text?quote(t.reply.text):t.silence?"（未回复）":"（未交付对白）","",
          "<details>","<summary>来源：原始模型输出、送达方式和证据</summary>","",
          `送达方式：${route}。`,"");
        if(call?.raw){
          const fence="`".repeat(Math.max(3,1+Math.max(0,...Array.from(call.raw.matchAll(/`+/g),m=>m[0].length))));
          report.push(fence+"text",call.raw,fence,"");
        } else report.push(hearing?.raw?"没有取得表达模型原文。":"没有取得模型原文。","");
        const memory=memoryOutcome(t,sent);
        if(memory) report.push(memory+"。","");
        if(sent?.evidence?.length) report.push(...sent.evidence.map(e=>"- "+e.text),"");
        report.push("</details>","", "口语 __　像澪 __　贴合 __　自主 __","");
      }
      report.push("本对更自然：________　／　标注：________________","");
    }
    report.push("---","");
  }
}
assert.equal(number,96);
assert.ok(!runs.some(r=>report.join("\n").includes(r.manifest.preset.model)),"盲稿泄漏模型名");
await writeFile(join(out,"blind.md"),report.join("\n").trimEnd()+"\n");
await writeFile(join(out,"answer-key.json"),JSON.stringify(key,null,2)+"\n");
await writeFile(join(out,"metrics.json"),JSON.stringify(metrics,null,2)+"\n");
