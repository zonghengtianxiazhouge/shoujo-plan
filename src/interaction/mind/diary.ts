import type { RestoreJournal } from "../../core/restore-journal.ts";
import { DAY_MS } from "../../core/clock.ts";
import { sameJson,type Json } from "../../core/json.ts";
import { diary } from "../../model/language.ts";
import type { SimulationRegistry } from "../../core/registry.ts";
import { row } from "../../story/schema.ts";
import type { Reader } from "../school-days.ts";
import { WORK,stateOf } from "../state.ts";
import { newJob,type InteractionState,type Job } from "../types.ts";
import { check,words } from "./protocol.ts";
import { MODE,NOTE,live,type Entry } from "./types.ts";

// The first receipt marks a failed online review. The only possible second
// receipt is a reading copy, never a second night of memory or growth.
export const DIARY="mind.v1.diary";
type Receipt={timeline:string;day:number;text?:string};
export function diarySupplements(r:Reader) {
  const pages=new Map<number,Receipt>();
  for(const h of r.historyBetween(0,r.nowMs,new Set([DIARY]))){
    const receipt=h.payload as Receipt;
    pages.set(receipt.day,receipt);
  }
  return pages;
}

function read(raw:Json,s:InteractionState,at:number,prior:Map<number,Receipt>,replay?:Record<string,Job>){
  const v=row(raw,"timeline day text","补写日记"),day=v.day;
  check(v.timeline===s.timeline&&typeof day==="number"&&Number.isSafeInteger(day));
  const id="d-lead-"+day,page=s.pages[id],end=(day+1)*DAY_MS;
  check(page?.actor==="lead"&&page.day===day&&end<=at&&s.jobs[id]?.created===end);
  if(v.text===undefined){
    check(at<end+DAY_MS&&!prior.has(day));
    check(replay?replay[id]?.status==="ready":!page.result&&s.jobs[id]?.status==="ready");
  }else{
    check(prior.has(day)&&!prior.get(day)?.text&&page.result?.mode==="mock");
    check((replay??s.jobs)[id]?.status==="done");
    check(v.text===words(v.text,1600));
  }
  return v as Receipt;
}

export function registerDiary(reg:SimulationRegistry){
  reg.registerBehavior({id:DIARY,run(ctx,raw){
    check(live(ctx));
    read(raw,stateOf(ctx),ctx.nowMs,diarySupplements(ctx));
  }});
}

export function verifyDiary(history:RestoreJournal,s:InteractionState){
  if(!Object.keys(s.pages).length&&!history.has(DIARY)&&!history.has(NOTE))return;
  const receipts=new Map<number,Receipt>(),jobs:Record<string,Job>=Object.create(null);
  for(const [id,p] of Object.entries(s.pages))jobs[id]=newJob(id,id,p.actor,"daily",(p.day+1)*DAY_MS,null);
  let online=false;
  for(const [,h] of history.entries(MODE,WORK,NOTE,DIARY)){
    if(h.id===MODE)online=h.kind==="behavior"&&h.payload===true;
    if(h.id===DIARY){
      check(h.kind==="behavior"&&online);
      const receipt=read(h.payload,s,h.atMs,receipts,jobs);
      receipts.set(receipt.day,receipt);
    }
    if(h.id===NOTE){
      const e=h.payload as Entry;
      if(e.kind!=="review")continue;
      const id="d-"+e.actor+"-"+e.day,j=jobs[id];
      check(j?.status==="ready"&&j.created<=h.atMs&&h.atMs<j.created+DAY_MS);
      check(sameJson(s.pages[id]?.result,{diary:e.value.diary,mode:"model",refs:[],summaries:[]}));
      j.attempt++;
      j.status="done";
    }
    if(h.kind!=="behavior"||h.id!==WORK)continue;
    const w=h.payload;
    if(!w||typeof w!=="object"||Array.isArray(w)||w.timeline!==s.timeline||w.task!=="daily"||typeof w.id!=="string")continue;
    const j=jobs[w.id];
    // A late response can share the winning attempt number. Only the first
    // result after the matching claim is evidence for the immutable page.
    if(!j||h.atMs<j.created||j.attempt!==w.attempt||j.status==="done")continue;
    if(w.op==="claim"&&j.status==="ready"){
      check(Array.isArray(w.refs)&&w.refs.every(r=>typeof r==="string")&&new Set(w.refs).size===w.refs.length);
      j.refs=w.refs as string[];
      j.attempt++;
      j.status="running";
    }else if(w.op==="fail"&&j.status==="running"){
      check(w.error==="interrupted"||w.error==="unavailable"||w.error==="timeout"||w.error==="invalid");
      j.status="failed";
      j.error=w.error;
    }else if(w.op==="retry"&&j.status==="failed"){
      j.status="ready";
      j.error=null;
    }else if(w.op==="result"&&j.status==="running"){
      check(w.mode==="mock"&&w.value!==undefined);
      const value=diary(w.value,j.refs);
      check(!value.summaries.length&&sameJson(s.pages[j.id]?.result,{...value,mode:"mock"}));
      j.status="done";
    }
  }
  for(const j of Object.values(jobs))check(sameJson(j,s.jobs[j.id]));
}
