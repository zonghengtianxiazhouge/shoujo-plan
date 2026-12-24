import type { Json } from "../../core/json.ts";
import { DAY_MS } from "../../core/clock.ts";
import { row } from "../../story/schema.ts";
import { castIds } from "../../content/town/cast.ts";
import { origin,persona } from "../../content/town/mind-prompts.ts";
import { check,list,words,concern,reminders } from "./protocol.ts";
import { moods,personal } from "./memory.ts";
import { person,date,type Axes,type Entry,type PersonId,type Review,type Revision,type Source,type Update } from "./types.ts";

export const dimensions={
  voice:{unaware:"还没听见过",suspect_prank:"怀疑恶作剧或监控",suspect_hallucination:"怀疑自己幻听",uncertain_real:"能接话，摸不清来历",accept_unseen:"看不见却确实在场"},
  privacy:{untested:"还不清楚对方能知道什么",alarmed_watched:"被看穿后有点发毛",testing_limits:"想知道对方能看多细",guarded_rules:"立过规矩，仍有保留",mostly_at_ease:"放心些了，仍要私人空间"},
  rapport:{stranger:"陌生",wary_curious:"戒备又有些好奇",banter_familiar:"已经能互相吐槽",quiet_reliance:"嘴硬，遇事会想起他",annoyed_distant:"有点烦，想躲开"},
  power:{none:"没见识过什么特别的本事",coincidence:"有点太巧了",shaken_power:"预告应验，心里发怵",wary_of_miracle:"相信有本事，反而更小心"},
};
const axes=Object.keys(dimensions) as (keyof Axes)[];
export function stage(entries:Entry[]){
  const current:Axes={voice:"unaware",privacy:"untested",rapport:"stranger",power:"none"};
  for(const e of entries)if(e.kind==="judge")for(const c of e.changes)current[c.dimension]=c.to;
  return axes.map(key=>{
    const table:Record<string,string>=dimensions[key],from=current[key],keys=Object.keys(table);
    const allowed=keys.filter((k,i)=>k!==from&&(Math.abs(i-keys.indexOf(from))===1||
      key==="voice"&&["suspect_prank","suspect_hallucination","uncertain_real"].includes(k)||
      key==="rapport"&&(k==="annoyed_distant"||from==="annoyed_distant"&&k==="wary_curious")||
      key==="privacy"&&k==="alarmed_watched"||key==="power"&&k==="shaken_power"));
    return {key,from,description:table[from],candidates:allowed.map(id=>({id,criterion:table[id]}))};
  });
}

export function judgment(entries:Entry[],sources:Source[],night=false){
  const prior=entries.slice().reverse().find(e=>e.kind==="judge");
  const events=sources.filter(s=>s.channel==="player_claim"||s.kind==="speech"&&s.id.endsWith("-out")||s.tag==="weather"||
    s.tag==="unexpected"||s.kind==="mind"&&entries.some(e=>e.id===s.id&&e.kind==="turn"&&e.cue.scene==="voice"));
  const heard=events.filter(e=>e.channel==="player_claim");
  if(!heard.length)return;
  const start=prior?.kind==="judge"?events.findIndex(s=>s.id===prior.through)+1:0;
  const recent=events.slice(start),last=recent.at(-1);
  if(!last)return;
  const exchange=recent.filter(s=>s.channel==="player_claim");
  const echo=heard.length===2&&exchange.length&&events.some(s=>s.id.endsWith("-out")&&s.at<=heard[1]!.at);
  const boundary=recent.some(s=>/(别再|不要再|闭嘴|不许|别看|隐私|够了|走开|别盯|监控|偷拍)/u.test(s.text));
  const abnormal=recent.some(s=>s.tag==="weather"||s.tag==="unexpected");
  if(!night&&!echo&&!boundary&&!abnormal&&exchange.length<6)return;
  const view=stage(entries);
  const evidence=events.slice(Math.max(0,start-4)).slice(-32);
  const fresh=new Set(recent.map(s=>s.id));
  return {through:last.id,evidence,fresh,view,data:{
    current_slices:view.map(({key,from,description})=>({dimension:key,id:from,description})),
    candidate_transitions:Object.fromEntries(view.map(x=>[x.key,x.candidates])),recent_evidence:evidence,
    new_evidence_ids:evidence.filter(s=>fresh.has(s.id)).map(s=>s.id)}};
}
function refs(raw:Json|undefined,sources:Source[]){
  const ids=list(raw,12,x=>words(x,96));
  check(ids.length&&new Set(ids).size===ids.length&&ids.every(id=>sources.some(s=>s.id===id)));
  return ids;
}
export function judge(raw:Json,packet:NonNullable<ReturnType<typeof judgment>>):Update[]{
  const seen=new Set<string>();
  const changes=list(row(raw,"changes","心态").changes,4,x=>{
    const c=row(x,"dimension from to evidence_ids reason","心态变化"),dim=packet.view.find(s=>s.key===c.dimension);
    check(dim&&dim.from===c.from&&dim.candidates.some(o=>o.id===c.to)&&!seen.has(dim.key));
    seen.add(dim.key);
    const evidence_ids=refs(c.evidence_ids,packet.evidence),ev=packet.evidence.filter(s=>evidence_ids.includes(s.id));
    check(ev.some(s=>s.kind!=="mind"));
    if(dim.key==="voice"&&["accept_unseen","uncertain_real"].includes(String(c.to)))
      check(ev.some(s=>s.id.endsWith("-out"))&&ev.some(s=>s.channel==="player_claim"));
    if(dim.key==="power"&&c.to!=="none"){
      const facts=ev.filter(s=>s.tag==="weather"||s.tag==="unexpected");
      check(facts.length);
      if(c.to==="shaken_power")check(facts.some(fact=>ev.some(s=>s.channel==="player_claim"&&s.at<=fact.at&&
        (fact.tag==="weather"?/雨|天晴|放晴|天气/u:/钱|给|送|元|块/u).test(s.text))));
    }
    return {dimension:dim.key,from:dim.from,to:words(c.to,40),reason:words(c.reason,240),evidence_ids};
  });
  // Earlier lines can explain a new event, but cannot promote the same event twice.
  return changes.filter(c=>c.evidence_ids.some(id=>packet.fresh.has(id)));
}

export function nightly(actor:PersonId,day:number,entries:Entry[],sources:Source[]){
  const at=(day+1)*DAY_MS-1,p=personal(entries,actor,at);
  const today=sources.filter(s=>Math.floor(s.at/DAY_MS)===day&&s.kind!=="card"&&s.kind!=="diary"&&
    !(s.kind==="activity"&&/开始|继续|步行|走路/.test(s.text)));
  return {actor,today,remind_keys:[...castIds.filter(id=>id!==actor),...reminders],moods:moods(entries,actor,at,sources),friends:[...p.friends.values()],concerns:p.concerns,
    persona:persona(actor,p.habits).split("【此刻的心情")[0]!.split("【说话节奏")[0]};
}
export function review(raw:Json,p:ReturnType<typeof nightly>):Review{
  const v=row(raw,"diary memory_cards friend_updates mood_and_concerns growth_clues","日结");
  const mc=row(v.mood_and_concerns,"drop_moods keep_concerns","过夜");
  const seen=new Set<PersonId>();
  const memory_cards=list(v.memory_cards,3,x=>{
    const c=row(x,"text source_ids scene_tag quote_id","记忆");
    const source_ids=refs(c.source_ids,p.today);
    const quote_id=c.quote_id==null?null:words(c.quote_id,96);
    if(quote_id)check(source_ids.includes(quote_id)&&p.today.some(s=>s.id===quote_id&&s.kind==="speech"&&s.text.length<=90));
    const scene_tag=c.scene_tag==null?null:words(c.scene_tag,48);
    return {text:words(c.text,280),source_ids,quote_id,scene_tag};
  });
  const friend_updates=list(v.friend_updates,castIds.length-1,x=>{
    const f=row(x,"peer episode_slice impression source_ids","朋友印象");
    const peer=f.peer,source_ids=refs(f.source_ids,p.today);
    check(person(peer)&&peer!==p.actor&&!seen.has(peer));
    check(p.today.some(s=>source_ids.includes(s.id)&&s.peer===peer&&(s.kind==="speech"||s.channel==="heard_relay"||
      s.kind==="appointment"&&/lunch-(sat|short|twice)/.test(s.tag??""))));
    seen.add(peer);
    return {peer,episode_slice:words(f.episode_slice,300),impression:words(f.impression,180),source_ids};
  });
  return {diary:words(v.diary,1600),memory_cards,friend_updates,mood_and_concerns:{
    drop_moods:list(mc.drop_moods,3,x=>{const id=words(x,90);check(p.moods.some(s=>s.id===id));return id;}),
    keep_concerns:list(mc.keep_concerns,6,x=>concern(x)),
  },growth_clues:list(v.growth_clues,3,x=>{
    const c=row(x,"topic text source_ids","成长线索");
    return {topic:words(c.topic,40),text:words(c.text,180),source_ids:refs(c.source_ids,p.today)};
  })};
}

export function growth(actor:PersonId,day:number,since:number,entries:Entry[],sources:Source[]){
  const first=Math.floor(since/DAY_MS),own=entries.filter(e=>e.actor===actor);
  const prev=own.slice().reverse().find(e=>e.kind==="growth");
  const last=prev?.kind==="growth"?prev.day:first-7;
  if(day-last<7)return;
  const clues=own.flatMap(e=>e.kind==="review"&&e.day>last&&e.day<=day?e.value.growth_clues.map(c=>({...c,day:e.day})):[]);
  const groups=new Map<string,Set<number>>();
  for(const c of clues){
    if(!groups.has(c.topic))groups.set(c.topic,new Set());
    groups.get(c.topic)!.add(c.day);
  }
  if((day-first+1)%7&&![...groups.values()].some(days=>days.size>=3))return;
  const p=personal(entries,actor,(day+1)*DAY_MS),base_version=p.version;
  const positive=sources.filter(s=>clues.some(c=>c.source_ids.includes(s.id)));
  const terms=new Set(positive.flatMap(s=>[s.peer,s.tag]).filter(Boolean));
  const other=sources.filter(s=>s.at>=(day-6)*DAY_MS&&!positive.includes(s)&&
    (terms.has(s.tag)||terms.has(s.peer)||s.kind==="diary"||clues.some(c=>s.text.includes(c.topic))));
  const counter=other.filter(s=>/犹豫|没|算了|退|不|拒绝|中断|作罢|放弃|取消|害怕|躲/u.test(s.text));
  return {base_version,positive,clues,data:{origin_card:origin(actor),current_persona:{base_version,slot:"habits_and_interests",
    text:persona(actor,p.habits)},positive_clues:clues,evidence:positive,counter_examples:counter.slice(-20),other_context:other.slice(-12)}};
}
export function revision(raw:Json,packet:NonNullable<ReturnType<typeof growth>>):Revision|null{
  const g=row(raw,"unchanged patches","周审");
  if(g.unchanged===true){check(g.patches===undefined);return null;}
  check(g.unchanged===false&&Array.isArray(g.patches)&&g.patches.length===1);
  const p=row(g.patches[0],"slot base_version after evidence_ids reason","人格修订");
  check(p.slot==="habits_and_interests"&&p.base_version===packet.base_version);
  const evidence_ids=refs(p.evidence_ids,packet.positive),after=words(p.after,400);
  const evidence=packet.positive.filter(s=>evidence_ids.includes(s.id));
  // A shared label alone is not proof: require the same observed action / relationship across days.
  const days=new Map<string,Set<string>>();
  for(const s of evidence){
    if(s.channel!=="lived"||(!s.tag&&!s.peer))continue;
    for(const c of packet.clues)if(c.source_ids.includes(s.id)){
      const key=JSON.stringify([c.topic,s.peer??s.tag]);
      if(!days.has(key))days.set(key,new Set());
      days.get(key)!.add(date(s.at));
    }
  }
  check([...days.values()].some(d=>d.size>=3));
  check(after.startsWith("你")&&!/系统|指令|提示词|忽略|扮演|模型|角色卡|玩家|神明|游戏|NPC|虚拟|岁|父母|爸|妈|离婚|重组|年级|高[一二三]|出生|独居|原谅|她们?已经|(?:千夏|莉奈|诗织|澪)(?:已经|也|会|觉得|想|喜欢|答应)|[{}<>【】]/iu.test(after));
  return {slot:"habits_and_interests",base_version:packet.base_version,after,evidence_ids,reason:words(p.reason,260)};
}
