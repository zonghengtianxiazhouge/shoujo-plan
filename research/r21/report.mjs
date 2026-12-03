import { readFile,writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import assert from "node:assert/strict";

const [root="research/r21/evidence"]=process.argv.slice(2);
const archive="9d3f335f2d1cf739180f85a9f58d51cd8effdca5";
const parse=s=>s.trim().split("\n").filter(Boolean).map(x=>JSON.parse(x));
async function run(dir){
  const read=name=>readFile(join(root,dir,name),"utf8");
  return {dir,meta:JSON.parse(await read("manifest.json")),calls:parse(await read("calls.jsonl")),trials:parse(await read("trials.jsonl"))};
}
const short=[];
for(const model of ["luna","sol"]){
  const dev=await run(model+"-development-final");
  if(model==="luna"){
    const fix=await run("luna-books-final");
    dev.calls=[...dev.calls.filter(x=>!x.id.startsWith("dev-books.")),...fix.calls];
    dev.trials=[...dev.trials.filter(x=>x.id!=="dev-books"),...fix.trials];
  }
  const ablation=await optional(model+"-compliment");
  if(ablation?.trials.length===dev.meta.arms.length){
    dev.meta.cases.push(...ablation.meta.cases);
    dev.calls.push(...ablation.calls);
    dev.trials.push(...ablation.trials);
  }
  const held=await run(model+"-holdout-final");
  const opening=await optional(model+"-opening-final");
  if(opening?.trials.length===held.meta.arms.length){
    const replaced=held.calls.filter(x=>x.id.startsWith("h-init."));
    const originallyNew=new Map(replaced.map(c=>[c.id,c]));
    const requests=opening.calls.map(c=>c.reused?originallyNew.get(c.id):c);
    held.calls=[...held.calls.filter(x=>!x.id.startsWith("h-init.")),...requests];
    held.trials=[...held.trials.filter(x=>x.id!=="h-init"),...opening.trials];
  }
  short.push(dev,held);
  const added=await run(model+"-c2");
  const cached=name=>parse(execFileSync("git",["show",archive+":research/r2/evidence/spoken-v01/"+model+"/"+name+".jsonl"],{encoding:"utf8"}));
  const previous=cached("trials").map(t=>({
    ...t,id:t.scene,scene:added.meta.cases.find(c=>c.id===t.scene),
    calls:t.callIds,expression:t.express,hearing:t.understand,
    before:{...t.before,earlierMood:t.before.mood.ease},archived:true
  }));
  short.push({...added,meta:{...added.meta,arms:["A","C2","D"]},calls:[...cached("calls").map(c=>({...c,reused:true})),
    ...added.calls.filter(c=>c.task==="express")],trials:[...previous,...added.trials]});
}
const long=[await run("sol-long")];
async function optional(dir){
  try{return await run(dir);}catch(e){if(e.code!=="ENOENT")throw e;}
}
const nano=await optional("nano-long-final");
if (nano && nano.trials.length===51*nano.meta.arms.length)long.push(nano);
const selected=[...short,...long];

function route(t,call){
  if(t.silence)return "角色选择沉默";
  if(!t.reply)return t.expression?.status==="expired"?"过期未送达":t.expression?.error==="timeout"||t.hearing?.error==="timeout"?"超时未送达":
    t.hearing?.status==="expired"?"等待后过期":"未送达";
  if(t.reply.mode==="mock")return "程序短答";
  const r=rawJson(call);
  if(t.packet?.outside===true)return "程序拒答";
  if(t.reply.perspective==="self-impression")return t.reply.text===(r?.impression??r?.say)?"模型主观短答":"程序裁切主观短答";
  if(r?.decline)return "模型选拒答，程序定句";
  if(r?.unknown)return "模型选不确定，程序定句";
  return "模型对白";
}
function rawJson(call){try{return JSON.parse(call?.raw??"");}catch{return null;}}
function voice(run,t){return run.calls.find(c=>c.task==="express"&&(t.calls??[]).includes(c.id));}
const cnt=xs=>xs.reduce((a,x)=>(a[x]=(a[x]??0)+1,a),Object.create(null));
const q=(values,p)=>values.length?[...values].sort((a,b)=>a-b)[Math.ceil(p*values.length)-1]:null;
const compact=s=>s.replace(/[\p{P}\s]/gu,"").toLowerCase();
function callStats(calls){
  const done=calls.filter(c=>c.usage);
  return {requests:calls.length,newRequests:calls.filter(c=>!c.reused).length,
    complete:calls.filter(c=>c.status==="completed"&&c.served===c.request.model).length,
    invalid:calls.filter(c=>c.structure==="invalid").length,
    errors:calls.filter(c=>c.status!=="completed").map(c=>({id:c.id,http:c.http,reason:c.error?.message??c.incomplete??c.status})),
    inputTokens:done.reduce((n,r)=>n+(r.usage?.input_tokens??0),0),
    outputTokens:done.reduce((n,r)=>n+(r.usage?.output_tokens??0),0),
    reasoningTokens:done.reduce((n,r)=>n+(r.usage?.output_tokens_details?.reasoning_tokens??0),0),
    medianMs:q(done.map(c=>c.ms),.5),p95Ms:q(done.map(c=>c.ms),.95)};
}
const metrics=selected.map(r=>{
  const key=Object.fromEntries(r.meta.arms.map(arm=>{
    const ts=r.trials.filter(t=>t.arm===arm).sort((a,b)=>(a.number??0)-(b.number??0));
    const free=ts.filter(t=>route(t,voice(r,t))==="模型对白").map(t=>compact(t.reply.text));
    const prefixes=cnt(free.filter(s=>s.length>=4).map(s=>s.slice(0,4)));
    const refs=cnt(ts.flatMap(t=>t.reply?.refs??[]));
    return [arm,{...callStats(ts.flatMap(t=>voice(r,t)??[])),turns:ts.length,
      routes:cnt(ts.map(t=>route(t,voice(r,t)))),examples:ts.filter(t=>t.packet?.fictionalExamples?.length).length,
      forbiddenRefs:ts.flatMap(t=>(t.reply?.refs??[]).filter(ref=>!t.packet?.evidence?.some(e=>e.ref===ref))).length,
      repeatedFree:free.length-new Set(free).size,topOpeningPatterns:Object.entries(prefixes).sort((a,b)=>b[1]-a[1]).slice(0,4),
      topReusedRefs:Object.entries(refs).sort((a,b)=>b[1]-a[1]).slice(0,4),
      trustStart:ts[0]?.before.trust,trustEnd:ts.at(-1)?.after?.trust,virtualDays:new Set(ts.map(t=>Math.floor(t.before.at/86400000))).size,
      verifiedRestore:ts.filter(t=>t.restore||t.restoreEqualsReplay).length,
      verifiedReplay:ts.filter(t=>t.replay||t.restoreEqualsReplay).length}];
  }));
  return {id:r.dir,suite:r.meta.suite,mode:r.meta.mode,...r.meta.preset,total:callStats(r.calls),
    hearing:callStats(r.calls.filter(c=>c.task==="understand")),arms:key};
});
await writeFile(join(root,"metrics.json"),JSON.stringify(metrics,null,2)+"\n");

const indexes={};
let s=0x51f64a,index=0;
function shuffle(xs){
  const copy=[...xs];
  for(let i=copy.length-1;i>0;i--){
    s^=s<<13;s^=s>>>17;s^=s<<5;
    const j=Math.floor((s>>>0)/2**32*(i+1));
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
}
const ts=t=>new Date(t).toISOString().slice(0,16).replace("T"," ");
const quote=x=>x.split("\n").map(s=>"> "+s).join("\n");
function add(lines,r,t,id){
  const c=voice(r,t);
  lines.push(t.reply?.text?quote(t.reply.text):"（"+route(t,c)+"）","");
  lines.push("<details><summary>模型原文、送达与来源</summary>","",route(t,c)+"。","");
  if(c?.raw){
    const ticks="`".repeat(Math.max(3,1+Math.max(0,...Array.from(c.raw.matchAll(/`+/g),x=>x[0].length))));
    lines.push(ticks+"text",c.raw,ticks,"");
  }
  if(t.packet?.recentLife?.length)for(const f of t.packet.recentLife)lines.push("- "+f.when+"："+f.event);
  if(t.packet?.evidence?.length)for(const e of t.packet.evidence)lines.push("- "+e.text);
  if(t.packet?.recent?.some(e=>e.when))for(const e of t.packet.recent.filter(e=>e.when))lines.push("- "+e.when+"来话："+e.player);
  lines.push("","</details>","");
  if(!indexes[id])indexes[id]={suite:r.meta.suite,model:r.meta.preset.model,effort:r.meta.preset.effort,arm:t.arm,id:t.id};
}
const header=["以实际送达为准。先别看索引，也先别展开原文。请评口语自然度、人物辨识度、情境贴合度、长期一致性、表达自主和认知正确性。分别标明事实错误、答非所问、助手服务腔、刻意人设、过度追问或重复句式；失效不是角色沉默。","","同一场景比较匿名路线，低谷不等于没人格，拒绝或简短本身不扣分。评分可用 1–5（1 明显不贴合，3 能用有瑕疵，5 自然且贴合）；单轮的长期一致性填「不可判」。记录匿名编号、各项分值和一句可定位的例证。"];
for(const [kind,stages] of [["development",short.filter(r=>r.meta.suite==="development")],
  ["holdout",short.filter(r=>r.meta.suite==="holdout")],["archived-c",short.filter(r=>r.meta.suite==="archived-c")]]){
  const lines=["# 澪｜"+({development:"缺陷回归",holdout:"独立留出", "archived-c":"真实口语补齐"}[kind])+"匿名评审","",...header,""];
  for(const scene of stages[0].meta.cases){
    const track=stages.map(r=>({r,rows:r.trials.filter(t=>t.id===scene.id)}));
    const first=track[0].rows[0];
    assert.ok(first,"缺少场景 "+scene.id);
    assert.ok(track.every(e=>e.rows.length===e.r.meta.arms.length&&e.rows.every(r=>r.input===first.input)),"分组输入不同");
    lines.push("## "+scene.id,"", "虚拟时间："+ts(first.before.at)+"；"+(first.profile?.slice(5,11).join("｜")??first.before.place),"");
    lines.push(first.input===null?"（澪有机会主动开口。）":quote(first.input),"");
    for(const [j,{r,rows}] of shuffle(track).entries()){
      lines.push("### 对照 "+(j+1),"");
      for(const t of shuffle(rows)){
        const key="短-"+String(++index).padStart(3,"0");
        lines.push("**"+key+"**","");
        add(lines,r,t,key);
      }
    }
  }
  await writeFile(join(root,"blind-"+kind+".md"),lines.join("\n").trimEnd()+"\n");
}
for(const [j,r] of shuffle(long).entries()){
  const lines=["# 澪｜51 轮跨日匿名轨迹","",...header,"","从头读同一路线。每条路线各自保存历史，不是把单轮题拼接。"];
  for(const arm of shuffle(r.meta.arms)){
    const id="长-"+String(++index).padStart(3,"0");
    lines.push("","## "+id,"");
    const track=r.trials.filter(t=>t.arm===arm).sort((a,b)=>a.number-b.number);
    assert.equal(track.length,51);
    for(const t of track){
      lines.push("### 第 "+t.number+" 轮 · "+ts(t.before.at),"",
        t.profile ? [t.profile[9],t.profile[10],t.profile[7],t.profile[8]].join("｜") :
          [t.before.place,t.before.activity.join("、"),"交流未形成有效理解或表达帧"].join("｜"),"",quote(t.input),"");
      add(lines,r,t,id);
    }
  }
  await writeFile(join(root,"blind-long-"+(j+1)+".md"),lines.join("\n").trimEnd()+"\n");
}
await writeFile(join(root,"answer-key.json"),JSON.stringify(indexes,null,2)+"\n");
