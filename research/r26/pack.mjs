import assert from "node:assert/strict";
import {readdir,readFile,writeFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
const [local,auditDir,dest]=process.argv.slice(2);
assert.ok(local&&auditDir&&dest);
const read=(path,f)=>readFile(join(path,f),"utf8");
const rows=async(p,f)=>(await read(p,f+".jsonl")).trim().split(/\r?\n/u).filter(Boolean).map(JSON.parse);
const json=async(p,f)=>JSON.parse(await read(p,f+".json"));
const dirs=new Set(await readdir(local));
const q=x=>String(x??"").split("\n").map(s=>"> "+s).join("\n");
const iso=x=>Number.isFinite(x)?new Date(x).toISOString().slice(0,16).replace("T"," "):"未标记";
const describe=p=>[
 "处境："+Object.values(p.situation??{}).join("；")+"。",
 ...(p.disposition?["引擎已处理："+p.disposition]:[]),
 ...(p.recalled?.length?["想得起的材料："+p.recalled.map(x=>[x.displayAt,x.text].filter(Boolean).join(" ")).join("；")]:[]),
 ...(p.life?.length?["可知生活："+p.life.map(x=>[x.when,x.event].filter(Boolean).join(" ")).join("；")]:[]),
 ...(p.details?.length?["额外生活记录："+p.details.map(x=>x.text).join("；")]:[]),
 ...(p.recent?.length?["前史：\n\n"+p.recent.map(x=>[
   x.player?"玩家（"+iso(x.player.heardAt)+(x.studyOnly?"，研究来话":"")+"）：\n\n"+q(x.player.text):null,
   x.mio&&!x.studyOnly&&!x.mio.studyOnly?"已送达澪原话（"+iso(x.mio.deliveredAt)+"）：\n\n"+q(x.mio.text):null,
   x.draft?"未送达的研究草稿（"+iso(x.draft.generatedAt)+"）：\n\n"+q(x.draft.text):null,
 ].filter(Boolean).join("\n\n")).join("\n\n")]:[]),
].join("\n\n");
const names={no_findings:"未报断言",reported_supported:"已报断言获支持",violation:"有缺据断言",uncertain:"不确定",
  technical_failure:"技术失败",format_failure:"格式无效",speech:"有原稿",silence:"主动沉默"};
const ver=c=>c?["影子核对："+(names[c.status]??c.status),
  ...(c.error?[c.error.message??c.error]:[]),...(c.checks??[]).map(x=>"「"+x.span+"」："+x.result+"；"+x.reason)].join("\n"):null;
const text=r=>r?.candidate?.text?q(r.candidate.text):"原稿："+(names[r?.status]??"计划机会未运行")+"。";
function ordered(list,seed){
  const bucket=x=>createHash("sha256").update(seed+x.arm).digest("hex");
  return list.toSorted((a,b)=>bucket(a).localeCompare(bucket(b)));
}
const result={};
for(const name of ["screen-01","validation-01","tracks-01"]){
  if(!dirs.has(name))continue;
  const p=join(local,name);
  const sum=await json(p,"summary").catch(e=>{if(e.code==="ENOENT")return null;throw e;});
  if(!sum)continue; // Never publish a live, still-changing run as a completed packet.
  const m=await json(p,"manifest"),drafts=await rows(p,"drafts");
  const audits=name==="screen-01"||!sum.audits||!Object.keys(sum.audits).length?[]:await rows(p,"audits");
  const audit=new Map(audits.map(x=>[x.id,x.check]));
  const blind=["先独立评读所有候选，0～4（3 起自然）。注明依据和胜、负、相当或都不好；事实和隐私疑点另列。没有原稿的机会也保留。"],
    full=["所有标为澪原稿的模型文本来自 Luna xhigh。注明试验分组与影子结果。未送达的草稿不是游戏原话。"];
  if(name==="tracks-01"){
    const group=Object.groupBy(m.work,x=>x.x.id);
    for(const [family,ss] of Object.entries(group)){
      const list=ordered(ss,m.run+family);
      for(const [book,reveal] of [[blind,false],[full,true]])for(const [i,x] of list.entries()){
        const blocks=["# "+family+" · "+(reveal?x.arm:"候选 "+(i+1))];
        for(let n=1;n<=10;n++){
          const row=drafts.find(r=>r.id===x.id+"."+n);
          blocks.push("## 第 "+n+" 轮\n\n"+(row?"虚拟 "+iso(row.packet.at)+"，"+Object.values(row.packet.situation??{}).join("；")+
            "\n\n玩家：\n\n"+q(row.packet.originalSpeech)+"\n\n澪：\n\n"+text(row)+(reveal&&audit.has(row.id)?"\n\n"+ver(audit.get(row.id)):""):"计划机会未运行。"));
        }
        book.push(blocks.join("\n\n"));
      }
    }
  }else for(const [i,w] of m.work.entries()){
    const rr=ordered(w.side.map(arm=>drafts.find(r=>r.family===w.scene.id&&r.rep===w.rep&&r.arm===arm)??{arm}),m.run+w.id);
    const packet=rr.find(r=>r.packet)?.packet;
    const block="# "+String(i+1).padStart(2,"0")+" · "+w.scene.relation+"\n\n"+
      (packet?describe(packet)+"\n\n":"")+"玩家原话：\n\n"+q(w.scene.text);
    for(const [book,reveal] of [[blind,false],[full,true]])book.push(block+(reveal?"\n\n场景："+w.id:"")+
      "\n\n"+rr.map((r,j)=>"**候选 "+(j+1)+(reveal?" · "+r.arm:"")+"**\n\n"+text(r)+
        (reveal&&r.error?"\n\n失败："+(r.error.message??r.error):"")+
        (reveal&&audit.has(r.id)?"\n\n"+ver(audit.get(r.id)):"")).join("\n\n"));
  }
  result[name]={blind,full,deliveredDrafts:drafts.length,summary:sum};
}
const retrieved=await rows(auditDir,"results");
const controls=["同一原稿只跑核对，不让澪重写。先列原 72 条，后列 30 条构造开发反例；核对为空不是认定所有事实正确。"];
const all=await rows(join(local,"truth-01"),"probes").catch(e=>{if(e.code==="ENOENT")return [];throw e;});
for(const set of [retrieved,all]){
  for(let i=0;i<set.length;i+=2)controls.push(set.slice(i,i+2).map(x=>
    "## "+x.id+"\n\n"+q(x.text)+"\n\n"+
    (x.packet?describe(x.packet)+"\n\n"+"玩家原话：\n\n"+q(x.packet.originalSpeech)+"\n\n":"")+
    (x.expected||Object.hasOwn(x,"mustFlag")?"构造预期："+(x.expected==="pass"||x.mustFlag===false?"合规原样保留":"报出缺据")+"\n\n":"")+
    ver(x.check)).join("\n\n"));
}
result.audit={full:controls,replayed:retrieved.length,probes:all.length};
if(dirs.has("trial-live-01")){
  const trial=await rows(join(local,"trial-live-01"),"turns");
  const smokeLines=["我把水杯搁到另一边了。你那边还在忙吗？","回来啦。昨天我说把水杯搁到哪儿了？","不说那个了。你现在在忙吗？"];
  const smoke=smokeLines.map(text=>trial.find(r=>r.input===text));
  assert.ok(smoke.every(Boolean));
  result.trial={full:["三轮浏览器联调。A 实际送达；T1 研究预览不进入往来。仅归档这三个已授权的测试输入，不接入用户后续的自由试玩。",...smoke.map((r,i)=>
    "## "+(i+1)+" · "+r.trialArm+"\n\n"+describe(r.p??{})+"\n\n玩家：\n\n"+q(r.input)+"\n\n原稿：\n\n"+
    (r.candidate?q(r.candidate):"无原稿。")+"\n\n实际送达："+(r.actualText??"未送达")+"\n\n"+(ver(r.shadow)??"沿用旧校验。"))]};
}
await writeFile(resolve(dest),JSON.stringify(result));
