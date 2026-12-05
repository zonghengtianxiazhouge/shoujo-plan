import { json, sameJson } from "../core/json.ts";
import type { HistoryEntry } from "../core/world.ts";
import type { LifeConfig } from "../life/types.ts";
import { localRevisionTags, localSocialPrefix } from "../story/runtime.ts";
import type { AppointmentRevision } from "../story/runtime.ts";
import type { NarrativeFact, Observation, StoryState } from "../story/types.ts";

export const memoryRevisionEdition="r4-memory-revision.v1";
export const memoryRevisionNote="r4.memory-revision";
const arranged="r3-social-arranged", withdrawn="r3-social-withdrawn";
const date=(at:number)=>new Date(at).toISOString().slice(0,16).replace("T"," ");

export type MemoryRevision=Readonly<{
  rules:typeof memoryRevisionEdition; branch:string; lineage:string; actor:string; at:number;
  root:string; previous:string; observation:string; change:"replacement"|"withdrawal";
}>;
type Appointment=Readonly<{from:NarrativeFact; root:NarrativeFact; place:string; start:number; action:string; actors:readonly string[]}>;
const chain=(s:StoryState,id:string)=>s.active[id]??s.archive[id];
const fact=(s:StoryState,id:string|null)=>id===null?undefined:s.facts[Number(id.slice(2))];
const booking=(s:StoryState,id:string)=>s.facts.find(f=>f.chain===id&&f.kind==="accept"&&
  (f.tag===arranged||f.tag===localRevisionTags.revised));

// The competing arrangements come from P3's actual acceptance and selected
// slot, not the proposal, a planned future event, or the currently active slot.
function appointment(s:StoryState,f:NarrativeFact):Appointment|undefined {
  if(!f.chain?.startsWith(localSocialPrefix)||f.kind!=="accept"||!f.place)return;
  const c=chain(s,f.chain);
  const offer=c&&s.definitions[c.definition+"@"+c.version]?.nodes.invite?.offer;
  if(!offer)return;
  const revision=f.tag===localRevisionTags.revised?(f.data as {revision?:AppointmentRevision}|null)?.revision:undefined;
  const root=revision?booking(s,revision.previous):f.tag===arranged?f:undefined;
  const selected=f.causes.map(r=>fact(s,r.id)).find(p=>p?.tag==="choice-presented"&&p.chain===f.chain);
  const start=(selected?.data as {proposedSlot?:number}|null|undefined)?.proposedSlot;
  if(!root||root.tag!==arranged||typeof start!=="number"||!Number.isSafeInteger(start)||start<f.at||
    revision&&revision.start!==start)return;
  return {from:f,root,place:f.place,start,action:offer.action,actors:offer.actors};
}

/** Only an observation addressed to this participant can revise her own
 * memory of a booking. A later relay is still a report and cannot do it. */
export function receivedMemoryRevision(s:StoryState,o:Observation,branch:string,lineage:string):MemoryRevision|undefined {
  if(o.channel!=="notified"||o.tag!==localRevisionTags.revised&&o.tag!==withdrawn)return;
  const f=fact(s,o.fact);
  if(!f||f.tag!==o.tag||f.chain!==o.chain||f.at!==o.at)return;
  const changed=o.tag===localRevisionTags.revised?appointment(s,f):undefined;
  const previous=changed?.root??(o.tag===withdrawn&&f.chain?booking(s,f.chain):undefined);
  const old=previous&&appointment(s,previous);
  if(!old||old.from.order>=f.order||!old.actors.includes(o.observer)||
    (changed?!changed.actors.includes(o.observer):f.kind!=="personal"||!f.actors.some(actor=>old.actors.includes(actor))))return;
  const prior=s.observations.find(row=>row.order<o.order&&row.observer===o.observer&&row.channel==="notified"&&
    row.fact===old.from.id&&row.tag===old.from.tag);
  if(!prior)return;
  return {rules:memoryRevisionEdition,branch,lineage,actor:o.observer,at:o.at,root:old.root.id,
    previous:prior.id,observation:o.id,change:changed?"replacement":"withdrawal"};
}

function describe(life:LifeConfig,actor:string,p:Appointment) {
  const peer=p.actors.find(id=>id!==actor);
  return [date(p.start),life.places[p.place]?.label,life.actors[peer??""]?.label,life.actions[p.action]?.label].filter(Boolean).join(" · ");
}
export function memoryAppointment(s:StoryState,life:LifeConfig,o:Observation,revision?:MemoryRevision) {
  const f=fact(s,o.fact);
  if(!f||f.tag!==o.tag||o.channel!=="notified")return;
  const current=appointment(s,f);
  if(revision) {
    const previous=s.observations[Number(revision.previous.slice(2))];
    const earlier=previous&&fact(s,previous.fact), old=earlier&&appointment(s,earlier);
    if(!old||revision.change==="replacement"&&!current)return;
    const text="当时收到的约定："+describe(life,o.observer,old)+"。后来本人收到通知："+(current?
      "改成"+describe(life,o.observer,current)+"。原约不再有效。":"这次约定已撤回，原约不再有效。");
    return {root:old.root,text,place:current?.place??old.place,change:revision.change};
  }
  if(current&&current.actors.includes(o.observer))
    return {root:current.root,text:"当时收到的约定："+describe(life,o.observer,current)+"。这只是当时所知的安排，不是已完成的事。",
      place:current.place,change:null};
}

/** Admission reconstructs every correction independently of this note list.
 * Both a fabricated correction and an omitted real one fail closed. */
export function verifyMemoryRevisions(story:StoryState,journal:readonly HistoryEntry[],lineage:string,branchInput:string) {
  const fail=():never=>{throw Error("记忆更正缺少对应的本人通知、原约或分支凭据");};
  const receipts=new Map<string,MemoryRevision>();
  const expected=new Map<string,Observation[]>();
  for(const o of story.observations)if(receivedMemoryRevision(story,o,lineage,lineage)) {
    const rows=expected.get(o.fact!)??[];
    rows.push(o);expected.set(o.fact!,rows);
  }
  let branch=lineage;
  for(const entry of journal) {
    if(entry.kind==="behavior"&&entry.id===branchInput)branch=String(entry.payload);
    if(entry.kind!=="note")continue;
    if(entry.id==="story.fact") {
      const id=(entry.payload as {id?:string})?.id, targets=id&&expected.get(id);
      if(targets) {
        for(const o of targets) {
          if(entry.atMs!==o.at||receipts.has(o.id))fail();
          receipts.set(o.id,receivedMemoryRevision(story,o,branch,lineage)!);
        }
        expected.delete(id!);
      }
    } else if(entry.id===memoryRevisionNote) {
      const report=entry.payload as MemoryRevision|null;
      const data=report&&receipts.get(report.observation);
      if(!data||data.at!==entry.atMs||!sameJson(json(data),entry.payload))fail();
      receipts.delete(data!.observation);
    }
  }
  if(expected.size||receipts.size)fail();
}
