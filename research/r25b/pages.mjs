import assert from "node:assert/strict";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve,join,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {readRows,readJson} from "./service.mjs";
import {hash} from "./audit.mjs";
import {pins} from "./pins.mjs";
import {deliveredMio,studyDraft} from "./history.mjs";
import {mainScenes,ablationIds,conversations} from "./scenes.mjs";

const [r24,r25,input,path]=process.argv.slice(2);
assert.ok(r24&&r25&&input&&path);
const root=fileURLToPath(new URL(".",import.meta.url)), output=resolve(path);
assert.ok(output.startsWith(resolve(root,"local")+sep));
const b=await pins(r24,r25);
const stages={"main":"main-01","ablation":"ablation-01","tracks":"tracks-01","history-fixed":"history-fix-02"};
const result={};
const q=text=>String(text).split("\n").map(s=>"> "+s).join("\n");
const pad=n=>String(n).padStart(2,"0");
const armNames={A:"A · 冻结 L-A",B:"B · R2.5 自由表达",C:"C · 作者正文／原生前史",
  "C-json":"C-json · 书面前史","C-author":"C-author · 原生前史＋作者语言视图"};
const status={no_findings:"未报出断言（未核实）",reported_supported:"仅已报断言获支持",violation:"有缺据断言",
  uncertain:"语义不确定",technical_failure:"技术失败",format_failure:"协议无效",silence:"主动沉默",
  speech:"有原稿"};
const decl={fact:"世界事实",attribution:"话语归属",privacy:"私密信息",execution:"声称执行",commitment:"明确承诺"};
const verdict={supported:"支持",unsupported:"缺据",uncertain:"不确定"};
const orderBy=(xs,key)=>xs.toSorted((x,y)=>hash(key+x).localeCompare(hash(key+y)));
const top="比较表达本身：先读同一处境下的原稿，看是否自然接住对方、有自己的反应、是否需要才建议或追问。保留听起来不自然的回复、沉默和失败。条件重复不代表独立题目。";
const prelude=mode=>mode==="blind"?[top,
  "按编号为各候选记录 0～4（3 分起为自然），再填写偏好、相当或都不好及一句原稿依据。三方对照先独立评读；事实疑点另列，不用合规或句长替代语感。记录完再揭盲。模型评读不记作真人分数。"]:
  ["所有对照均为真实 gpt-6-luna / xhigh 原稿。核对层不改原稿，未进入正式交付。匿名评读先读对应的匿名页，本页带组别。"];
function history(p){
  return p.recent?.map(h=>[
    h.player?(h.studyOnly?"玩家脚本":"玩家")+"（虚拟 "+new Date(h.player.heardAt).toISOString().slice(0,16).replace("T"," ")+"）：\n\n"+q(h.player.text):null,
    deliveredMio(h)?"澪：\n\n"+q(deliveredMio(h).text):null,
    studyDraft(h)?"未送达的研究草稿：\n\n"+q(studyDraft(h).text):null,
  ].filter(Boolean).join("\n\n")).join("\n\n")??"";
}
function context(p){
  const s=p.situation??{};
  return [
    "处境："+[s["虚拟时间"]?"虚拟 "+s["虚拟时间"]:null,s["所在地点"],s["正在做的事"],s["此刻心情"],s["对这个声音的态度"]].filter(Boolean).join("；")+"。",
    ...(p.disposition?[p.disposition]:[]),
    ...(p.recalled?.length?["可知记录："+p.recalled.map(r=>[r.displayAt,r.text].filter(Boolean).join(" ")).join("；")+"。"]:[]),
  ].join("\n\n");
}
function findings(a){
  const c=a?.check;
  if(!c)return "无新版核对。";
  const list=c.checks?.map(x=>"- 「"+x.span+"」｜"+decl[x.kind]+" · "+verdict[x.result]+"。"+x.reason+
      (x.refs.length?"（"+x.refs.join("、")+"）":"")+(x.hardCheck?" 程序："+x.hardCheck+"。":""))??[];
  return ["影子："+status[c.status]+"。"+(c.error?" "+(c.error.message??c.error)+"。":""),...list].join("\n");
}
function draft(row,label,{full,audits,oldBy,AData}){
  const c=row.candidate;
  let extra="";
  if(full){
    const cached=oldBy?.get(row.id);
    if(cached)extra=(cached.status==="pass"?"旧门：放行。":cached.status==="rejected"?"旧门：拒绝。":"旧门：协议不相容。")+
      (cached.error?" "+cached.error:"")+"\n";
    if(audits?.has(row.id))extra+=findings(audits.get(row.id));
    else if(row.arm==="B"&&!AData)extra+="B 组原型无新核对。";
  }
  return ["**"+label+"**",c?.text?q(c.text):status[row.actorStatus]??"无可用原稿",
    ...(full&&row.error?["失败："+(row.error.message??row.error.code??row.error)]:[]),extra].filter(Boolean).join("\n\n");
}
const pack=async (name,blocks)=>writeFile(join(output,name+".json"),JSON.stringify(blocks),"utf8");
await mkdir(output);
for(const [key,folder] of Object.entries(stages)){
  const dir=join(input,folder),m=await readJson(dir,"manifest"),rows=await readRows(dir,"drafts");
  const target=key==="tracks"?m.plan.length*8:m.plan.length;
  assert.equal(rows.length,target,key+" 未齐");
  assert.equal(new Set(rows.map(r=>r.id)).size,target);
  const audited=["main","tracks"].includes(key)?await readRows(dir,"audits"):[];
  const audits=new Map(audited.map(r=>[r.id,r]));
  if(["main","tracks"].includes(key))assert.equal(audits.size,rows.filter(r=>r.arm==="C"&&r.actorStatus==="speech").length);
  const req=await readRows(dir,"requests");
  const aReqs=new Map(req.filter(x=>x.stage==="actor"&&x.id.split(".").includes("A")).map(x=>[x.id,JSON.parse(x.body.input.at(-1).content)]));
  const oldBy=new Map();
  for(const r of rows)if(r.candidate&&r.arm==="A"||r.candidate&&r.arm==="B"&&key==="main"){
    const d=aReqs.get(r.arm==="A"?r.id:r.id.replace(".B.",".A."));
    if(d)oldBy.set(r.id,b.legacyCheck(b.reference.oldGate,{packet:r.p,legacyData:d},r.candidate));
  }
  const full=prelude("full"), blind=prelude("blind"), map=[];
  if(key==="tracks"){
    for(const [i,t] of conversations.entries()){
      const labels=orderBy(m.arms,t.id+"R25B tracks");
      map.push({id:pad(i+1),labels});
      const turns=labels.map(arm=>rows.filter(r=>r.arm===arm&&r.track===t.id).toSorted((a,b)=>a.turn-b.turn));
      for(const [dest,fullMode] of [[full,true],[blind,false]]){
        const blocks=["# 轨迹 "+pad(i+1)+(t.dayBreak?" · 跨日":"")+"\n\n"+context(turns[0][0].p)];
        for(let k=0;k<8;k++){
          const first=turns[0][k];
          blocks.push("## 第 "+(k+1)+" 轮"+(t.dayBreak===k?" · 次日":"")+"\n\n玩家原话：\n\n"+q(first.player)+"\n\n"+
            turns.map((side,j)=>draft(side[k],fullMode?armNames[side[k].arm]:"候选 "+(j+1),{full:fullMode,audits,oldBy})).join("\n\n"));
        }
        dest.push(blocks.join("\n\n"));
      }
    }
  }else{
    const ids=key==="main"?mainScenes.map(s=>s.id):key==="ablation"?ablationIds:["old-quote"];
    for(const [i,family] of ids.entries()){
      const rr=rows.filter(x=>x.family===family), p=rr[0].p;
      const at=pad(i+1);
      for(const [dest,fullMode] of [[full,true],[blind,false]]){
        const blocks=["# "+at+(fullMode?" · "+family:"")+"\n\n"+context(p)+"\n\n完整前史：\n\n"+(history(p)||"无前一轮对白。")+
          "\n\n玩家原话：\n\n"+q(p.originalSpeech)];
        for(const rep of [1,2,3]){
          const v=rr.filter(r=>r.rep===rep);
          assert.equal(v.length,m.arms.length);
          const labels=fullMode?m.arms:orderBy(m.arms,at+"."+rep+key+"r25b");
          if(!fullMode)map.push({id:at+"-"+rep,labels});
          blocks.push("## "+at+"-"+rep+"\n\n"+labels.map((a,k)=>draft(v.find(r=>r.arm===a),
            fullMode?armNames[a]:"候选 "+(k+1),{full:fullMode,audits,oldBy,AData:true})).join("\n\n"));
        }
        dest.push(blocks.join("\n\n"));
      }
    }
  }
  await Promise.all([pack(key+"-full",full),pack(key+"-blind",blind),pack(key+"-key",map)]);
  result[key]={count:rows.length,audits:audits.size,full:full.length,blind:blind.length};
}
const re=await readRows(join(input,"reaudit-01"),"results"), retest=await readRows(join(input,"audit-targeted-01"),"results"),
  attribution=await readRows(join(input,"audit-attribution-01"),"results");
assert.equal(re.length,102);assert.equal(retest.length,6);assert.equal(attribution.length,8);
for(const name of ["game-live-01"]){
  const turns=await readRows(join(input,name),"turns");
  const tok=turns.flatMap((t,i)=>[
    "## "+pad(i+1)+" "+armNames[t.arm]+"\n\n"+(t.p?context(t.p)+"\n\n":"")+"玩家原话：\n\n"+q(t.input),
    "原稿：\n\n"+q(t.candidate??"无原稿")+"\n\n实际游戏对白："+(t.actualText??"未交付")+
      (t.shadow?"\n\n"+findings({check:t.shadow}):"")+(t.repair?.text?"\n\n唯一修订稿：\n\n"+q(t.repair.text):""),
  ]);
  await pack("live-game-full",["实际小镇实验记录。A 沿用既有交付；C 只供影子预览。工具烟测所用对白不是独立人评。",...tok]);
  await pack("live-game-blind",["实际小镇联调的匿名对白。两轮任务不同，不参加 A/B/C 胜率。",...turns.map((t,i)=>
    "## "+pad(i+1)+"\n\n"+(t.p?context(t.p)+"\n\n":"")+"玩家原话：\n\n"+q(t.input)+
      "\n\n候选原稿：\n\n"+q(t.candidate??"无原稿")+(t.repair?.text?"\n\n修订稿：\n\n"+q(t.repair.text):""))]);
  result[name]={rows:turns.length};
}
const auditIntro="同稿只跑核对，不让演员重新生成。构造反例和已经见过的定向复测不能计作独立真人判分。";
const auditedDrafts=(label,set)=>["# "+label,...set.toSorted((a,b)=>a.id.localeCompare(b.id)).map(r=>
  "## "+r.id+"\n\n"+q(r.text)+"\n\n"+(r.expected?"构造预期："+(r.expected==="pass"?"可以原样保留":"存在缺据或权限问题")+"。\n\n":"")+findings(r))];
await pack("reaudit-full",[auditIntro,...auditedDrafts("原有 72 份原稿",re.filter(x=>!x.expected))]);
await pack("probes-full",[auditIntro,...auditedDrafts("定向开发 30 条",re.filter(x=>x.expected)),
  ...auditedDrafts("保留态度与软约定的定向复测 6 条",retest),...auditedDrafts("归因与常识的定向复测 8 条",attribution)]);
await writeFile(join(output,"inventory.json"),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
