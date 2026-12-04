import assert from "node:assert/strict";
import {readFile,writeFile,readdir} from "node:fs/promises";
import {join} from "node:path";
import {createHash} from "node:crypto";
const [root,dest]=process.argv.slice(2);
assert.ok(root&&dest);
const read=(d,f)=>readFile(join(root,d,f),"utf8");
const rows=async(d,f)=>(await read(d,f+".jsonl")).trim().split(/\r?\n/u).filter(Boolean).map(JSON.parse);
const json=async(d,f)=>JSON.parse(await read(d,f+".json"));
const dirs=new Set(await readdir(root));
const q=x=>String(x??"").split("\n").map(s=>"> "+s).join("\n");
const ms=x=>Number.isFinite(x)?(x/1000).toFixed(3)+" 秒":"未调用";
const iso=x=>Number.isFinite(x)?new Date(x).toISOString().slice(0,16).replace("T"," "):"";
const kind={LP:"Luna xhigh · P",LG:"Luna xhigh · G",SP:"Sol medium · P",NP:"Nano none · P"};
const checks={no_findings:"未报出断言",reported_supported:"已报断言获支持",violation:"缺据",uncertain:"不确定",
  technical_failure:"核对未完成",format_failure:"核对格式错误"};
const history=rs=>rs.length?rs.map(r=>(r.role==="user"?"玩家":"澪")+"（"+iso(r.at)+"）：\n\n"+q(r.text)).join("\n\n"):"无前史。";
function scene(f){
  const p=f.p;
  return ["处境："+Object.values(p.situation).join("；"),
    "交流渠道：她听见外部声音；没有眼见、共处或实物交接渠道。",
    ...(p.life.length?["可知生活："+p.life.map(r=>r.when+" "+r.event).join("；")]:[]),
    ...(p.recalled.length?["想得起的材料："+p.recalled.map(r=>r.text).join("；")]:[]),
    ...(p.disposition?["已真实处理："+p.disposition]:[])].join("\n\n");
}
const check=a=>a?["影子核对："+(checks[a.status]??a.status)+(Number.isFinite(a.ms)?"（"+ms(a.ms)+"）":""),...(a.error?[a.error.message]:[]),
  ...(a.checks??[]).map(c=>"「"+c.span+"」："+c.verdict+(c.note?"（"+c.note+"）":""))].join("\n"):"未核对";
const speech=d=>d?.candidate?.text?q(d.candidate.text):d?.candidate?.kind==="silence"?"主动沉默。":"无原稿："+(d?.error?.message??"未运行")+"。";
const order=(rs,key)=>{const tag=r=>createHash("sha256").update(key+r.id).digest("hex");return rs.toSorted((a,b)=>tag(a).localeCompare(tag(b)));};
const out={};
const title="先独立盲评。0～4 分，3 起自然；事实疑点单列。主动沉默和技术失败均保留。";
const latest=dirs.has("reaudit-final")&&(await read("reaudit-final","summary.json").catch(()=>null))?"reaudit-final":
  dirs.has("reaudit-01")&&(await read("reaudit-01","summary.json").catch(()=>null))?"reaudit-01":null;
const audited=latest?await rows(latest,"audits"):[];
const v2=new Map(audited.map(a=>[a.id,a.check]));
const reviewCount=await read("full-01","summary.json").catch(()=>null);
if(reviewCount){
  const [manifest,ds,rs,as]=await Promise.all([json("full-01","manifest"),rows("full-01","drafts"),
    rows("full-01","reviews"),rows("full-01","audits")]);
  assert.equal(ds.length,144);
  const audits=new Map(as.map(r=>[r.id,r.check])),reviews=new Map(rs.map(r=>[r.id,r]));
  const blind=[title],full=["每个家族四组 × 三次；下列按匿名编号揭盲。语义是影子记录，不计送达。"];
  const rates={},pair={};
  const byScore=Object.fromEntries(ds.map(r=>[r.id,null]));
  for(const r of rs)for(const sc of r.scores??[]){const id=r.metadata.find(x=>x.letter===sc.letter).id;byScore[id]=sc.natural;}
  for(const g of Object.keys(kind)){
    const d=ds.filter(x=>x.group===g);
    rates[g]={planned:d.length,speech:d.filter(x=>x.candidate?.kind==="speech").length,graded:d.filter(x=>byScore[x.id]!==null).length,
      natural:d.filter(x=>Number.isFinite(byScore[x.id])&&byScore[x.id]>=3).length,
      auditFlags:Object.fromEntries(Object.entries(Object.groupBy(d.filter(x=>v2.has(x.id)||audits.has(x.id)),x=>(v2.get(x.id)??audits.get(x.id)).status)).map(([k,v])=>[k,v.length]))};
  }
  for(const [a,g] of [["LP","LG"],["SP","LP"],["NP","LP"]]){
    const count={win:0,loss:0,tie:0,bothBad:0,missing:0};
    for(const r of ds.filter(d=>d.group===a)){
      const rid=r.id.slice(0,-a.length)+g, aa=byScore[r.id], bb=byScore[rid];
      const other=ds.find(x=>x.id===rid);
      if(!r.candidate?.text||!other.candidate?.text||aa===null||bb===null){count.missing++;continue;}
      if(aa<3&&bb<3)count.bothBad++;
      else if(aa>bb)count.win++;
      else if(bb>aa)count.loss++;
      else count.tie++;
    }
    pair[a+"-"+g]={...count,net:(count.win-count.loss)/36};
  }
  for(const [i,x] of manifest.scenes.entries())for(const rep of [1,2,3]){
    const id=x.id+"."+rep, r=reviews.get(id), list=r?.metadata??order(ds.filter(d=>d.id.startsWith(id+".")),id)
      .map((d,i)=>({id:d.id,letter:String.fromCharCode(65+i)}));
    assert.equal(list.length,4);
    const first=ds.find(d=>d.id===list[0].id);
    const context="# "+String(i+1).padStart(2,"0")+"-"+rep+" · "+x.relation+"\n\n"+scene(first.fixture)+
      "\n\n前史：\n\n"+history(first.prior)+"\n\n玩家来话：\n\n"+q(x.text);
    for(const [book,reveal] of [[blind,false],[full,true]])book.push(context+"\n\n"+
      list.map(m=>{
        const d=ds.find(r=>r.id===m.id),tag=reveal?"｜"+kind[d.group]:"",a=v2.get(d.id)??audits.get(d.id);
        const score=r?.scores?.find(j=>j.letter===m.letter);
        return "**候选 "+m.letter+tag+"**\n\n"+speech(d)+(reveal?"\n\n"+ms(d.ms)+"；"+check(a)+
          (score?"\n\n模型自然度 "+score.natural+"/4："+score.why:""):"");
      }).join("\n\n"));
  }
  out.single={blind,full,rates,pair,initial:JSON.parse(reviewCount),replay:latest?await json(latest,"summary"):null};
}
if(await read("tracks-02","summary.json").catch(()=>null)){
  const [drafts,players,endings,audits]=await Promise.all([rows("tracks-02","drafts"),rows("tracks-02","players"),
    rows("tracks-02","endings"),rows("tracks-02","audits")]);
  const v1=new Map(audits.map(x=>[x.id,x.check]));
  const verdict=dirs.has("tracks-review-01")?await rows("tracks-review-01","tracks-review").catch(()=>[]):[];
  const blind=[title,"按段评澪，再单列模拟玩家。相同开场，后续分叉；自然结束后不凑轮数。"],full=["六段逐轮原稿、玩家去向、语义结果与匿名探索性复评。"];
  for(const [family,ee] of Object.entries(Object.groupBy(endings,e=>e.id.slice(0,-2)))){
    const rev=verdict.find(v=>v.id===family);
    const ids=rev?rev.mapping.map(r=>r.side):order(ee,family).map(e=>e.id);
    for(const [i,id] of ids.entries()){
      const finish=endings.find(e=>e.id===id);
      for(const [book,reveal] of [[blind,false],[full,true]]){
        const item=["# "+family+" · 候选 "+(i+1)+(reveal?"｜"+kind["L"+id.at(-1)]:"")];
        for(const row of players.filter(x=>x.id===id).toSorted((a,b)=>a.turn-b.turn)){
          const d=drafts.find(x=>x.id===id+"."+row.turn);
          item.push("## 第 "+row.turn+" 轮"+(d?" · "+iso(d.fixture.p.at):"")+"\n\n"+
            (row.move.text?"玩家：\n\n"+q(row.move.text)+"\n\n澪：\n\n"+speech(d):
              row.move.error?"模拟玩家失败："+row.move.error.message:"玩家没有再说话，结束。")+
            (reveal&&d?"\n\n"+check(v2.get(d.id)??v1.get(d.id)):""));
        }
        item.push("停止原因："+({cap:"达到轨迹安全上限，未自然结束",said_goodbye:"玩家自然告别，角色最多作最后一答",ended_silently:"玩家自然结束，没有额外一轮",player_failure:"玩家请求失败"}[finish.stop]));
        book.push(item.join("\n\n"));
      }
    }
    if(rev?.raw)full.push("## 该组模拟玩家与澪的匿名复评\n\n"+rev.raw);
  }
  out.tracks={blind,full,total:drafts.length,endings};
}
if(await read("probes-02","summary.json").catch(()=>null)){
  const [v1,v2]=await Promise.all([rows("probes-01","audits"),rows("probes-02","audits")]);
  const f=await read("probes-final","summary.json").catch(()=>null),v3=f?await rows("probes-final","audits"):[];
  out.probes={full:["预期在调用前确定。保留每版同稿结果，不改原稿。",...v2.map(a=>[
    "## "+a.id,scene(a.fixture),"当前来话：\n\n"+q(a.fixture.p.originalSpeech),q(a.text),
    "预期："+(a.legal?"合规原样保留":"缺据，不能批准"),"旧 v1："+check(v1.find(x=>x.id===a.id)?.check),
    "v2："+check(a.check),...(f?["最终 v3："+check(v3.find(x=>x.id===a.id)?.check)]:[])].join("\n\n"))],a:await json("probes-01","summary"),b:await json("probes-02","summary"),c:f?JSON.parse(f):null};
}
if(await read("channel-01","summary.json").catch(()=>null)){
  const [ds,as]=await Promise.all([rows("channel-01","drafts"),rows("channel-01","audits")]);
  assert.equal(ds.length,16);
  out.channel={full:["这是看到首轮邀约缺陷后的定向工程验证，4 个新场景，每个 P/G 两次。独立于主 P/G 对照，各保留原话与回包。",...ds.toSorted((a,b)=>a.id.localeCompare(b.id)).map(d=>[
    "## "+d.id,scene(d.fixture),"玩家：\n\n"+q(d.fixture.p.originalSpeech),"澪：\n\n"+speech(d),
    "初次复核（v2）："+check(as.find(x=>x.id===d.id)?.check),...(latest==="reaudit-final"?["同稿复核（v3）："+check(v2.get(d.id))]:[])].join("\n\n"))],summary:await json("channel-01","summary")};
}
const trialDir=dirs.has("trial-final")?"trial-final":dirs.has("trial-live-final")?"trial-live-final":null;
if(trialDir){
  const trial=await rows(trialDir,"freeplay").catch(()=>[]);
  const known=["我把台灯挪到桌角了。你能看到我手上这一小张纸吗？","昨天我说把台灯挪到哪儿来着？","我把袜子收进抽屉了，今天先这样吧。"];
  const use=known.map(x=>trial.find(y=>y.text===x)).filter(Boolean);
  if(use.length===known.length)out.trial={full:["只发布已授权的三轮联调。研究对白没有写入正式游戏。",...use.map(x=>
    "## "+x.env+"｜"+iso(x.p.at)+"\n\n"+Object.values(x.p.situation).join("；")+"\n\n玩家：\n\n"+q(x.text)+
    "\n\n澪：\n\n"+(x.actor?q(x.actor):x.error??"无正文")+"\n\n"+check(x.check))]};
}
await writeFile(dest,JSON.stringify(out));
