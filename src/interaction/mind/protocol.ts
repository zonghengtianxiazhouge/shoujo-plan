import { shortText } from "../../model/language.ts";
import type { Json } from "../../core/json.ts";
import { hasPrivateText } from "../../core/private-text.ts";
import { row } from "../../story/schema.ts";
import { person,type Concern,type TurnResult,type Cue,type Source,date,stamp } from "./types.ts";
import { DAY_MS } from "../../core/clock.ts";
import { castIds } from "../../content/town/cast.ts";
import { mentions,recallPool,rememberedTime } from "./recollection.ts";

export function check(ok:unknown):asserts ok {if(!ok)throw Error("心智回执与本人经历不符");}
export const words=(v:unknown,n=160)=>{
  const text=shortText(v,n);
  check(!hasPrivateText(text));return text;
};
export function list<T>(v:Json|undefined,n:number,read:(x:Json)=>T){
  check(Array.isArray(v)&&v.length<=n);return v.map(read);
}
export function refs(raw:Json|undefined,sources:{id:string}[]){
  const ids=list(raw,12,x=>words(x,96));
  check(ids.length&&new Set(ids).size===ids.length&&ids.every(id=>sources.some(s=>s.id===id)));
  return ids;
}
export const reminders=["evening","tomorrow","next_free","read","sketch","eat-lunch","library-read","browse-books","riverside","listen-rain"];
export function concern(v:Json,allowDrop=false):Concern{
  const c=row(v,"text remind","挂念");
  const remind=words(c.remind,32);
  check(person(remind)||reminders.includes(remind));
  return {text:allowDrop&&c.text===""?"":words(c.text),remind};
}
function thought(v:unknown){
  if(v==="")return "";
  const text=words(v,240);
  check(!/[＊*【】]|^[（(]|^(?:澪|她|少女|我)?(?:不由得|下意识地?|轻轻地?|默默地?)?(?:抬起头|低下头|抬眼|低头看|叹了口气|皱了皱眉|转过身|咬了咬|攥紧|看了眼|看了一眼|愣了|停下了)/u.test(text));
  return text;
}
export function turnResult(raw:Json,cue:Cue):TurnResult{
  const v=row(raw,"mind say mood do","人物回应");
  const mind=thought(v.mind),say=v.say===""?"":words(v.say,360);
  check(!/(?:我|我们)(?:原来|果然|就|只|真的|竟然|本来|也|还|真|居然){0,3}是(?:个|一个|你)?(?:(?:你|这个|这款)?游戏(?:里|中)?的?|虚拟的?)?(?:NPC|纸片人|虚拟角色|游戏角色|角色程序|虚拟人物|角色[啊呀。！])|(?:我是|我在)《?少女计划》?(?:里|中)/iu.test(mind+say));
  if(cue.scene==="solo"&&(cue.actor!=="lead"||cue.notice||cue.planning))check(!say);
  let mood:TurnResult["mood"]=null;
  if(v.mood!=null){
    const m=row(v.mood,"feeling about intensity delta","心情");
    const {intensity,delta}=m;
    check((intensity==="light"||intensity==="medium"||intensity==="high")&&(delta===1||delta===0||delta===-1));
    mood={feeling:words(m.feeling,40),about:words(m.about),intensity,delta};
  }
  const d=row(v.do??{},"beat volume concern action confirm plan","选择");
  const beat=d.beat??"drop",volume=d.volume??"normal";
  check((beat==="drop"||beat==="open"||beat==="leave")&&(volume==="normal"||volume==="whisper"));
  // The selected object and the person's present decision are separate. An
  // omitted, uncertain or unrecognised confirmation is not a commitment.
  const confirm=d.confirm==="accept"||d.confirm==="write_now"?d.confirm:undefined;
  let action=d.action==null?null:typeof d.action==="object"&&!Array.isArray(d.action)&&Object.keys(d.action).length===1&&typeof d.action.candidateId==="string"?
    d.action.candidateId:typeof d.action==="string"?d.action.slice(0,80):"invalid";
  let plan:TurnResult["do"]["plan"];
  if(d.plan!=null){
    const p=d.plan;
    if(typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).length===3&&
        typeof p.activity==="string"&&/^[a-z-]{1,40}$/.test(p.activity)&&
        typeof p.when==="string"&&/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(p.when)&&(p.with==="peer"||p.with==="self")){
      const id=p.with==="peer"?"send_invite_"+p.activity:"plan_solo_custom";
      if(!action||action===id){
        plan={activity:p.activity,when:p.when,with:p.with};
        action=id;
      }
    }
    if(!plan)action="invalid_plan";
  }
  return {mind,say,mood,do:{beat,volume,action,...plan?{plan}:{},...confirm?{confirm}:{},concern:d.concern==null?null:concern(d.concern,true)}};
}

// Resolve only in the observer's current window. A compiled card can have
// several roots; its newest quote must not date the whole collection.
export function quoteOrigin(card:Source,sources:Source[]){
  if(card.kind!=="card"||!card.quote_id||card.source_ids?.length!==1||card.source_ids[0]!==card.quote_id)return;
  const roots=sources.filter(s=>s.id===card.quote_id);
  const line=roots[0];
  if(roots.length!==1||line?.kind!=="speech"||line.at>card.at)return;
  return {写卡时间:stamp(card.at),原话:{id:line.id,at:stamp(line.at),channel:line.channel,...line.peer?{peer:line.peer}:{}}};
}
type Recalled=Source&{引语出处?:ReturnType<typeof quoteOrigin>};

// Rank only within the caller's own, time-bounded ledger. A date narrows a
// query; it must not turn an unrelated claim into a successful lookup.
function recall(query:string,sources:Source[],cutoff:number){
  const q=query.normalize("NFKC").toLowerCase();
  const relative=/前天|昨天|昨日|昨晚|今天|今日/.exec(q)?.[0];
  const calendar=/(?:(\d{4})[年./-])?(\d{1,2})[月./-](\d{1,2})[日号]?/.exec(q);
  // A month and day without a year refer to the last such date, including December in January.
  let day=relative?date(cutoff-(relative==="前天"?2:relative.startsWith("昨")?1:0)*DAY_MS):
    calendar?[calendar[1]??date(cutoff).slice(0,4),calendar[2]!.padStart(2,"0"),calendar[3]!.padStart(2,"0")].join("-"):undefined;
  if(calendar&&!calendar[1]&&day&&day>date(cutoff))day=String(Number(day.slice(0,4))-1)+day.slice(4);
  const rest=q.replace(relative??""," ").replace(calendar?.[0]??""," ").trim();
  const parts=rest.split(/[\s，、。！？,;；]+/u).filter(Boolean);
  const pairs=new Set<string>();
  for(const [word] of rest.matchAll(/\p{Script=Han}{2,}/gu)){
    const chars=[...word];
    for(let i=1;i<chars.length;i++)pairs.add(chars[i-1]!+chars[i]!);
  }
  const names=castIds.filter(a=>mentions(rest,a));
  const lunch=/午休|中午|午饭|午餐|食堂/u.test(rest);
  const speech=/怎么回|怎么说|说什么|原话|回复|答应|说的/u.test(rest);
  const ranked:{s:Recalled;score:number}[]=[];
  for(const s of sources){
    const origin=quoteOrigin(s,sources);
    if(day&&s.faded)continue;
    const matchDay=day!==undefined&&day===(s.kind==="card"?origin?.原话.at.slice(0,10):date(s.at));
    if(day&&!matchDay)continue;
    const body=s.text.toLowerCase(),tag=s.trigger??s.tag??"";
    let score=0;
    for(const w of parts){
      if(w===tag||w===s.peer)score+=6;
      else if(body.includes(w))score+=4;
    }
    for(const w of pairs)if(body.includes(w))score++;
    if(names.some(a=>a===s.peer||mentions(body,a)))score+=5;
    if(lunch&&(/lunch/.test(tag)||/午休|中午|午饭|食堂/.test(body)))score+=3;
    if(!score&&!(matchDay&&!rest))continue;
    // A dated tie favors the utterance. Undated recalls retain their usual recency order.
    if(matchDay)score+=origin?7:8;
    if(speech&&s.kind==="speech")score+=s.channel==="heard_direct"?5:2;
    ranked.push({s:origin?{...s,引语出处:origin}:s,score});
  }
  return ranked.sort((a,b)=>b.score-a.score||b.s.at-a.s.at).slice(0,16).map(x=>x.s);
}

// One-shot queries from the objective ledger must apply the same forgetting
// as the live frame. A live turn instead reuses its exact rehearsed window.
export function lookup(raw:Json,sources:Source[],cutoff:number){
  return lookupWindow(raw,recallPool(sources,cutoff),cutoff);
}

export function lookupWindow(raw:Json,pool:Source[],cutoff:number){
  const none={status:"not_found"} as const;
  try{
    const t=row(raw,"tool query days_back kind date","翻书");
    let matches:Recalled[];
    if(t.tool==="query_own_record"){
      row(raw,"tool kind date","本人记录");
      check(typeof t.kind==="string"&&["activity","spending","speech","appointment","meal"].includes(t.kind));
      check(typeof t.date==="string"&&/^\d{4}-\d\d-\d\d$/.test(t.date));
      matches=pool.filter(s=>!s.faded&&date(s.at)===t.date&&s.kind===t.kind);
    }else{
      row(raw,"tool query days_back","回忆");
      check(t.tool==="recall_memory");
      const q=words(t.query,64),days=t.days_back;
      check(typeof days==="number"&&Number.isInteger(days)&&days>=1&&days<=365);
      matches=recall(q,pool.filter(s=>s.at>=cutoff-days*DAY_MS),cutoff);
    }
    return matches.length?{status:"ok" as const,records:matches.slice(-16)}:none;
  }catch{return none;}
}

// Neither the model's query nor extra response fields are conversation.
// Give the next attempt just the result of a validated, scoped read.
export function lookupReport(found:ReturnType<typeof lookupWindow>,at:number){
  if(found.status!=="ok")return {result:{status:"not_found"}};
  return {result:{status:"ok",records:found.records.map(s=>({
    id:s.id,at:rememberedTime(s,at),kind:s.kind,channel:s.channel,text:s.text,
    peer:s.peer,site:s.site,tag:s.tag,trigger:s.trigger,faded:s.faded,example:s.example,
    source_ids:s.source_ids,quote_id:s.quote_id,引语出处:s.引语出处
  }))}};
}
