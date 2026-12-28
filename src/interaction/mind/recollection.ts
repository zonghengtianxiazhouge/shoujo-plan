import { DAY_MS } from "../../core/clock.ts";
import { townCards } from "../../content/town/cast.ts";
import { stamp,type Cue,type Entry,type PersonId,type Source } from "./types.ts";

// The authored names are not uniformly two characters long.
const names:Record<PersonId,string>={lead:"澪",chinatsu:"千夏",rina:"莉奈",shiori:"诗织"};
export const mentions=(text:string,who:PersonId)=>text.includes(names[who])||text.includes(townCards[who].name)||text.includes(who);
export const rememberedTime=(s:Source,at:number)=>s.faded?(at-s.at>60*DAY_MS?"很久以前":"前些日子"):stamp(s.at);

// The trigger and the actual frame refer to the same day/slot, not just
// the same scene tag. Only an encounter observed by the caller supplies peer.
export function memoryCard(e:Entry&{kind:"review"},index:number,peer?:PersonId):Source{
  const c=e.value.memory_cards[index]!;
  const friend=e.value.friend_updates.find(f=>f.peer===peer&&f.source_ids.some(key=>c.source_ids.includes(key)));
  const gist=c.gist??friend?.impression;
  return {id:e.id+"-"+index,at:e.at,kind:"card",channel:"personal",text:c.text,source_ids:c.source_ids,
    ...peer?{peer}:{},...c.site?{site:c.site}:{},...gist?{gist}:{},...c.important?{salient:true}:{},
    ...c.quote_id?{quote_id:c.quote_id}:{},...c.scene_tag?{trigger:c.scene_tag}:{}};
}

// Only recalls that became part of a completed turn count. Asking the view
// for another frame, retries, or replaying a day does not rehearse anything.
export function rehearsal(entries:Entry[],actor:PersonId,at:number){
  const touched=new Map<string,{count:number;last:number}>();
  for(const e of entries){
    if(e.kind!=="turn"||!e.result||e.actor!==actor||e.at>at)continue;
    for(const id of e.recalled??[]){
      const prev=touched.get(id);
      if(!prev||Math.floor(prev.last/DAY_MS)!==Math.floor(e.at/DAY_MS))
        touched.set(id,{count:(prev?.count??0)+1,last:e.at});
    }
  }
  return touched;
}

function impression(s:Source,roots:Map<string,Source>){
  const brief=s.gist??(s.quote_id?undefined:s.text);
  const quoted=s.source_ids?.some(id=>{
    const source=roots.get(id);
    if(!brief||source?.kind!=="speech")return false;
    // Only the ledger's speaker prefix is metadata. An internal colon is
    // part of the original line; a single shared character is not a quote.
    const line=source.channel==="player_claim"?source.text:source.text.slice(source.text.indexOf("：")+1);
    return brief===line||[...line].length>1&&brief.includes(line);
  });
  if(brief&&!quoted&&!/[“”「」『』"\n]|\d{1,4}[年月日:：/-]/u.test(brief))
    return [...brief].slice(0,100).join("");
  return (s.peer?"和"+townCards[s.peer].name+"有关的":"那时的")+"一些事，细节已经有些模糊了。";
}

// A view of one person's recollection. Deliberately separate from the
// objective ledger, current bookings, and the player's permanent archive.
// Rehearsal stretches retention of the impression, never restores a quote.
export function recallPool(sources:Source[],at:number,touched=new Map<string,{count:number;last:number}>()){
  const roots=new Map(sources.map(s=>[s.id,s]));
  const result:Source[]=[];
  for(const s of sources){
    // The archive keeps offline examples. They are neither personal speech
    // for the next prompt nor quotations she can look up or rehearse.
    if(s.example||s.at>at)continue;
    const days=(at-s.at)/DAY_MS;
    const detail=s.kind==="card"&&s.salient&&!s.quote_id?21:s.kind==="speech"||s.kind==="mind"?3:7;
    const oldQuote=s.source_ids?.some(id=>{
      const root=roots.get(id);
      return root?.kind==="speech"&&at-root.at>3*DAY_MS;
    });
    if(!s.faded&&!oldQuote&&days<=detail){result.push(s);continue;}
    if(s.faded){result.push(s);continue;}
    const visit=touched.get(s.id);
    if(s.kind!=="card"&&!s.salient&&!visit)continue;
    const strength=Math.min(6,visit?.count??0);
    const age=(at-Math.max(s.at,visit?.last??0))/DAY_MS;
    if(!s.salient&&age>14*(1+strength))continue;
    // A stale verbatim line cannot return as a summary via a different tool.
    const text=s.kind==="speech"?(s.peer?"和"+townCards[s.peer].name+"说过话。":"记得有过这么一段交谈。"):
      impression(s,roots);
    const voice=s.source_ids?.some(id=>roots.get(id)?.channel==="player_claim");
    result.push({id:s.id,at:s.at,kind:"card",channel:"personal",text,faded:true,
      ...s.source_ids?{source_ids:s.source_ids}:{},...voice?{voice:true}:{},
      ...s.peer?{peer:s.peer}:{},...s.site?{site:s.site}:{},...s.tag?{tag:s.tag}:{},...s.trigger?{trigger:s.trigger}:{},...s.salient?{salient:true}:{}});
  }
  return result;
}

type Context={peer?:PersonId|undefined;nearby:PersonId[];site:string|null;action?:string|undefined;weather?:string|null;voice:boolean;trigger?:string|undefined};
export function evokes(sources:Source[],at:number,touched:ReturnType<typeof rehearsal>,context:Context){
  const tags=new Set<string|null|undefined>([context.site,context.action,context.weather,...context.nearby]);
  if(context.action?.includes("read"))tags.add("novel");
  const claims=new Set(sources.filter(s=>s.channel==="player_claim").map(s=>s.id));
  let best:Source|undefined,score=-Infinity;
  for(const s of sources){
    if(s.kind!=="card"||s.at>at)continue;
    if(s.id===context.trigger)return s;
    const prior=touched.get(s.id);
    if(prior&&at-prior.last<DAY_MS)continue;
    const voice=context.voice&&(s.voice||s.source_ids?.some(id=>claims.has(id)));
    const first=context.voice&&s.tag==="first-voice"&&at-s.at>=3*DAY_MS;
    const trigger=s.trigger??s.tag;
    const direct=context.peer&&(s.peer===context.peer||trigger===context.peer);
    const nearby=s.peer&&context.nearby.includes(s.peer);
    const cue=trigger&&tags.has(trigger),place=s.site&&s.site===context.site;
    if(!(direct||nearby||cue||place||voice||first))continue;
    if(s.tag==="first-voice"&&!first)continue;
    const weight=(direct||voice?8:nearby?4:0)+(cue?5:0)+(place?2:0)+(first?3:0)+
      (s.salient?6:0)+Math.min(4,prior?.count??0)+3/(1+(at-s.at)/DAY_MS);
    if(weight>=score){score=weight;best=s;}
  }
  return best;
}

// Lightweight trigger for the minute scheduler. Only a card about a real
// encounter can prompt its owner to approach someone, never the other way
// around. A scene tag alone can awaken a private thought, not a meeting.
export function recollection(entries:Entry[],actor:PersonId,at:number,context:Context,allowSolo:boolean):Cue|undefined{
  const reviews=entries.filter(e=>e.actor===actor&&e.kind==="review"&&e.at<=at&&e.value.memory_cards.length);
  if(!reviews.length||!context.nearby.length&&!allowSolo)return;
  const used=new Set<string>(),met=new Set<PersonId>(),today=Math.floor(at/DAY_MS);
  let thought=false;
  const heard=new Map<string,PersonId>(),privateTurns=new Set<string>();
  for(const e of entries){
    if(e.at>at)continue;
    if(e.kind==="turn"&&e.actor===actor&&e.cue.scene!=="peer")privateTurns.add(e.id);
    if(e.kind==="turn"&&e.actor===actor&&e.cue.memory){
      used.add(e.cue.memory);
      if(e.cue.scene==="solo"&&Math.floor(e.at/DAY_MS)===today)thought=true;
    }
    if(e.kind!=="heard"||e.missed||e.actor!==actor&&!e.listeners.includes(actor))continue;
    const peer=e.actor===actor?e.peer:e.actor;
    if(Math.floor(e.at/DAY_MS)===today)met.add(peer);
    if(e.say)heard.set(e.id,peer);
  }
  const nearby=context.nearby.filter(id=>!met.has(id));
  const solo=allowSolo&&!thought;
  if(!nearby.length&&!solo)return;
  const options:Source[]=[];
  for(const e of reviews)if(e.kind==="review"){
    for(const [i,c] of e.value.memory_cards.entries()){
      const id=e.id+"-"+i;
      if(used.has(id))continue;
      const personal=actor==="lead"&&c.source_ids.some(x=>privateTurns.has(x)||/-(?:in|out|memo)$/.test(x));
      const peer=personal?undefined:c.source_ids.map(x=>heard.get(x)).find(p=>p&&nearby.includes(p));
      if(!peer&&(!solo||!c.scene_tag&&!c.site))continue;
      options.push(memoryCard(e,i,peer));
    }
  }
  if(!options.length)return;
  const touched=rehearsal(entries,actor,at);
  const pool=recallPool(options,at,touched);
  // Remembering something in the morning does not exhaust the opportunity
  // to ask a friend about it when the two first actually meet.
  const direct=evokes(pool.filter(s=>s.peer),at,new Map(),{...context,nearby});
  const memory=direct??(solo?evokes(pool,at,touched,{...context,nearby:[]}):undefined);
  if(!memory)return;
  const cue={actor,key:"recall-"+memory.id,memory:memory.id};
  if(memory.peer)return {...cue,scene:"peer",peer:memory.peer,reason:"遇到对方，想起之前的一件事。可以开口，也可以不提。"};
  return {...cue,scene:"solo",reason:"眼前的事勾起了回忆。"};
}
