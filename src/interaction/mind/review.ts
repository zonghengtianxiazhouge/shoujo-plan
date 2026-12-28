import { firstEvening } from "../../content/town/first-contact.ts";
import { json,sameJson,type Json } from "../../core/json.ts";
import { DAY_MS } from "../../core/clock.ts";
import { row } from "../../story/schema.ts";
import { castIds,townCards } from "../../content/town/cast.ts";
import { stages } from "../../content/town/mind-stages.ts";
import { corePersona } from "../../content/town/mind-prompts.ts";
import { check,list,words,concern,reminders,refs } from "./protocol.ts";
import { moods,personal } from "./memory.ts";
import { person,date,stamp,witnessedEffect,type Friend,type Entry,type PersonId,type Review,type Source,type Update } from "./types.ts";

type Axis=keyof typeof stages;
const initial:Record<Axis,string>={voice:"unaware",guard:"closed_polite",privacy:"untested",power:"none"};
const guardRoutes:Record<string,string[]>={
  closed_polite:["cracked_wary","re_closed"],
  cracked_wary:["thawed_honest","over_reliant","re_closed"],
  thawed_honest:["cracked_wary","over_reliant","re_closed"],
  over_reliant:["cracked_wary","re_closed"],
  re_closed:["cracked_wary"]
};
export function stage(entries:Entry[],known=false){
  const current={...initial};
  for(const e of entries)if(e.kind==="judge"&&e.actor==="lead")for(const c of e.changes)
    current[c.dimension]=c.to;
  if(current.voice==="unaware"&&(known||entries.some(e=>e.actor==="lead"&&e.kind==="turn"&&e.cue.scene==="voice"&&e.result)))
    current.voice="first_heard";
  return (Object.keys(stages) as Axis[]).map(key=>{
    const table:Record<string,{text:string;criterion:string}>=stages[key],from=current[key];
    const keys=Object.keys(table);
    // A person may doubt what happened, but cannot unexperience it. Guard
    // has an explicit path for closing up again; the other axes have no reset.
    const allowed=key==="guard"?guardRoutes[from]!:keys.filter((k,i)=>k!==from&&k!=="first_heard"&&k!==initial[key]&&(
      Math.abs(i-keys.indexOf(from))===1||
      key==="voice"&&["suspect_prank","suspect_hallucination","uncertain_real","awed_unseen"].includes(k)||
      key==="privacy"&&(k==="alarmed_watched"||k==="guarded_rules")||
      key==="power"&&(k==="shaken_power"||from==="shaken_power"&&k==="leaning_on_miracle")));
    return {key,from,description:table[from]!.text,candidates:allowed.map(id=>({id,criterion:
      from==="re_closed"&&id==="cracked_wary"?"在关门之后，持续真诚致歉、尊重边界并以实际行动重新赢回一点信任。":table[id]!.criterion}))};
  });
}

const timed=(s:Source)=>({...s,at:stamp(s.at)});
const reply=(s:Source)=>s.kind==="speech"&&s.channel==="lived"&&!s.example&&s.id.endsWith("-out");
// Authority and day gates belong to the receipt. Sampling the last few
// exchanges for the model is a separate, lossy presentation step.
function decisionContext(entries:Entry[],sources:Source[]){
  const prior=entries.slice().reverse().find(e=>e.kind==="judge");
  const voice=new Set(entries.filter(e=>e.kind==="turn"&&e.actor==="lead"&&e.result&&e.cue.scene==="voice").map(e=>e.id));
  const events=sources.filter(s=>s.kind==="speech"&&s.channel==="player_claim"||reply(s)||witnessedEffect(s)||
    s.kind==="mind"&&voice.has(s.id));
  const heard=events.filter(e=>e.channel==="player_claim");
  if(!heard.length)return;
  const start=prior?.kind==="judge"?events.findIndex(s=>s.id===prior.through)+1:0;
  check(!prior||start>0);
  const recent=events.slice(start),last=recent.at(-1);
  if(!last)return;
  const view=stage(entries,true);
  const days=new Set(heard.map(s=>date(s.at))).size,effects=events.filter(witnessedEffect);
  for(const dim of view)dim.candidates=dim.candidates.filter(c=>{
    if(c.id==="cracked_wary"||c.id==="respected_space")return days>=2;
    if(c.id==="steady_presence"||c.id==="thawed_honest"||c.id==="over_reliant")return days>=2;
    if(c.id==="awed_unseen")return days>=2||effects.length>0;
    if(c.id==="uncertain_real"||c.id==="re_closed")return heard.length>=2;
    if(dim.key==="power")return effects.length>=(c.id==="leaning_on_miracle"?2:1);
    return true;
  });
  return {view,heard,effects,recent,evidence:events,through:last.id,fresh:new Set(recent.map(s=>s.id))};
}
type Evidence=Pick<NonNullable<ReturnType<typeof decisionContext>>,"view"|"evidence"|"fresh">;
export function judgment(entries:Entry[],sources:Source[],night=false,since?:number){
  const packet=decisionContext(entries,sources);
  if(!packet)return;
  const {view,heard,effects,recent,evidence:events,through,fresh}=packet;
  const exchange=recent.filter(s=>s.channel==="player_claim");
  // Look for the reply to this input, not just any earlier speech in the same minute.
  const opening=since===firstEvening;
  const input=exchange.at(-1);
  const echo=(heard.length===2||opening&&heard.length===3)&&input?.id.endsWith("-in")&&
    recent.some(s=>s.kind==="speech"&&s.id===input.id.slice(0,-3)+"-out");
  const boundary=recent.some(s=>/(别再|不要再|闭嘴|不许|别看|隐私|够了|走开|别盯|监控|偷拍)/u.test(s.text))||
    opening&&heard.length<=3&&exchange.some(s=>/看得[见到]|看着你|盯着你|偷看|摄像头/u.test(s.text));
  const abnormal=recent.some(witnessedEffect);
  if(!night&&!echo&&!boundary&&!abnormal&&exchange.length<6)return;
  // A long chat shouldn't erase the earlier event needed to interpret a
  // fresh reaction. Keep a bounded sample of real pairs and witnessed effects
  // alongside the recent exchanges. The judge is not a character lookup tool.
  let evidence=events.slice(-32);
  if(events.length>evidence.length){
    const anchors=new Set(evidence),seenDays=new Set<string>();
    const replies=new Map(events.filter(reply).map(s=>[s.id,s]));
    for(const s of heard.slice().reverse()){
      const day=date(s.at),reply=replies.get(s.id.slice(0,-3)+"-out");
      if(!s.id.endsWith("-in")||!reply||seenDays.has(day))continue;
      anchors.add(s);anchors.add(reply);seenDays.add(day);
      if(seenDays.size===2)break;
    }
    for(const fact of effects.slice(-2)){
      anchors.add(fact);
      const claim=events.slice(0,events.indexOf(fact)).reverse().find(s=>s.channel==="player_claim"&&fact.at-s.at<=DAY_MS);
      if(claim)anchors.add(claim);
    }
    evidence=events.filter(s=>anchors.has(s));
  }
  // Pair real receipts in the visible evidence window. An unanswered input, a silent
  // reaction or an unrelated initiative is not a conversation, even on a new day.
  const pairs:Record<string,string[][]>={};
  if(view.some(x=>x.key==="voice"&&x.from==="first_heard")){
    const outputs=new Set(evidence.filter(reply).map(s=>s.id));
    for(const s of evidence){
      if(s.channel!=="player_claim"||!s.id.endsWith("-in"))continue;
      const reply=s.id.slice(0,-3)+"-out";
      if(outputs.has(reply))(pairs[date(s.at)]??=[]).push([s.id,reply]);
    }
  }
  return {through,evidence,fresh,view,data:{
    current_slices:view.map(({key,from,description})=>({dimension:key,id:from,description})),
    ...Object.keys(pairs).length>=2?{跨日来回:pairs}: {},
    candidate_transitions:Object.fromEntries(view.map(x=>[x.key,x.candidates])),recent_evidence:evidence.map(timed),
    new_evidence_ids:evidence.filter(s=>fresh.has(s.id)).map(s=>s.id)}};
}
// Read a settled receipt, not a new decision. Neither today's prompt window nor a
// later observation in the same minute can invalidate yesterday's evidence.
export function settledJudgment(entry:Entry&{kind:"judge"},entries:Entry[],sources:Source[]){
  const packet=decisionContext(entries,sources);
  check(packet&&entry.through===packet.through&&entry.actor==="lead"&&entry.dayGate===true);
  check(sameJson(json(entry.changes),json(judge(json({changes:entry.changes}),packet))));
}

export function judge(raw:Json,packet:Evidence):Update[]{
  const seen=new Set<string>();
  const changes=list(row(raw,"changes","心态").changes,4,x=>{
    const c=row(x,"dimension from to evidence_ids reason","心态变化"),dim=packet.view.find(s=>s.key===c.dimension);
    check(dim&&dim.from===c.from&&dim.candidates.some(o=>o.id===c.to)&&!seen.has(dim.key));
    seen.add(dim.key);
    const evidence_ids=refs(c.evidence_ids,packet.evidence),ev=packet.evidence.filter(s=>evidence_ids.includes(s.id));
    check(ev.some(s=>s.kind!=="mind"));
    if(dim.key==="voice"&&c.to==="uncertain_real")
      check(ev.some(s=>s.channel==="player_claim"&&s.id.endsWith("-in")&&
        ev.some(r=>reply(r)&&r.id===s.id.slice(0,-3)+"-out"&&packet.fresh.has(r.id))));
    const personal=ev.some(s=>s.kind==="mind"||reply(s));
    if(dim.key==="guard"){
      check(personal&&ev.some(s=>s.channel==="player_claim")&&ev.some(s=>packet.fresh.has(s.id)&&
        (s.kind==="mind"||s.kind==="speech")));
      if(c.to==="thawed_honest")check(ev.some(reply));
    }
    if(c.to==="awed_unseen"||c.to==="steady_presence")check(personal&&ev.some(s=>s.channel==="player_claim"||witnessedEffect(s)));
    if(dim.key==="power"){
      const facts=ev.filter(witnessedEffect);
      check(facts.length);
      if(c.to==="leaning_on_miracle")check(facts.length>=2&&ev.some(s=>packet.fresh.has(s.id)&&
        (s.kind==="mind"||reply(s))));
      if(c.to==="shaken_power")check(facts.some(fact=>ev.slice(0,ev.indexOf(fact)).some(s=>s.channel==="player_claim"&&s.at<=fact.at&&
        (fact.tag==="weather"?/雨|天晴|放晴|天气/u:/钱|给|送|元|块/u).test(s.text))));
    }
    return {dimension:dim.key,from:dim.from,to:words(c.to,40),reason:words(c.reason,240),evidence_ids};
  });
  // Earlier lines can explain a new event, but cannot promote the same event twice.
  return changes.filter(c=>c.evidence_ids.some(id=>packet.fresh.has(id)));
}

export const impression=({day,peer,episode_slice,impression}:Friend&{day:number},now:number)=>({
  ...now-day*DAY_MS<14*DAY_MS?{日期:date(day*DAY_MS),片段:episode_slice}:{},同学:townCards[peer].name,印象:impression
});
const routine=new Set(["idle","drink","cups","phone-time","wash","shower","sleep","rest","desk-rest","sort-notes","tidy",
  "laundry","school-kit","balcony-view","store-note","window-break","change-books","walk"]);
export function nightly(actor:PersonId,day:number,entries:Entry[],sources:Source[],since?:number){
  const at=(day+1)*DAY_MS-1,p=personal(entries,actor,at,since);
  const today=sources.filter(s=>{
    if(s.example||Math.floor(s.at/DAY_MS)!==day||s.kind==="card"||s.kind==="diary")return false;
    if(s.kind==="meal")return !/ · (开始|继续)/u.test(s.text);
    if(s.kind!=="activity")return true;
    if(routine.has(s.tag??"")||/ · (开始|继续|on-time)|暂时歇一会儿|喝水|烧水|翻一会儿手机|洗漱/u.test(s.text))return false;
    // Short recesses can interrupt the same class several times.
    if(/ · 中断/u.test(s.text)&&s.tag?.endsWith("-class"))
      return !sources.some(x=>x.tag===s.tag&&x.at>s.at&&x.at<=at&&/ · 完成/u.test(x.text));
    return true;
  }).map(timed);
  return {actor,date:date(at),today,remind_keys:[...castIds.filter(id=>id!==actor),...reminders],
    moods:moods(entries,actor,at,sources,since).map(m=>({...m,createdAt:stamp(m.createdAt)})),
    friends:[...p.friends.values()].map(f=>impression(f,at)),
    concerns:p.concerns.map(c=>({...c,at:stamp(c.at)})),persona:corePersona(actor,p.habits)};
}
type ReviewEvidence={actor:PersonId;today:Pick<Source,"id"|"kind"|"peer"|"tag"|"text"|"channel"|"site"|"salient"|"example">[];moods:{id:string}[]};
export function review(raw:Json,p:ReviewEvidence):Review{
  const v=row(raw,"diary memory_cards friend_updates mood_and_concerns growth_clues","日结");
  const mc=row(v.mood_and_concerns,"drop_moods keep_concerns","过夜");
  const seen=new Set<PersonId>();
  const memory_cards=list(v.memory_cards,3,x=>{
    const c=row(x,"text source_ids scene_tag quote_id gist important site","记忆");
    const source_ids=refs(c.source_ids,p.today);
    // Preserve a lightweight location for minute-level triggers. Recompute
    // it on commit and restore: neither a model nor a file can invent a site.
    const roots=p.today.filter(s=>source_ids.includes(s.id));
    const site=roots.find(s=>s.site)?.site;
    check(c.site===undefined||c.site===site);
    const quote_id=c.quote_id==null?null:words(c.quote_id,96);
    if(quote_id)check(source_ids.includes(quote_id)&&p.today.some(s=>s.id===quote_id&&s.kind==="speech"&&s.text.length<=90));
    const scene_tag=c.scene_tag==null?null:words(c.scene_tag,48);
    const gist=c.gist?words(c.gist,100):undefined;
    check(c.important==null||typeof c.important==="boolean");
    return {text:words(c.text,280),source_ids,quote_id,scene_tag,...gist?{gist}:{},...site?{site}:{},
      ...c.important||roots.some(s=>s.salient)?{important:true}:{}};
  });
  const friend_updates=list<Friend>(v.friend_updates,castIds.length-1,x=>{
    const f=row(x,"peer episode_slice impression source_ids attitude","朋友印象");
    const peer=f.peer,source_ids=refs(f.source_ids,p.today);
    check(person(peer)&&peer!==p.actor&&!seen.has(peer));
    check(p.today.some(s=>source_ids.includes(s.id)&&s.peer===peer&&(s.kind==="speech"||s.channel==="heard_relay"||
      s.kind==="appointment"&&/lunch-(sat|short|twice)/.test(s.tag??""))));
    seen.add(peer);
    const attitude=f.attitude;
    check(attitude===undefined||attitude==="positive"||attitude==="neutral"||attitude==="negative");
    return {peer,...attitude?{attitude}:{},episode_slice:words(f.episode_slice,300),impression:words(f.impression,180),source_ids};
  });
  return {diary:words(v.diary,1600),memory_cards,friend_updates,mood_and_concerns:{
    drop_moods:list(mc.drop_moods,3,x=>{const id=words(x,90);check(p.moods.some(s=>s.id===id));return id;}),
    keep_concerns:list(mc.keep_concerns,6,x=>concern(x)),
  },growth_clues:list(v.growth_clues,3,x=>{
    const c=row(x,"topic text source_ids","成长线索");
    return {topic:words(c.topic,40),text:words(c.text,180),source_ids:refs(c.source_ids,p.today.filter(s=>!s.example))};
  })};
}

export { growth,revision } from "./growth.ts";
