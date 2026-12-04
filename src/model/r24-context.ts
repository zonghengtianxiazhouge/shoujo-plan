import type { TaskCompiler } from "../adapters/interaction-runner.ts";
import { DAY_MS } from "../core/clock.ts";
import type { Json } from "../core/json.ts";
import type { InteractionState, Turn } from "../interaction/types.ts";
import type { Evidence, ModelInput } from "./language.ts";
import { solelyPersonalPast } from "./self-impression.ts";

function heard(turn:Turn) {
  const scope=turn.receipt?.scope;
  if (scope==="outside") return "";
  if (typeof scope!=="object") return turn.input??"";
  return [...scope.personal,...(scope.past??[])].sort((a,b)=>turn.input!.indexOf(a)-turn.input!.indexOf(b)).join("\n");
}
const day=(at:number)=>Math.floor(at/DAY_MS);
function recent(state:InteractionState, turn:Turn, at:number, window:number) {
  const turns=Object.values(state.turns);
  return turns.slice(0,turns.indexOf(turn)).filter(t=>t.actor===turn.actor &&
    (!t.receipt?.appraisal || ["program","model"].includes(t.receipt.appraisal.source)) &&
    (t.receipt && t.receipt.at<=at || t.reply && t.reply.at<=at || t.silence && t.silence.at<=at)).slice(-window)
    .flatMap(t=>{
      const text=heard(t), reply=t.reply && t.reply.at<=at ? t.reply : null;
      const learned=t.receipt?.at??reply?.at??t.silence!.at;
      if (!text&&!reply) return [];
      return [{player:text,reply:reply?.text??"",
        when:day(learned)===day(at)?"今天":day(learned)===day(at)-1?"昨天":new Date(learned).toISOString().slice(0,10),
        heardAt:new Date(learned).toISOString(),
        source:text?"玩家原话，不代表已证实":"澪发起",
        ...(reply?.perspective?{subjective:true}:{})}];
    });
}

// Topic candidates, not entailment. Match content, not the date, speaker
// prefix, or generic question words. A recalled claim retains its attribution.
const topicText=(s:string)=>s.replace(/^\d{4}-\d\d-\d\d \d\d:\d\d /u,"")
  .replace(/^(?:来话（是对方的说法）|我当时说过（不代表事实已证实）|亲历|目击|收到通知|[^：]{1,18}转述)：/u,"")
  .replace(/刚刚|刚才|昨天|前天|昨晚|今天|当时|上次|那天|那次|上周|是不是|记不记得|记得|有没有|有没有过|什么|怎么|我们|你们|是否|这件事/gu," ");
function topicTerms(s:string) {
  const terms=new Set<string>();
  for (const word of topicText(s).match(/[\p{Script=Han}]+|[a-z0-9]{2,}/giu)??[])
    for (let i=0;i<word.length-1;i++) terms.add(word.slice(i,i+2));
  return terms;
}
export function relatedToPast(question:string,evidence:string) {
  const body=topicText(evidence);
  if(/吃饭/u.test(question)&&/一起|跟.{1,14}吃|和.{1,14}吃/u.test(question) &&
     !(/吃饭|午饭|晚饭|午餐|用餐/u.test(body)&&/一起|结伴|同桌|同学|与|跟|和/u.test(body)))return false;
  return [...topicTerms(question)].some(t=>body.includes(t));
}
function askedDay(q:string,now:number) {
  if(/前天/u.test(q))return day(now)-2;
  if(/昨[天晚夜]/u.test(q))return day(now)-1;
  if(/今天|今日|今早|今晨/u.test(q))return day(now);
  return undefined;
}
export function r24Context(source:ModelInput["data"], context:Parameters<TaskCompiler>[1], window=6) {
  const {state,job}=context, turn=state.turns[job.owner]!, original=turn.input;
  const scope=turn.receipt?.scope;
  const past=turn.choice||turn.receipt?.chain ? [] : scope==="past"?[original!] : typeof scope==="object"?scope.past??[]:[];
  const history=recent(state,turn,job.created,window);
  const visible=(source.evidence as Evidence[]);
  const pastBasis=past.map(quote=>{
    const date=askedDay(quote,job.created);
    const sameDay=(at:number|undefined)=>date===undefined||at!==undefined&&day(at)===date;
    return {quote,refs:visible.filter(e=>sameDay(state.memories[turn.actor]?.find(m=>m.ref===e.ref)?.at)&&
        relatedToPast(quote,e.text)).map(e=>e.ref),
      recent:history.flatMap((h,i)=>sameDay(Date.parse(h.heardAt))&&
        (relatedToPast(quote,h.player)||!h.subjective&&relatedToPast(quote,h.reply))?[i]:[])};
  });
  const relevant=new Set(pastBasis.flatMap(b=>b.refs));
  const historical=visible.filter(e=>relevant.has(e.ref));
  const pastOnly=Boolean(past.length && solelyPersonalPast(scope));
  const data:Record<string,Json>={...source,expressionRevision:"r24",originalSpeech:original,
    speechScope:scope??null,recent:history,evidence:pastOnly?historical:source.evidence!,
    ...(past.length?{pastBasis,pastOnly}:{})};
  delete data.personalRemainder;
  if(pastOnly && !pastBasis.some(x=>x.refs.length||x.recent.length) && !source.recentLife) data.unconfirmedPast=true;
  return data;
}
