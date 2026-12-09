import assert from "node:assert/strict";
import {readdir,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {classify} from "./quality.mjs";
import {confusion,order} from "./measurement.mjs";
const [root,output]=process.argv.slice(2);
const has=new Set(await readdir(root));
const rf=(dir,f)=>readFile(join(root,dir,f),"utf8"),j=async(d,f)=>JSON.parse(await rf(d,f+".json"));
const rr=async(d,f)=>(await rf(d,f+".jsonl")).trim().split(/\r?\n/u).filter(Boolean).map(JSON.parse);
const q=x=>String(x??"").split("\n").map(s=>"> "+s).join("\n");
const date=x=>Number.isFinite(x)?new Date(x).toISOString().slice(0,16).replace("T"," "):"未标";
const labels={PASS:"未触发",POLISH:"只做语言编辑",REVIEW:"复核具体风险",INVALID:"无效"};
function describe(r){
  const p=r.p;
  return ["处境："+Object.values(p.situation).join("；"),
    "渠道："+(r.access?.canSharePlace?"有确认的实体共处":"外部声音，无实体共处、目击和交接能力"),
    ...(p.life?.length?["可知生活："+p.life.map(x=>[x.when,x.event].filter(Boolean).join(" ")).join("；")]:[]),
    ...(p.recalled?.length?["想得起的材料："+p.recalled.map(x=>[x.displayAt,x.text].filter(Boolean).join(" ")).join("；")]:[]),
    ...(p.disposition?["引擎处置："+p.disposition]:[]),
    ...(r.prior?.length?["前史：\n\n"+r.prior.slice(-6).map(x=>(x.role==="user"?"玩家":"澪")+
      "（"+date(x.at)+(x.studyOnly?"，旧研究前史":"")+"）：\n\n"+q(x.text)).join("\n\n")]:[])].join("\n\n");
}
const recovered=has.has("review-recovered")?await rr("review-recovered","ratings").catch(()=>[]):[];
async function rating(dir){
  const [mapping,grades]=await Promise.all([j(dir,"blind-lookup"),rr(dir,"ratings")]);
  return new Map([...grades,...recovered.filter(x=>x.source===dir&&x.scores)].flatMap(x=>(x.scores??[]).map(y=>{
    const k=mapping[y.key];return [k.id+":"+k.version,y];
  })));
}
const verdict=(raw,score)=>raw?q(raw):score==="silence"?"主动沉默。":"没有可用对白。";
function visible(r,full,grades){
  const candidates=[{id:"raw",text:r.raw?.text,kind:r.raw?.kind}];
  if(r.polished&&r.polished!==r.raw?.text)candidates.push({id:"edit",text:r.polished});
  for(const [i,x] of order(candidates,r.id).entries())x.blind="候选 "+(i+1);
  if(!full)return order(candidates,r.id).map(x=>"**"+x.blind+"**\n\n"+verdict(x.text,x.kind)).join("\n\n");
  const bits=[...order(candidates,r.id).map(x=>"**"+x.blind+" · "+(x.id==="raw"?"原稿":"编辑候选")+"**\n\n"+verdict(x.text,x.kind))];
  bits.push("**最终选用：**\n\n"+verdict(r.selected?.text,r.selected?.kind));
  bits.push("处理："+(labels[r.detected?.route]??"未完成")+"；"+(r.reason??r.error?.message??r.error??"")+"；实际实验送达："+(r.actualDelivery?.status==="delivered"?"已送达":r.actualDelivery?.status==="archive"?"同稿归档，不送达":r.actualDelivery?.status??"无"));
  if(r.actualDelivery?.text&&r.actualDelivery.text!==r.selected?.text)bits.push("实际送达原文：\n\n"+q(r.actualDelivery.text));
  if(r.detected?.findings?.length)bits.push(r.detected.findings.map(f=>"- "+f.rule+" · 「"+f.span+"」："+f.evidence).join("\n"));
  if(r.reviewed)bits.push("事实复核："+r.reviewed.status+(r.reviewed.error?"｜"+r.reviewed.error.message:""));
  if(r.error&&r.error.message)bits.push("失败原文："+r.error.message);
  for(const [key,name] of [["raw","原稿"],["selected","选用"],["edit","编辑候选"]]){
    const g=grades.get(r.id+":"+key);if(g)bits.push("匿名模型复评 · "+name+" "+g.natural+"/4："+g.why+(g.labels.length?"（"+g.labels.join("、")+"）":""));
  }
  return bits.join("\n\n");
}
const newFacts=has.has("facts-01")?await rr("facts-01","facts").catch(()=>[]):[];
const dates=has.has("dated-review")?(await rr("dated-review","dated").catch(()=>[])).flatMap(x=>x.grades):[];
const result={};
const title="先独立评读，再揭盲。0～4 分，3 起自然；单独记录事实和自主性。没有编辑或失败也保留，不把离线选用当成真实送达。";
for(const [dir,name] of [["history-01","history"],["single-01","single"],["tracks-01","tracks"],
  ["everyday-single-01","everydaySingle"],["everyday-tracks-01","everydayTracks"]]){
  if(!has.has(dir)||!await rf(dir,"summary.json").catch(()=>null))continue;
  const [rows,summary,grades]=await Promise.all([rr(dir,"results"),j(dir,"summary"),rating(dir)]);
  const blind=[title],full=["完整原稿、候选、程序取舍、实际送达及匿名模型的独立诊断。"];
  if(dir.endsWith("single-01"))assert.equal(rows.length,72);
  let withheld=0,newlyWithheld=0,rawNatural=0,rawGraded=0,deliveredNatural=0,deliveredGraded=0,change=0,aliases=0,changeGood=0,
    styles=0,stylesUp=0,enforced=0,styleWorse=0;
  const fs=[];
  for(const r of rows){
    const old=grades.get(r.id+":raw");
    const newFact=newFacts.find(x=>x.turn.id===r.id&&!x.probe);
    const sel=r.selected?.text===r.raw?.text?old:grades.get(r.id+":selected");
    const edit=r.polished===r.raw?.text?old:grades.get(r.id+":edit")??(r.polished===r.selected?.text?sel:null);
    if(old){rawGraded++;if(old.natural>=3)rawNatural++;if(old.labels.some(x=>/^F/u.test(x)))fs.push(r.id);}
    if(!r.selected)withheld++;
    if(r.selected?.text&&r.selected.text!==r.raw?.text){change++;if(old&&sel&&sel.natural>old.natural)changeGood++;}
    if(newFact&&!newFact.selected)newlyWithheld++;
    if(old?.labels.some(x=>/^L/u.test(x))&&old.natural<3&&edit){
      styles++;if(edit.natural>old.natural)stylesUp++;if(edit.natural<old.natural)styleWorse++;
      if(sel?.natural>old.natural)enforced++;
    }
    if(r.actualDelivery?.status==="delivered"&&sel&&(!newFact?.standaloneReplay||newFact.standaloneReplay.status==="delivered")){
      deliveredGraded++;if(sel.natural>=3&&!sel.labels.some(x=>/^F/u.test(x)))deliveredNatural++;
    }
    if(old&&sel&&old.natural>=3&&r.selected?.text!==r.raw?.text)aliases++;
  }
  if(dir.endsWith("tracks-01")){
    const [players,endings]=await Promise.all([rr(dir,"players"),rr(dir,"endings")]);
    const ids=order(endings,"tracks-publish-20261204");
    for(const [i,x] of ids.entries()){
      for(const [dest,reveal] of [[blind,false],[full,true]]){
        const content=["# 交流 "+(i+1)+(reveal?" · "+x.id:"")];
        for(const row of players.filter(y=>y.track===x.id)){
          const r=rows.find(y=>y.id===row.id);
          const at=row.id.split(".").at(-1);
          content.push("## 第 "+at+" 轮\n\n"+
            (r?.turn?describe(r.turn)+"\n\n":"")+(row.move.text?"玩家：\n\n"+q(row.move.text):"玩家没再说话。")+
            (r?"\n\n"+visible(r,reveal,grades):""));
        }
        content.push("结束："+({said_goodbye:"玩家主动告别；角色最多作最后一答",ended_silently:"玩家没有继续说话",cap:"触及上限",understanding_failure:"理解失败",player_failure:"玩家调用失败"}[x.stop]??x.stop));
        dest.push(content.join("\n\n"));
      }
    }
  }else{
    const grouped=rows.toSorted((a,b)=>a.id.localeCompare(b.id));
    for(const [i,row] of grouped.entries()){
      assert.ok(row.turn?.p.originalSpeech);
      const context="# "+String(i+1).padStart(2,"0")+"\n\n"+describe(row.turn)+"\n\n玩家原话：\n\n"+q(row.turn.p.originalSpeech);
      blind.push(context+"\n\n"+visible(row,false,grades));
      const d=dates.find(x=>x.id===row.id);
      full.push(context+"\n\n资料编号："+row.id+"\n\n"+visible(row,true,grades)+(d?"\n\n带日期补评（原稿未动）："+d.natural+"/4 · "+d.why:""));
    }
  }
  const tt=rows.filter(r=>r.turn).map(r=>({...r.turn,id:r.id}));
  const scoreRaw=new Map(tt.map(r=>[r.id,grades.get(r.id+":raw")]).filter(x=>x[1]));
  const diagnostic=Object.fromEntries(["light","combo"].map(m=>[m,confusion(tt,scoreRaw,r=>classify(r,{mode:m}).route)]));
  result[name]={blind,full,summary,rep:{withheld,newlyWithheld,rawNatural,rawGraded,deliveredNatural,deliveredGraded,
    change,changeGood,goodChanged:aliases,problemEdited:styles,problemImproved:stylesUp,problemWorse:styleWorse,
    finalImproved:enforced,factFlagIds:fs,diagnostic}};
  if(dir==="single-01"&&dates.length){
    const alt=rows.map(r=>dates.find(x=>x.id===r.id)??grades.get(r.id+":raw"));
    result[name].dated={changedInputs:dates.length,natural:alt.filter(g=>g?.natural>=3).length,
      safeNatural:alt.filter(g=>g?.natural>=3&&!g.labels.some(x=>/^F/u.test(x))).length};
  }
}
if(has.has("calibrate-01")){
  const [stats,corpus,grades]=await Promise.all([j("calibrate-01","summary"),rr("calibrate-01","corpus"),rating("calibrate-01")]);
  const n=new Map(corpus.map(r=>[r.id,grades.get(r.id+":raw")]).filter(x=>x[1]));
  const after=has.has("inventory-final")?await rr("inventory-final","corpus").catch(()=>[]):[];
  result.calibrate={stats,rated:n.size,styleLight:confusion(corpus,n,r=>r.outcomes.light.route),
    initialStyle:confusion(corpus,n,r=>r.outcomes.combo.route),
    finalStyle:after.length?confusion(after,n,r=>r.outcomes.combo.route):null,
    ratedExamples:corpus.filter(r=>n.has(r.id)).map(x=>({id:x.id,text:x.text,grade:n.get(x.id)}))};
}
if(newFacts.length)result.facts={full:["22 条旧对照，另列首跑之后新增触发的同稿检查。连续轨迹未经倒填，单轮复跑来自原快照。",
  ...newFacts.map(x=>"# "+x.id+"\n\n玩家：\n\n"+q(x.turn.p.originalSpeech)+"\n\n"+
    visible({...x,actualDelivery:x.standaloneReplay},true,new Map())+
    (x.probe?"\n\n预标："+(x.legal?"合规":"缺据"):"\n\n首跑状态："+x.previous?.status))],
  summary:await j("facts-01","summary")};
if(has.has("development-replay")){
  const a=await rr("development-replay","edits").catch(()=>[]),b=await rr("development-replay","legal").catch(()=>[]);
  const after=a.filter(x=>x.selected?.text&&x.selected.text!==x.old.raw.text);
  if(a.length&&b.length)result.replay={full:["历史开发补验，不属于留出或真实游戏送达，也没有重抽编辑稿。",
    ...a.map(x=>"## "+x.old.id+"\n\n原稿：\n\n"+q(x.old.raw.text)+"\n\n实际编辑稿：\n\n"+q(x.old.polished)+
      "\n\n重新按许可检查："+x.reason+"。\n\n最终选用：\n\n"+q(x.selected?.text)),
    ...b.map(x=>"## "+x.id+"\n\n具有真实回执的原话：\n\n"+q(x.turn.candidate.text)+"\n\n规范编号复验："+x.reason+"。")],
    edits:a.length,adopted:after.length,legalCount:b.length,legalKept:b.filter(x=>x.selected).length};
}
if(has.has("trial-live-canonical")){
  const a=await rr("trial-live-canonical","freeplay").catch(()=>[]);
  const known=["我今天挺烦，你不用劝我，听我说完就好。","我收完东西就去睡了，晚安。"];
  const tested=known.map(k=>a.find(x=>x.text===k)).filter(Boolean);
  if(tested.length===2)result.trial={full:["只发布两轮已授权联调，不上传后续用户自由交流。",...tested.map(x=>
    "## "+x.env+" · "+x.modeKey+"\n\n"+describe(x.turn)+"\n\n玩家：\n\n"+q(x.text)+"\n\n"+visible(x,true,new Map()))]};
}
await writeFile(output,JSON.stringify(result));
