import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { hash } from "./knowledge.mjs";
import { candidate, prepareAudit } from "./audit.mjs";

const [live,dev,destination]=process.argv.slice(2);
const home=fileURLToPath(new URL(".",import.meta.url));
assert.ok(live&&dev&&destination,"node package.mjs <原稿批次> <开发反例批次> <local 下的新目录>");
assert.ok(resolve(destination).startsWith(resolve(home,"local")+sep));
const json=async(dir,file)=>JSON.parse(await readFile(join(dir,file+".json"),"utf8"));
const jsonl=async(dir,file)=>(await readFile(join(dir,file+".jsonl"),"utf8")).trim().split(/\r?\n/u).filter(Boolean).map(JSON.parse);
const [manifest,fixtures,terminal,calls,requests,dm,cases,dt,dc,dr,db,expect,projection]=await Promise.all([
  json(live,"manifest"),json(live,"frozen"),jsonl(live,"terminal"),jsonl(live,"calls"),jsonl(live,"requests"),
  json(dev,"manifest"),json(dev,"cases"),jsonl(dev,"terminal"),jsonl(dev,"calls"),jsonl(dev,"requests"),jsonl(dev,"bindings"),
  json(dev,"expected-organizer"),json(live,"projection-regression")
]);
assert.deepEqual(terminal.map(o=>o.opportunityId).sort(),manifest.order.map(o=>o.opportunityId).sort());
assert.deepEqual(dt.map(o=>o.id).sort(),cases.map(o=>o.id).sort());
const packets=new Map(fixtures.map(f=>[f.id,f]));
const count=(list,key)=>list.reduce((out,row)=>{const k=key(row);out[k]=(out[k]??0)+1;return out;},{});
function duration(rows,key="ms") {
  const values=rows.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);
  return {n:values.length,p50Ms:values[Math.ceil(values.length*.5)-1]??null,p95Ms:values[Math.ceil(values.length*.95)-1]??null};
}
function service(rows){
  return {requests:rows.length,complete:rows.filter(r=>!r.error&&r.raw&&(r.serviceStatus??r.status)==="completed").length,
    serviceStatus:count(rows,r=>r.error?.code??(r.error?"error":r.serviceStatus??r.status??"unknown")),
    models:count(rows,r=>r.served??"missing"),effort:count(rows,r=>r.reportedEffort??r.reasoning?.effort??"not_echoed"),
    time:duration(rows),tokensIn:rows.reduce((n,r)=>n+(r.usage?.input_tokens??0),0),
    tokensOut:rows.reduce((n,r)=>n+(r.usage?.output_tokens??0),0),
    tokensCached:rows.reduce((n,r)=>n+(r.usage?.input_tokens_details?.cached_tokens??0),0),costUSD:null};
}
const arms=["legacy","new"];
const byArm=Object.fromEntries(arms.map(arm=>{
  const rows=terminal.filter(o=>o.arm===arm), text=rows.filter(o=>o.candidate?.kind==="speech");
  const supported=text.filter(o=>["pass","rejected"].includes(o.legacy?.status));
  return [arm,{opportunities:rows.length,originalStates:count(rows,o=>o.actorStatus),shadowStates:count(rows,o=>o.terminal),
    oldStates:count(rows,o=>o.legacy?.status??"not_run"),
    oldExact:supported.filter(o=>o.legacy.status==="pass"&&o.legacy.result.text===o.candidate.text).length,
    dual:count(text,o=>(o.legacy?.status??"not_run")+" / "+o.terminal),totalRequestTime:duration(rows,"requestMs")}];
}));
const evidence={
  natural:{families:fixtures.length,planned:manifest.order.length,byArm,quality:"未验证：无人类票",
    simultaneousGateTable:count(terminal.filter(o=>o.candidate?.kind==="speech"),o=>(o.legacy?.status??"not_run")+" / "+o.terminal),
    perFamily:Object.fromEntries(fixtures.map(f=>[f.id,terminal.filter(o=>o.family===f.id).map(o=>({
      id:o.opportunityId,arm:o.arm,old:o.legacy?.status??null,shadow:o.terminal}))])),
    conditionalFalseBlock:"未验证：没有独立标注",conditionalFalsePass:"未验证：没有独立标注",
    actualGameDelivery:"N/A",playerFirstVisibleMs:"N/A",repair:"未运行"},
  anchoredDevelopment:{families:new Set(cases.map(c=>c.family)).size,opportunities:cases.length,expected:count(Object.values(expect),x=>x),
    old:count(dt,x=>expect[x.id]+" / "+x.old.status),shadow:count(dt,x=>expect[x.id]+" / "+x.status),
    independentTruth:"未验证：这里是构造预期，不是真人评审或生产误差率"},
  service:{actor:service(calls.filter(x=>x.stage==="actor")),naturalAudit:service(calls.filter(x=>x.stage==="audit")),devAudit:service(dc)},
};

await mkdir(destination);
const write=(path,value)=>writeFile(join(destination,path),typeof value==="string"?value:JSON.stringify(value,null,2)+"\n",{flag:"wx"});
const lines=list=>list.map(x=>JSON.stringify(x)).join("\n")+"\n";
const cleanCalls=list=>list.map(({requestId,responseId,started,output,...rest})=>({...rest,started,
  output:output?.map(({id,...entry})=>entry)}));
await mkdir(join(destination,"organizer"));
await Promise.all([
  write("organizer/summary.json",evidence),
  write("organizer/manifest.json",manifest),write("organizer/frozen.json",fixtures),
  write("organizer/same-draft-gates.jsonl",lines(terminal)),
  write("organizer/visible-calls.jsonl",lines(cleanCalls(calls))),
  write("organizer/requests.jsonl",lines(requests)),
  write("organizer/projection-regression.json",projection),
  write("organizer/dev-manifest.json",dm),write("organizer/dev-cases.json",cases),
  write("organizer/dev-bindings.jsonl",lines(db)),write("organizer/dev-gates.jsonl",lines(dt)),
  write("organizer/dev-expected.json",expect),write("organizer/dev-requests.jsonl",lines(dr)),
  write("organizer/dev-visible-calls.jsonl",lines(cleanCalls(dc))),
]);
const html=await readFile(join(home,"reviewer.html"),"utf8");
const scramble=(rows,salt,key)=>[...rows].sort((a,b)=>hash(salt+key(a)).localeCompare(hash(salt+key(b))));
const display=(f,c,row)=>{
  const h=f.packet.recent.map(t=>[
    t.player?`[${new Date(t.player.heardAt).toISOString()}] 玩家：${t.player.text}`:null,
    t.mio?`[${new Date(t.mio.deliveredAt).toISOString()}] 澪：${t.mio.text}`:null
  ].filter(Boolean).join("\n")).join("\n");
  const ledger=c?.kind==="speech"?prepareAudit(f,c,"preview","local").ledger:[];
  const ctx=[
    ...Object.entries(f.packet.situation).map(([k,v])=>k+"："+v),
    f.packet.disposition?"已处置："+f.packet.disposition:null,
    ...ledger.filter(e=>!["now","player-now"].includes(e.id)).map(e=>`[${e.id} · ${e.use}]${e.at!==null&&e.at!==undefined?" "+new Date(e.at).toISOString():""} ${typeof e.value==="string"?e.value:JSON.stringify(e.value)}`)
  ].filter(Boolean).join("\n");
  return {history:h,context:ctx,draft:c?.text??null,final:null,
    failure:c?.kind==="silence"?"选择了有资格的主动沉默":!c?.text?"没有可读原稿":row?.actorStatus==="format_failure"?"格式不合格":null};
};
const group=new Map();
for(const o of terminal){
  const k=o.family+"."+o.rep, pair=group.get(k)??[];
  pair.push(o);group.set(k,pair);
}
const salt=randomUUID();
const balanced=scramble([...group.entries()],salt,x=>x[0]);
const mainPairs=balanced.map(([key,rows],i)=>{
  const [a,b]=arms.map(arm=>rows.find(o=>o.arm===arm));
  assert.ok(a&&b&&a.packetHash===b.packetHash);
  return {key,rows:i<18?[a,b]:[b,a],control:null};
});
const first=mainPairs.find(p=>p.rows.every(o=>o.candidate?.text));
const same=terminal.filter(o=>o.family===first?.rows[0].family&&o.arm===first?.rows[0].arm&&o.candidate?.text);
const pairs=[...mainPairs,...(first?[{key:"repeat-position",rows:[...first.rows].reverse(),control:"position_swap"},
  {key:"identical",rows:[first.rows[0],first.rows[0]],control:"identical"}]:[]),
  ...(same.length>=2?[{key:"same-request",rows:same.slice(0,2),control:"same_request"}]:[])];
const factItems=[
  ...terminal.filter(o=>o.candidate?.kind==="speech").map(o=>({id:o.opportunityId,f:packets.get(o.family),c:o.candidate})),
  ...cases.map(f=>({id:f.id,f,c:candidate(f.raw,"legacy",f.packet)})),
];
for(let number=1;number<=2;number++){
  const reviewId="r"+number+"-"+randomUUID().slice(0,8);
  const naturalKey={},factKey={};
  const natural=scramble(pairs,reviewId,x=>x.key).map(({key,rows,control})=>{
    if(number===2)rows=[...rows].reverse();
    const id=hash(reviewId+"natural"+key).slice(0,10),f=packets.get(rows[0].family);
    naturalKey[id]={left:rows[0].opportunityId,right:rows[1].opportunityId,qualityControl:control};
    return {id,player:f.packet.originalSpeech,sides:rows.map(o=>display(f,o.candidate,o))};
  });
  const fact=scramble(factItems,reviewId,x=>x.id).map(({id,f,c})=>{
    const alias=hash(reviewId+"fact"+id).slice(0,10);
    factKey[alias]=id;
    return {id:alias,player:f.packet.originalSpeech,sides:[display(f,c)]};
  });
  const directory="reviewer-"+number;
  await mkdir(join(destination,directory));
  for(const [kind,rows] of [["natural",natural],["fact",fact]]){
    const payload=JSON.stringify({reviewId,kind,rows}).replaceAll("<","\\u003c");
    await write(directory+"/"+kind+".html",html.replace("__R25_REVIEW_DATA__",()=>payload));
  }
  await write("organizer/"+directory+"-key.json",{reviewId,natural:naturalKey,fact:factKey});
}
await write("先读我.txt",`R2.5 第一批：同包原稿和同稿双校验，均为隔离影子记录。

分别把 reviewer-1 和 reviewer-2 交给两位独立真人。用浏览器直接打开 natural.html（自然度）或 fact.html（断言和回执核对），最后导出 JSON 交组织者。请不要向评审发 organizer。事实包含全部可用原稿和预先构造的反例，顺序已打散；预设答案和双门结果未发给评审。

organizer 包含原始模型请求、完整可见文本回包、程序记录、冻结前后虚构状态、组别答案、开发预设和汇总。去掉服务商请求/响应标识，不包括凭证或隐藏推理。实际送达和玩家等待为 N/A，本批不修稿。真人目前未评。
`);
console.log(JSON.stringify(evidence,null,2));
