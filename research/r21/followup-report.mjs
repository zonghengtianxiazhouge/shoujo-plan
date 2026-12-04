import assert from "node:assert/strict";
import { readFile,writeFile } from "node:fs/promises";
import { join } from "node:path";

const dir=process.argv[2]??"research/r21/evidence/sol-continuation";
const read=async name=>await readFile(join(dir,name),"utf8");
const rows=async name=>(await read(name)).trim().split("\n").map(line=>JSON.parse(line));
const {arms,preset,trajectory,prehistory}=JSON.parse(await read("manifest.json"));
const trials=await rows("trials.jsonl");
const calls=new Map((await rows("calls.jsonl")).map(c=>[c.id,c]));
const key={};
const date=at=>new Date(at).toISOString().slice(0,16).replace("T"," ");
const quote=text=>text.split("\n").map(s=>"> "+s).join("\n");
const lines=["# 朝仓澪｜共同前史后的连续交流（匿名）", "",
  "先读共同前史，再顺序读每条匿名轨迹。只评实际收到的对白；需要定位时可展开未经润色的模型原文。评分用 1–5：口语自然、人物辨识、情境贴合、长期一致、自主性、认知正确。标记一句最有影响的原文，再开独立答案。", "", "## 共同前史", ""];

function entry(t,heading){
  const model=t.calls.map(id=>calls.get(id)).find(c=>c?.task==="express");
  let output;
  try{output=JSON.parse(model?.raw??"");}catch{}
  lines.push(heading+" · "+date(t.before.at),"",t.profile?[t.profile[9],t.profile[10],t.profile[7],t.profile[8]].join("｜"):
    t.before.place+"｜"+t.before.activity.join("、"),"","来话：",quote(t.input),"","实际送达：");
  if(t.reply?.text){
    if(output?.unknown)lines.push("（模型选择不确定，由程序送达短答。）");
    else if(output?.decline||t.packet?.outside===true)lines.push("（程序按请求边界或模型拒答意愿送达短答。）");
    lines.push(quote(t.reply.text));
  }
  else lines.push(t.silence?"（角色选择沉默。）":t.hearing?.status==="expired"?"（理解前已等候过期。）":"（未送达。）");
  if(model){
    const fence="`".repeat(Math.max(3,1+Math.max(0,...Array.from((model.raw??"").matchAll(/`+/g),m=>m[0].length))));
    lines.push("","<details><summary>模型原文</summary>","",fence+"text",model.raw??"",fence,"","</details>");
  }
  lines.push("");
}
const prior=trials.filter(t=>t.scene.phase==="prehistory").sort((a,b)=>a.number-b.number);
assert.deepEqual(prior.map(t=>t.input),prehistory.map(t=>t.text));
prior.forEach((p,i)=>entry(p,"### 前史第 "+(i+1)+" 轮"));

// Stable private permutation; the key is a separate file, not in headings.
const order=[2,0,3,1];
assert.equal(arms.length,order.length);
for(const [i,arm] of order.map(j=>arms[j]).entries()){
  const id="续-"+(381+i*67), track=trials.filter(t=>t.scene.phase==="continuation"&&t.arm===arm).sort((a,b)=>a.number-b.number);
  assert.deepEqual(track.map(t=>t.input),trajectory.map(t=>t.text));
  key[id]={arm,model:preset.model,effort:preset.effort};
  lines.push("## "+id,"");
  track.forEach(t=>entry(t,"### 第 "+t.number+" 轮"));
}
await writeFile(join(dir,"blind.md"),lines.join("\n").trimEnd()+"\n");
await writeFile(join(dir,"answer-key.json"),JSON.stringify(key,null,2)+"\n");
