import type { SimulationEngine } from "../core/engine.ts";
import type { Json } from "../core/json.ts";
import { mioAuthorCard, mioBaseHelpBelief, mioExactPrivateLine, mioReviewedHelpBelief } from "../content/town/mio-narrative-text.ts";
import type { InteractionState, Turn } from "../interaction/types.ts";
import { storyView } from "../story/runtime.ts";
import { row } from "../story/schema.ts";
import { shortText, voice } from "./language.ts";
import type { Evidence } from "./language.ts";
import type { TaskRequest } from "./tasks.ts";
import { mioReviewedBeliefAt } from "../interaction/mio-narrative-review.ts";
import { canMioKeepSilent, matchesMioReadChoice, mioChoice, mioReadLines } from "../interaction/mio-narrative-contract.ts";
import type { MioChoice } from "../interaction/mio-narrative-contract.ts";

export const mioReplySeparator = "<<<判定>>>";
export type MioReply = { text: string; refs: string[]; narrativeChoice?: MioChoice; narrativeReaction?: "pressured" };

export function decodeMioReply(raw:string, refs:readonly string[], hasOffer:boolean, mayKeepSilent=false):MioReply|{silence:true} {
  if(raw.trim().startsWith(mioReplySeparator+"\n")){
    const quiet=row(JSON.parse(raw.trim().slice(mioReplySeparator.length)),"silence","人物沉默");
    if(hasOffer||!mayKeepSilent||quiet.silence!==true)throw Error("本轮不能保持沉默");
    return {silence:true};
  }
  const parts=raw.trim().replace(/\r\n/gu,"\n").split("\n"+mioReplySeparator+"\n");
  if(parts.length!==2 || /^\s*(?:澪[：:]|\x60\x60\x60)/u.test(parts[0]!)) throw Error("对白或判定分隔无效");
  const d=row(JSON.parse(parts[1]!),"choice reaction refs","对白判定");
  const choice=d.choice;
  if(hasOffer ? !mioChoice(choice) : choice!==undefined) throw Error("本轮没有对应的邀约决定");
  if(Object.hasOwn(d,"reaction") && d.reaction!=="pressured") throw Error("无效的对白感受");
  const reply=voice({text:shortText(parts[0]!.trim(),1000),refs:Object.hasOwn(d,"refs")?d.refs!:[]},refs);
  if(hasOffer&&!matchesMioReadChoice(choice,reply.text))throw Error("邀约对白与本轮决定不一致");
  return {...reply,...(mioChoice(choice)?{narrativeChoice:choice}:{}),
    ...(d.reaction==="pressured"?{narrativeReaction:"pressured" as const}:{})};
}

const peers=[
  ["chinatsu","藤原千夏","她曾经是你最亲密的朋友。"],
  ["rina","水野莉奈","她是你的同班同学。"],
  ["shiori","小林诗织","她是你认识的同班同学。"],
] as const;
const experience:Readonly<Record<string,readonly [string,string]>>={
  "friend-heard":["chinatsu","你已经和千夏见过面，把那段没说完的话说完了，往后怎样仍要看彼此。"],
  "friend-returned":["chinatsu","你们后来又在约好的地方见了一面。"],
  "friend-distance-kept":["chinatsu","你们没有回到从前，但你不再等她每次都先开口。"],
  "work-split-mio":["rina","你们一起把各自负责的部分对清楚了。"],
  "shared-notes":["shiori","你们交换过各自觉得有意思的读书笔记。"],
};
const day=86_400_000;
function relative(at:number, origin:number) {
  const days=Math.floor(origin/day)-Math.floor(at/day);
  return days===0?"今天":days===1?"昨天":new Date(at).toISOString().slice(0,10);
}
function relationships(engine:SimulationEngine,profile:string[],at:number,s:InteractionState) {
  const story=storyView(engine);
  const known=story.observations.filter(o=>o.observer==="lead"&&o.at<=at);
  const latest=known.slice().reverse();
  const groups=peers.map(([id,name,history])=>{
    let current="";
    for(const o of latest){
      const personal=experience[o.tag];
      const f=o.fact ? story.facts[Number(o.fact.slice(2))] : undefined;
      if(o.tag==="r3-social-completed"&&f?.kind==="done"&&f.at<=at&&
          f.actors.length===2&&f.actors.includes("lead")&&f.actors.includes(id)){
        const c=f.chain&&(story.archive[f.chain]??story.active[f.chain]);
        const action=c?story.definitions[c.definition+"@"+c.version]?.nodes.invite?.offer?.action:undefined;
        const detail=action==="r3-chat"?"聊过一会儿":action==="r3-browse"?"一起逛过书店":
          action==="shared-reading"?"一起读过书":"见过面";
        current=relative(f.at,at)+"你和她"+detail+"。";
        break;
      }
      if(personal?.[0]!==id||o.channel!=="experienced"||
        (o.tag==="shared-notes"&&!f?.actors.includes(id)))continue;
      current=relative(o.at,at)+"，"+personal[1];
      break;
    }
    if(id==="chinatsu"&&!current&&known.some(o=>o.tag==="chi-distance-mio"))current="她后来提过先保持一点距离。";
    return "### "+name+"\n\n"+history+current;
  });
  if(Object.values(s.turns).some(t=>t.actor==="lead"&&(t.receipt?.at??Infinity)<=at)){
    groups.push("### 来自世界之外的声音\n\n"+profile[8]!.split("；").filter(Boolean).map(v=>"你"+v+"。").join(""));
  }
  return "## 04. 你与其他人的关系\n\n"+groups.join("\n\n");
}
function nowText(profile:string[]) {
  const where=profile[9]==="正在路上"?"你正在路上": profile[9]==="澪的公寓"?"你在家":"你在"+profile[9];
  const activity=profile[9]==="学校图书馆"?profile[10]!.replace(/^在图书馆/u,""):profile[10];
  const action=activity==="暂时空闲"||profile[9]==="正在路上"&&activity==="步行"?
    "":"，正"+activity!.split("、").join("，也在");
  return "## 05. 此刻的你\n\n现在是"+profile.at(-1)+"。"+where+action+"。你"+profile[5]+"，"+profile[7]+"。";
}
function currentAge(at:number,since:number) {
  const a=new Date(at), b=new Date(since);
  const birthday=(d:Date)=>Number(d.getTime()>=Date.UTC(d.getUTCFullYear(),1,17));
  return 16+a.getUTCFullYear()-b.getUTCFullYear()+birthday(a)-birthday(b);
}
function readingStatus(engine:SimulationEngine,s:InteractionState,at:number) {
  const story=storyView(engine);
  const turns=Object.values(s.turns).filter(t=>t.actor==="lead" && t.receipt?.chain && t.receipt.at<=at).reverse();
  for(const t of turns){
    const id=t.receipt!.chain!;
    const c=story.active[id]??story.archive[id];
    const def=c&&story.definitions[c.definition+"@"+c.version];
    if(def?.nodes[def.entry]?.offer?.action!=="library-read")continue;
    const fs=story.facts.filter(f=>f.chain===id&&f.at<=at);
    if(!fs.some(f=>f.kind==="accept"))continue;
    if(fs.some(f=>f.tag==="read-with-player-done"))return "你已完成那次约好的图书馆阅读；没有整本书的进度，不说整本已读完或还没读完。";
    if(fs.some(f=>["failed","expired","canceled"].includes(f.kind)))return "那次图书馆约定已结束，没有完成阅读。";
    if(fs.some(f=>f.tag==="appointment-started"))return "你正在按约定读书，这次阅读还没结束。";
    return "你已经答应去学校图书馆看书，这次约定尚未开始阅读。";
  }
  return null;
}
const format = "只写澪说出口的话，不加名字、引号或旁白。对白结束后，另起一行原样写 "+mioReplySeparator+
  "，再换行写一个 JSON 对象，不用代码围栏。只有本轮待你决定的邀约才填 choice（accept、refuse、undecided），且必须和对白一致。"+
  "若感到施压可附 reaction: pressured；只有用到编号证据才附 refs 数组。无判定写 {}。答应不等于排程成功或已经完成。"+
  "外界的声音没有实体，不在你身边共处，不能看见你手里的东西；不认领没有发生或没有获知的事。";
const readMenu = Object.entries(mioReadLines).map(([decision,lines])=>
  decision+"："+lines.map(line=>"「"+line+"」").join(" 或 ")).join("\n");

export function fitMioNarrative(request:TaskRequest,engine:SimulationEngine,s:InteractionState,turn:Turn,at:number):TaskRequest {
  const d=request.data, profile=d.profile as string[];
  const evidence=[...(d.evidence as Evidence[])];
  const recent=[...d.recent as {player:string;reply:string}[]];
  const host=relationships(engine,profile,at,s), now=nowText(profile);
  const belief=mioReviewedBeliefAt(engine,at)?mioReviewedHelpBelief:mioBaseHelpBelief;
  const status=readingStatus(engine,s,at);
  const invitation=turn.receipt?.narrativeOffer==="read";
  for(;;){
    const exact=evidence.some(e=>e.text.includes(mioExactPrivateLine));
    const system=mioAuthorCard.replace(/\{\{(age|relationships|now|helpBelief|exactQuote)\}\}/gu,(_,k:string)=>({
      age:String(currentAge(at,s.since)),relationships:host,now,helpBelief:belief,
      exactQuote:exact?"\n\n「"+mioExactPrivateLine+"」":"",
    }[k]!))+"\n\n"+format+
      (invitation?"\n本轮的来话是一条待决定的邀约：请你有空去学校图书馆看一会儿书。还没排出约定。"+
        "依照你自己的意愿选择答应、拒绝或暂不决定。只从对应选项逐字选一句当作完整对白，不另加内容；判定中的 choice 写同一选项。\n"+readMenu:"")+
      (status?"\n"+status:"")+
      (canMioKeepSilent(turn)?'\n如果这轮确实不想开口，可以不写对白，只写分隔行，再写 {"silence":true}。':"")+
      (turn.input===null?"\n这次是你主动开口，不预设对方刚说过话。":"");
    const sections=[
      evidence.length ? "你此刻想得起来的资料：\n"+evidence.map(e=>e.ref+" "+e.text).join("\n") : "",
      recent.length ? "之前实际说过的话（说过不等于发生）：\n"+recent.map(p=>"对方："+p.player+"\n你："+p.reply).join("\n") : "",
      typeof d.appraisalCue==="string" ? "你此刻的感受："+d.appraisalCue : "",
      turn.input!==null && typeof d.receipt==="string" && !invitation && d.receipt!=="已听到这句话。" ? "本轮已处理的结果："+d.receipt : "",
      typeof d.input==="string" ? "你现在听到的原话：\n"+d.input : "",
    ].filter(Boolean);
    const prompt=sections.join("\n\n")||(turn.input===null?"按此刻的处境决定想不想开口。":"");
    if(new TextEncoder().encode(system+prompt).length+64<=request.settings.inputBudget){
      const data:Record<string,Json>={input:d.input??null,evidence,recent};
      return {...request,data,system,prompt,settings:{...request.settings,jsonOutput:false},outputStyle:"mio-narrative"};
    }
    if(recent.length)recent.shift();
    else if(evidence.length)evidence.pop();
    else throw Error("完整人物正文超过上下文预算");
  }
}
