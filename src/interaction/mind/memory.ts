import { firstEvening,openingMood } from "../../content/town/first-contact.ts";
import { DAY_MS } from "../../core/clock.ts";
import { HOUR,type Fact,type LifeConfig } from "../../life/types.ts";
import { lifeActor,lifeEnvironment } from "../../life/runtime.ts";
import { project } from "../../life/attributes.ts";
import { location,weatherAt } from "../../life/places.ts";
import { STORY } from "../../story/runtime.ts";
import { COMMIT as power } from "../../divine/protocol.ts";
import type { StoryState } from "../../story/types.ts";
import { recoveryOutcome } from "../../content/town/crises.ts";
import { claims,opening } from "../../content/town/stories.ts";
import { openingMind } from "../../content/town/mind-opening.ts";
import { schoolWords } from "../../content/town/school.ts";
import { moment } from "../../content/town/moments.ts";
import { quotedNote } from "../../content/town/notebook.ts";
import { castIds,townCards } from "../../content/town/cast.ts";
import { stateOf, WORK } from "../state.ts";
import { practiceTrait } from "../persona.ts";
import { heardDialogue } from "../recent-dialogue.ts";
import { memoryCard } from "./recollection.ts";
import { NOTE,person,date,stamp,witnessedEffect,type View,type Source,type Entry,type PersonId,type Concern,type Friend,type Mood,type Revision } from "./types.ts";

const scheduleOutcome:Record<string,string>={changed:"改期",missed:"错过",canceled:"取消","change-refused":"未能改期",late:"迟到","on-time":"准时"};
const historyRules=new Map(opening.history!.map(h=>[h.tag,h.observations]));
const participants:Record<string,PersonId>={"old-friend-days":"chinatsu","old-friend-for-chi":"lead",
  "chi-distance-mio":"chinatsu","chi-distance-private":"lead","private-chat-mio":"chinatsu","private-chat-chi":"lead"};

// Use only the named observer's statement, never the omniscient fact description.
export function ledger(r:View,life:LifeConfig,actor:PersonId,entries:Entry[],cutoff=r.nowMs){
  const s=stateOf(r),story=r.getAttribute(STORY) as StoryState;
  const out:Source[]=[];
  const name=(who:PersonId)=>townCards[who].name;
  const place=(id:string)=>life.places[id]?.label??id;
  // A talk ID names its submission, not the instant its owner finally heard
  // it. Merge deliveries at their actual receipts, even after a same-tick retry.
  const order=new Map<string,number>(),settled=new Set<string>();
  const receipts=new Set(entries.map(e=>e.id));
  const weatherMarks=story.facts.filter(f=>f.kind==="intervention"&&f.tag==="divine-weather"&&f.at>=s.since);
  let skyIndex=0,lifeIndex=0;
  const through=Math.min(r.nowMs,cutoff+(cutoff%DAY_MS===DAY_MS-1?1:0));
  const ids=new Set(["life.action","life.resource","life.schedule",WORK,NOTE,power]);
  const started=new Map<string,Fact>(),lessons=new Set<number>();
  for(const [position,h] of r.historyBetween(s.since,through,ids).entries()){
    if(h.id===WORK){
      const w=h.payload as {op:string;task:string;id:string;timeline:string;attempt:number;mode:string};
      const job=s.jobs[w.id];
      if(h.kind!=="behavior"||w.op!=="result"||w.timeline!==s.timeline||job?.actor!==actor||
        job.task!==w.task||job.attempt!==w.attempt||job.status!=="done")continue;
      if(job.task==="daily"){
        // Model diaries enter only at the matching review below, never via
        // an ignored or stale local response for the same task number.
        if(w.mode==="mock"&&h.atMs>=job.created&&s.pages[job.owner]?.result?.mode==="mock")settled.add(job.owner);
      }
      else if(job.task==="understand"||job.task==="express"){
        const t=s.turns[job.owner],incoming=job.task==="understand";
        if(h.atMs===(incoming?t?.receipt?.at:t?.reply?.at))order.set(job.owner+(incoming?"-in":"-out"),position);
      }
      continue;
    }
    if(h.atMs>cutoff)continue;
    if(h.id===NOTE){
      const e=h.payload as Entry;
      if(!receipts.has(e.id)||e.timeline!==s.timeline)continue;
      order.set(e.id,position);
      if(e.kind==="turn"&&e.result&&e.owner){
        order.set(e.owner+"-in",position);
        order.set(e.owner+"-out",position);
      }
      continue;
    }
    if(h.id===power){
      const {plan}=h.payload as {plan:{operations:{op:string;place?:string}[]}};
      for(const op of plan.operations)if(op.op==="weather.override"||op.op==="weather"){
        const f=weatherMarks[skyIndex++];
        if(f&&f.at===h.atMs&&f.place===op.place)order.set(f.id,position);
      }
      continue;
    }
    const index=lifeIndex++;
    const f=h.payload as Fact;
    if(f.actor!==actor)continue;
    const base={id:"life-"+index,at:h.atMs,channel:"lived" as const};
    order.set(base.id,position);
    if(h.id==="life.action"){
      if(f.phase==="progress")continue;
      if(f.phase==="start")started.set(f.action,f);
      const phase={start:"开始",interrupt:"中断",complete:"完成",fail:"没做成",resume:"继续",abandon:"作罢"}[f.phase];
      const action=life.actions[f.action]?.label??f.action;
      const booking=f.action==="lunch-seat"||f.origin?.startsWith("episode-")||f.origin?.startsWith("pair-mind-");
      const kind=booking?"appointment":/eat-|breakfast|lunch|dinner/.test(f.action)?"meal":"activity";
      const practice=life.personal?.[actor]?.practices.find(p=>p.actions.includes(f.action));
      const interest=practiceTrait(townCards[actor],practice?practice.interest:life.actions[f.action]?.auto?.trait)?.key;
      const chosen=f.phase==="complete"&&!lessons.has(f.serial)&&(booking||practice||interest||f.counterpart);
      out.push({...base,kind,tag:f.action,site:f.place,phase:f.phase,
        ...chosen?{chosen:true,...practice?{practice:practice.key}:{},...interest?{interest}:{}}:{},
        ...booking&&f.phase==="complete"?{consequence:true}:{},text:place(f.place)+" · "+phase+action+(f.destination?" → "+place(f.destination):""),
        ...(person(f.counterpart)?{peer:f.counterpart}:{})});
    }else if(h.id==="life.resource"){
      const a=h.payload as {resource:string;delta:number;source:string};
      const cash=a.resource==="cny",item=cash?"元":life.economy?.items[a.resource]?.label??a.resource;
      if(a.source==="divine-resource"){
        out.push({...base,kind:"event",tag:"unexpected",text:"身边莫名"+(a.delta>0?"多":"少")+"了"+Math.abs(a.delta)+item+"，来历不明。"});
      }else if(cash&&a.delta<0)out.push({...base,kind:"spending",text:"支出"+(-a.delta)+"元"});
    }else{
      const a=h.payload as {id:string;result:string};
      // A PE period and a voluntary run can use the very same track action.
      const period=life.actors[actor]?.weekly.find(p=>p.id===a.id&&p.context==="class-time");
      const run=period&&started.get(period.action);
      if(run&&(a.result==="on-time"||a.result==="late"))lessons.add(run.serial);
      const label=life.actions[a.id]?.label??(a.id==="pe"?"体育课":a.id);
      if(scheduleOutcome[a.result]&&a.result!=="on-time")
        out.push({...base,kind:"activity",phase:a.result,text:label+" · "+scheduleOutcome[a.result]});
    }
  }
  const byId=new Map(story.facts.map(f=>[f.id,f]));
  for(const o of story.observations){
    if(o.observer!==actor||o.at>cutoff||!o.fact)continue;
    const f=byId.get(o.fact);
    if(!f||f.at>cutoff)continue;
    if(f.kind==="history"){
      if(!historyRules.get(f.tag)?.some(rule=>rule.actor===actor&&rule.tag===o.tag&&rule.channel===o.channel))continue;
      const own=claims[o.tag],peer=participants[o.tag];
      if(!own)continue;
      const quote=f.tag==="private-message-history"?(f.data as {quote?:string}|null)?.quote:undefined;
      out.push({id:o.id,at:o.at,kind:"card",tag:o.tag,channel:o.channel==="notified"?"heard_relay":"personal",
        salient:true,gist:own,text:own+(quote?"：“"+quote+"”":""),source_ids:[f.id],...peer?{peer}:{}});
      continue;
    }
    const weather=f.kind==="intervention"&&o.channel==="witnessed"&&o.tag==="divine-weather"&&f.tag===o.tag&&order.has(f.id);
    if(!weather&&(f.chain!==null||f.kind!=="objective"||!f.actors.includes(actor)))continue;
    const m=moment(f.tag);
    let text=actor==="lead"?m?.own:m?.peer?.actor===actor?m.peer.own:undefined;
    if(f.tag==="lunch-apart"&&actor==="lead"&&f.place)text="我在"+place(f.place)+"自己吃了午饭。";
    if(weather){
      const sky=(f.data as {sky?:string}).sky;
      if(sky==="starts"||sky==="stops"||sky==="bright")text="眼前天气变化："+(sky==="starts"?"下雨了":sky==="stops"?"雨停了":"天晴了");
    }
    if(o.tag===f.tag&&Object.hasOwn(schoolWords,f.tag))text=schoolWords[f.tag];
    if((f.tag==="campus-incident"||f.tag==="campus-repeated")&&actor==="lead")text="分组又落单了。";
    if(f.tag==="work-split-signed"&&actor==="lead")text="分工表签完了。";
    const outcome=o.tag===f.tag?recoveryOutcome(f.tag):undefined;
    if(outcome)text=claims[o.tag];
    if(["friend-heard","friend-returned","work-split-signed","friend-contact-chosen","friend-distance-kept","campus-safe","budget-steady","studies-steady","shared-notes"].includes(f.tag))text=claims[o.tag]??text;
    if(!text)continue;
    const peer=actor==="lead"?m?.peer?.actor:m?.peer?.actor===actor?"lead" as const:undefined;
    out.push({id:f.id,at:o.at,kind:m?.thread==="lunch"?"appointment":"event",tag:weather?"weather":outcome??f.tag,
      channel:o.channel==="told"?"heard_relay":"lived",text,...f.place?{site:f.place}:{},...f.importance>=3?{salient:true,consequence:true}:{},...peer?{peer}:{}});
  }
  // A snapshot has the final turn table, even when replay stops earlier in the same minute.
  // Mind turns must enter at their own receipt, not before a previous judge's cursor.
  function exchange(t:(typeof s.turns)[string]){
    if(t.actor!==actor||actor!=="lead")return;
    const heard=heardDialogue(t,cutoff);
    if(heard&&t.receipt&&order.has(t.id+"-in"))out.push({id:t.id+"-in",at:t.receipt.at,kind:"speech",channel:"player_claim",text:heard});
    if(t.reply&&t.reply.at<=cutoff&&order.has(t.id+"-out"))out.push({id:t.id+"-out",at:t.reply.at,kind:"speech",channel:"lived",
      ...t.reply.mode==="mock"?{example:true}:t.reply.text?{chosen:true}:{},text:"我说："+t.reply.text});
  }
  for(const t of Object.values(s.turns))exchange(t);
  const cards=new Map<string,Source>();
  const roots=new Map<string,Source>();
  let indexed=0;
  for(const m of s.memories[actor]??[])if(m.source==="summary"&&m.timeline===s.timeline&&m.at<=cutoff&&settled.has(m.original.split(".")[0]!))
    cards.set(m.ref,{id:m.ref,at:m.at,kind:"card",channel:"personal",text:m.text});
  const first=actor==="lead"?entries.find(e=>e.kind==="turn"&&e.cue.scene==="voice"&&e.result&&e.at<=cutoff):undefined;
  for(const e of entries){
    if(e.at>cutoff||e.timeline!==s.timeline)continue;
    const {id,at}=e;
    if(e.kind==="heard"){
      if(e.missed||e.actor!==actor&&!e.listeners.includes(actor))continue;
      const peer=e.actor===actor?e.peer:e.actor;
      out.push({id,at,site:e.place,kind:"speech",channel:e.actor===actor?"lived":"heard_direct",peer,...e.actor===actor&&e.say?{chosen:true}:{},
        text:name(e.actor)+(e.say?"对"+name(e.peer)+"说："+e.say:"没接话，低头忙自己的事了。")});
    }
    if(e.kind==="heard"&&(e.actor===actor||e.peer===actor)){
      const peer=e.actor===actor?e.peer:e.actor;
      if(e.blocked)out.push({id:id+"-blocked",at,peer,kind:"appointment",channel:"lived",phase:"blocked",text:"和"+name(peer)+"都愿意，但没排开时间。"});
      if(e.booking){
        const c=story.active[e.booking]??story.archive[e.booking];
        const slot=c&&story.definitions[c.definition+"@"+c.version]?.nodes.agreed?.offer;
        if(slot){
          const what="和"+name(peer)+" "+stamp(c.windowOrigin+slot.earliest*60000)+" 在"+place(slot.places[0]!)+" "+life.actions[slot.action]!.label;
          const events:Record<string,string>={"pair-arranged":"已约好","appointment-started":"已开始","pair-done":"已完成",
            "chain-canceled":"已取消","pair-full":"未排开","pair-missed":"没能完成","pair-timeout":"未能赴约"};
          for(const f of story.facts)if(f.chain===e.booking&&f.at<=cutoff&&Object.hasOwn(events,f.tag))
            out.push({id:f.id,at:f.at,peer,kind:"appointment",channel:"lived",text:events[f.tag]+"："+what,tag:f.tag,.../pair-(?:done|missed|timeout)|chain-canceled/.test(f.tag)?{consequence:true}:{}});
        }
      }
    }
    if(e.actor!==actor)continue;
    if(e.kind==="turn"&&e.result&&e.owner){
      const turn=s.turns[e.owner]!;
      if(e===first){
        const where=e.place?"在"+place(e.place):"在路上";
        const gist=where+"第一次听见了那道找不到来源的声音。"+(e.result?.mood?"那时觉得"+e.result.mood.feeling+"。":"");
        cards.set("first-voice",{id:id+"-first",at,kind:"card",channel:"personal",tag:"first-voice",
          text:gist,gist,salient:true,...e.place?{site:e.place}:{}});
      }
      // The suggestion is already a player claim. Only the act of copying it
      // is an event, visible to its writer from this receipt onward.
      if(turn.sent?.paper&&turn.reply?.takeIdea&&turn.receipt?.scene?.idea==="memo"){
        const words=quotedNote(turn.input!);
        if(words)out.push({id:id+"-memo",at,kind:"event",channel:"personal",tag:"memo",text:"我把「"+words+"」抄在便签上。"});
      }
    }
    if(e.kind==="turn"){
      if(e.decision)out.push({id:id+"-choice",at,channel:"personal",kind:"event",chosen:true,...e.place?{site:e.place}:{},text:"我决定："+e.decision});
      if(e.ignored&&e.result?.do.plan)out.push({id:id+"-blocked",at,kind:"appointment",channel:"personal",phase:"blocked",text:"没能安排刚才考虑的那项活动。"});
      if(e.booking){
        const {booking}=e;
        const c=story.active[booking.id]??story.archive[booking.id];
        const offer=c&&story.definitions[c.definition+"@"+c.version]?.nodes.agreed?.offer;
        if(offer)for(const f of story.facts){
          if(f.chain!==booking.id||f.at>cutoff)continue;
          const label=f.tag==="pair-arranged"?"已安排":f.tag==="pair-done"?"做完了":
            f.tag==="chain-canceled"?"已取消":f.tag==="pair-missed"||f.tag==="pair-full"||f.tag==="pair-timeout"?"没做成":"";
          if(label)out.push({id:f.id,at:f.at,kind:"appointment",channel:"lived",tag:f.tag,
            ...f.tag!=="pair-arranged"?{consequence:true}:{},text:label+"："+stamp(booking.time)+" "+life.actions[offer.action]!.label});
        }
      }
    }
    if(e.kind==="turn"&&e.result?.mind)out.push({id,at,channel:"personal",kind:"mind",text:e.result.mind});
    if(e.kind==="review"){
      // Index only this observer's prefix. Later receipts in the same minute
      // cannot lend a speaker or an impression to an earlier card.
      while(indexed<out.length){
        const source=out[indexed++]!;
        roots.set(source.id,source);
      }
      for(const [i,c] of e.value.memory_cards.entries()){
        const peer=c.source_ids.map(key=>roots.get(key)?.peer).find(Boolean);
        const card=memoryCard(e,i,peer);
        cards.set(card.id,card);
      }
    }
  }
  // Attribution and visibility are distinct. Use only receipts in the replay
  // prefix, never the final page table alone. The boundary includes the
  // midnight settlement for that night, not a later retry or reading copy.
  for(const e of entries)if(e.actor===actor&&e.kind==="review"&&e.at<=through)settled.add("d-"+actor+"-"+e.day);
  for(const id of settled){
    const p=s.pages[id];
    if(p?.actor!==actor||!p.result)continue;
    const at=(p.day+1)*DAY_MS-1;
    if(at<=cutoff)out.push({id,at,kind:"diary",channel:"personal",text:date(at)+" 睡前日记："+p.result.diary});
  }
  return out.concat([...cards.values()]).sort((a,b)=>a.at-b.at||(order.get(a.id)??-1)-(order.get(b.id)??-1));
}

// Revision IDs and their full history stay in the ledger. The live persona
// budgets space per dimension so a run of hobbies never erases social growth.
function personaView(changes:Map<string,Revision>){
  const selected=new Set<string>(),topics=new Set<string>(),counts=new Map<string,number>();
  const latest=[...changes].reverse();
  for(const distinct of [true,false]){
    for(const [id,{slot,influence}] of latest){
      const n=counts.get(slot)??0,topic=slot+":"+(influence?.key??"");
      if(n>=4||selected.has(id)||distinct&&topics.has(topic))continue;
      selected.add(id);topics.add(topic);counts.set(slot,n+1);
    }
  }
  return new Map([...changes].filter(([id])=>selected.has(id)));
}

export function habitsText(changes:Revision[]){
  return changes.length?"后来在自己身上察觉的变化（可以和最初不同）：\n"+changes.map(x=>x.after).join("\n"):"";
}
export function personal(entries:Entry[],actor:PersonId,at:number,since=entries[0]?.at??at){
  type Pending=Concern&{at:number;id:string};
  const concerns=new Map<string,Pending[]>(),friends=new Map<PersonId,Friend&{day:number}>();
  const seed=openingMind[actor];
  for(const f of seed.friends)friends.set(f.peer,{...f,source_ids:[],day:Math.floor(since/DAY_MS)});
  for(const c of seed.concerns)concerns.set(c.remind,[{...c,id:"opening-"+actor+"-"+c.remind,at:since}]);
  const removed=new Set<string>();
  const changes=new Map<string,Revision>();
  const edited=new Map<string,number>();
  let version=1,lastReview=-1;
  for(const e of entries){
    if(e.actor!==actor||e.at>at)continue;
    const keep=(c:Concern)=>{
      concerns.delete(c.remind);
      if(c.text)concerns.set(c.remind,[{...c,id:e.id,at:e.at}]);
    };
    if(e.kind==="turn"&&e.result){
      if(e.cue.remind){concerns.delete(e.cue.remind);edited.set(e.cue.remind,e.at);}
      if(e.result.do.concern){
        edited.set(e.result.do.concern.remind,e.at);
        keep(e.result.do.concern);
      }
      if(e.result.do.action==="intend_invite"&&!e.ignored&&!concerns.has("chinatsu")){
        edited.set("chinatsu",e.at);
        keep({text:"碰到千夏时考虑问她明天午休要不要一起坐。",remind:"chinatsu"});
      }
    }else if(e.kind==="review"){
      lastReview=e.day;
      for(const f of e.value.friend_updates)friends.set(f.peer,{...f,day:e.day});
      for(const id of e.value.mood_and_concerns.drop_moods)removed.add(id);
      // A late nightly answer may only settle yesterday's choices. This also
      // protects a deliberate removal made this morning from reappearing.
      const later=(key:string)=>(edited.get(key)??-1)>=(e.day+1)*DAY_MS;
      for(const key of concerns.keys())if(!later(key))concerns.delete(key);
      // A review selects a set, not a sequence of edits. One trigger can surface
      // several distinct thoughts together without scheduling extra turns.
      for(const c of e.value.mood_and_concerns.keep_concerns){
        if(later(c.remind))continue;
        const group=concerns.get(c.remind);
        if(!group)keep(c);
        else if(!group.some(item=>item.text===c.text))group.push({...c,id:e.id,at:e.at});
      }
    }else if(e.kind==="growth"&&e.patch){
      if(e.patch.revises)changes.delete(e.patch.revises);
      changes.set(e.id,e.patch);version++;
    }
  }
  const visible=personaView(changes);
  const habits=habitsText([...visible.values()]);
  return {version,changes,visible,habits,removed,lastReview,friends,concerns:[...concerns.values()].flat().filter(c=>at-c.at<14*DAY_MS)};
}

export function moods(entries:Entry[],actor:PersonId,at:number,sources:Source[],since?:number){
  const {removed}=personal(entries,actor,at);
  const pool:{id:string;createdAt:number;layer:"top"|"background";feeling:string;about:string;intensity:Mood["intensity"]}[]=[];
  function add(id:string,createdAt:number,m:Omit<Mood,"delta">,persistent=false){
    if(removed.has(id)||createdAt>at)return;
    const end=m.intensity==="high"?(Math.floor(createdAt/DAY_MS)+1)*DAY_MS:createdAt+(m.intensity==="light"?2:6)*HOUR;
    if(at<end||persistent)pool.push({id,createdAt,layer:at<end?"top":"background",feeling:m.feeling,about:m.about,intensity:m.intensity});
  }
  if(actor==="lead"&&since===firstEvening)add("opening-phone",since,openingMood);
  for(const e of entries)if(e.actor===actor&&e.kind==="turn"&&e.result?.mood)add(e.id,e.at,e.result.mood);
  for(const s of sources){
    if(s.channel!=="lived"||s.kind!=="event"&&s.kind!=="appointment")continue;
    const feeling=witnessedEffect(s)?(s.tag==="unexpected"?"诧异":s.text.includes("下雨")?"有点意外":""):
      s.tag==="book-bought"?"有点高兴":s.tag==="lunch-missed"?"扑了个空":s.tag==="campus-incident"?"有点难堪":"";
    if(feeling)add(s.id,s.at,{feeling,about:s.text,intensity:"medium"},s.tag==="campus-incident"&&
      !sources.some(x=>x.at>=s.at&&x.kind==="event"&&x.channel==="lived"&&x.tag==="campus-safe"));
  }
  return pool.sort((a,b)=>a.createdAt-b.createdAt).slice(-3);
}

export function surroundings(r:View,life:LifeConfig,actor:PersonId){
  const p=lifeActor(r,actor),site=location(p),now=r.nowMs,env=lifeEnvironment(r);
  const nearby=site?castIds.filter(id=>id!==actor&&location(lifeActor(r,id))===site):[];
  const body=project(life,p,now);
  const band=(n:number)=>n<25?"很低":n<45?"偏低":n<72?"尚可":"充足";
  const weather=site?weatherAt(life,env,site):null;
  const action=p.active[0];
  const category=site?life.places[site]?.category:null;
  const extras=category==="school"?"校内，附近可能有同学":category==="shop"?"店里有旁人":undefined;
  const commitments=Object.values((r.getAttribute(STORY) as StoryState).active).flatMap(c=>{
    const a=c.slot;
    return a?.actors.includes(actor)?[{约定:life.actions[a.action]?.label,地点:life.places[a.place]?.label,时间:stamp(a.start),
      状态:a.absent?.includes(actor)?"自己打算不去，未通知对方":{soft:"已约好，还没出发",travel:"赴约中，未开始",actual:"已开始，未结束"}[a.stage]}]:[];
  });
  return {site,nearby,weather,public:!!extras||!!nearby.length,action,frame:{
    时间:stamp(now),星期:"日一二三四五六"[new Date(now).getUTCDay()],地点:site?life.places[site]?.label:"路上",
    天气:weather&&{rain:"下雨",clear:"晴",cloudy:"阴"}[weather],
    在场:nearby.map(id=>townCards[id].name),旁人:extras,
    手头:p.active.map(a=>({事情:life.actions[a.id]?.label,已过分钟:Math.floor((now-a.segmentStart+a.elapsed)/60000),
      去向:a.route?life.places[a.route.nodes.at(-1)!]?.label:undefined})),
    身体:{体力:band(body.attributes.energy!),饱腹:band(body.attributes.satiety!),水分:band(body.attributes.water!),舒适:band(body.derived.comfort)},
    随身:Object.entries(p.resources).filter(([,q])=>q>0).map(([key,q])=>[key==="cny"?"元":life.economy?.items[key]?.label??key,q]),
    约定:commitments,当地通知:site&&env.passages?.[site]?.closed&&env.passages[site].until>now?"临时关闭至"+stamp(env.passages[site].until):undefined,
  }};
}
