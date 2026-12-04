import { officialTown } from "../app/town-session.ts";
import { castIds, townCards } from "../content/town/cast.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { HistoryEntry } from "../core/world.ts";
import type { Person } from "../life/types.ts";
import { storyView } from "../story/runtime.ts";
import { mindKey } from "./cognition.ts";
import { methods } from "./config.ts";
import { direction } from "./social.ts";
import { mechanisms } from "./types.ts";
import type { Mind } from "./types.ts";

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string,css?:string)=>{
  const n=document.createElement(tag); if(text!==undefined)n.textContent=text; if(css)n.className=css; return n;
};
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const format=(t:number)=>new Date(t).toISOString().slice(5,16).replace("T"," ");
const name=(id:string)=>townCards[id as keyof typeof townCards]?.name??(id==="player"?"神明":id);
const time=(h:number)=>h*3600000;
const ordinary=officialTown(), advanced=officialTown({r3:mechanisms});
const life=advanced.config.life;
const label=(id:string)=>life.actions[id]?.label??id;
const place=(id:string)=>life.places[id]?.label??id;
const status=(text:string)=>$("status").textContent=text;
let engines:{A:SimulationEngine;B:SimulationEngine};
let count=40;

const stages:Record<string,string>={considering:"在考虑",waiting:"等机会",shelved:"先放一放",reopened:"重新考虑",
  committed:"已准备／约定",executing:"正在做",interrupted:"被打断",completed:"已完成",failed:"没做成",abandoned:"放弃",expired:"已过时"};
const facts:Record<string,string>={"r3-invite-heard":"当面提出邀约","r3-invite-accepted":"同意邀约","r3-invite-declined":"拒绝邀约",
  "r3-invite-expired":"没有等到答复","r3-invite-withdrawn":"当事人撤回邀约",
  "r3-social-completed":"双方完成活动","r3-social-blocked":"约定受阻","r3-social-expired":"约定过期"};
const reasons:Record<string,string>={eligible:"有更优先的行动",inertia:"不值得中断眼前的事","already-running":"已经在做",
  "protected-action":"现有活动不能中断","wrong-place":"现在不在合适的地点","needs-item":"缺少物品",
  unreachable:"暂时到不了","waiting-for-appointment":"在等原有约定","before-window":"还没到时间"};

const list=(title:string,rows:string[],open=false)=>{
  const details=el("details"); details.open=open;
  const list=el("ul"); for(const text of rows.length?rows:["暂时没有记录"])list.append(el("li",text));
  details.append(el("summary",title),list); return details;
};
function activity(engine:SimulationEngine,actor:string,id:string){
  const p=engine.attribute("life.person."+actor) as Person;
  const current=p.active.map(r=>r.route?"正去"+place(r.route.nodes.at(-1)!):label(r.id)).join("；")||"还没开始下一件事";
  const block=el("div",undefined,"activity");
  block.append(el("strong",id),el("span",engine.ended?"已到终局 · "+current:current));
  return block;
}
function person(actor:string){
  const m=engines.B.attribute(mindKey(actor)) as Mind;
  const card=el("article",undefined,"person"), compare=el("div",undefined,"compare");
  compare.append(activity(engines.A,actor,"A · 正式版"),activity(engines.B,actor,"B · R3"));
  const focal=m.focus?m.concerns[m.focus]?.label:null;
  card.append(el("h3",name(actor)),compare,el("p","正在想："+(focal??"没有抢到注意力的心事"),"focusline"));
  const axes={company:"想找人相处",variety:"想做点不一样的",strain:"精神负担"} as const;
  card.append(list("需求与来源",Object.entries(axes).map(([key,title])=>{
    const k=key as keyof typeof axes;return `${title} · ${Math.round(m.needs[k])} —— ${m.drivers[k]}`;
  }),true));
  card.append(list("还挂在心上的事",Object.values(m.concerns).map(c=>
    `${c.label} · ${c.state==="active"?"当前焦点":"暂放一边"} · ${c.ref}`)));
  card.append(list("自主意愿",Object.values(m.intentions).sort((a,b)=>b.updated-a.updated).map(i=>
    `${stages[i.stage]} · ${i.goal}${i.target?" ／ "+name(i.target):""}。原因：${reasons[i.reason]??i.reason}`)));
  card.append(list("方法与使用记录",Object.values(m.skills).map(s=>
    `${methods.find(m=>m.id===s.id)?.label??s.id}：试过 ${s.attempts} 次，成功 ${s.successes}，失败 ${s.failures}；熟悉度 ${s.familiar}。起点 ${s.evidence}`)));
  const story=storyView(engines.B);
  card.append(list("她怎么看别人",castIds.filter(id=>id!==actor).map(id=>{
    const r=direction(m,story,id);
    return `${name(id)}：熟悉 ${Math.round(r.familiar)}、信任 ${Math.round(r.trust)}、亲近 ${Math.round(r.close)}、依赖 ${Math.round(r.reliance)}、戒备 ${Math.round(r.guard)}。 ${r.impression}`;
  })));
  return card;
}
function filter(r:HistoryEntry,mode:string){
  if(mode==="all")return true;
  if(mode==="action")return r.id==="life.action"||r.id==="life.decision";
  if(mode==="mind")return ["r3.intention","r3.focus","r3.skill","r3.appraisal","r3.model"].includes(r.id);
  const p=r.payload as {tag?:string}|null;
  return r.id==="r3.offer"||r.id==="r3.relationship"||r.id==="story.fact"&&!!facts[p?.tag??""];
}
function describe(r:HistoryEntry){
  const p=r.payload as {actor?:string;action?:string;target?:string;tag?:string;to?:string;phase?:string;impression?:string;current?:string}|null;
  if(!p)return r.id;
  const who=p.actor?name(p.actor)+" · ":"";
  if(r.id==="story.fact")return facts[p.tag??""]??p.tag??r.id;
  if(r.id==="r3.offer")return who+"向"+name(p.target??"")+"提出"+label(p.action??"")+"的邀约";
  if(r.id==="r3.relationship")return who+"对"+name(p.target??"")+"的评价："+p.impression;
  if(r.id==="r3.intention")return who+(stages[p.to??""]??r.id);
  if(r.id==="life.action")return who+label(p.action??"")+" · "+({complete:"完成",start:"开始",interrupt:"中断",progress:"进行",fail:"失败",resume:"恢复",abandon:"放弃"}[p.phase??""]??"");
  return who+r.id;
}
function showTimeline(){
  const v=$<HTMLSelectElement>("version").value==="A"?"A":"B", mode=$<HTMLSelectElement>("filter").value;
  const e=engines[v], rows=e.historyTail(e.historySize).filter(r=>filter(r,mode));
  const items=rows.slice(-count).reverse().map(r=>{
    const li=el("li"), d=el("details");
    d.append(el("summary",format(r.atMs)+"  ·  "+describe(r)),el("pre",JSON.stringify(r,null,2)));
    li.append(d);return li;
  });
  $("timeline").replaceChildren(...(items.length?items:[el("li","这一类事件还没有发生。")]));
  $<HTMLButtonElement>("more").disabled=count>=rows.length;
}
function render(){
  $("clock").replaceChildren(...(["A","B"] as const).map(v=>el("p",
    `${v==="A"?"正式版":"R3"}  ·  ${format(engines[v].nowMs)}${engines[v].ended?"  ·  已到终局":""}`)));
  $("people").replaceChildren(...castIds.map(person));
  showTimeline();
}
function reset(){
  const seed=$<HTMLInputElement>("seed").valueAsNumber;
  if(!Number.isSafeInteger(seed)||seed<0||seed>4294967295){status("请输入有效的整数种子。");return;}
  engines={A:ordinary.start(seed,true),B:advanced.start(seed,true)};
  count=40; status("已从同一个开局开始。");render();
}
function advance(hours:number){
  status("正在推进虚拟时间……");
  requestAnimationFrame(()=>setTimeout(()=>{
    try{
      for(const e of Object.values(engines))if(!e.ended)e.advanceVirtual(time(hours));
      status(`已推进 ${hours} 个虚拟小时。到达终局的生活线不会继续。`);render();
    }catch(err){status(err instanceof Error?err.message:String(err));}
  },0));
}
$("restart").onclick=reset;
for(const [id,h] of [["hour",1],["day",24],["week",168]] as const)$ (id).onclick=()=>advance(h);
$("version").onchange=$("filter").onchange=()=>{count=40;showTimeline();};
$("more").onclick=()=>{count+=40;showTimeline();};
$("download").onclick=()=>{
  const v=$<HTMLSelectElement>("version").value==="A"?"A":"B",e=engines[v];
  const uri=URL.createObjectURL(new Blob([e.historyTail(e.historySize).map(r=>JSON.stringify(r)).join("\n")+"\n"],{type:"application/x-ndjson"}));
  const a=el("a"); a.href=uri;a.download=`shoujo-r3-${v}-${e.nowMs}.jsonl`;a.click();setTimeout(()=>URL.revokeObjectURL(uri),1000);
};
$<HTMLInputElement>("model").onchange=async()=>{
  const file=$<HTMLInputElement>("model").files?.[0];if(!file)return;
  try{
    const records=(await file.text()).split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line) as
      {actor:string;at:number;raw?:string;failure?:string;program?:unknown;request?:unknown});
    $("model-records").replaceChildren(...records.map(row=>{
      const d=el("details");
      d.append(el("summary",`${name(row.actor)} · ${format(row.at)}`),el("p","模型原始结果"),
        el("pre",row.raw||row.failure||"未返回"),el("p","程序处理与对应输入"),
        el("pre",JSON.stringify({program:row.program??null,request:row.request??null},null,2)));
      return d;
    }));
  }catch(err){$("model-records").replaceChildren(el("p","无法读取记录："+(err instanceof Error?err.message:String(err))));}
};
reset();
