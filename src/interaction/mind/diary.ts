import type { RestoreJournal } from "../../core/restore-journal.ts";
import { DAY_MS } from "../../core/clock.ts";
import type { Json } from "../../core/json.ts";
import type { SimulationRegistry } from "../../core/registry.ts";
import { row } from "../../story/schema.ts";
import type { Reader } from "../school-days.ts";
import { WORK,stateOf } from "../state.ts";
import type { InteractionState } from "../types.ts";
import { check,words } from "./protocol.ts";
import { MODE,live } from "./types.ts";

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

function read(raw:Json,s:InteractionState,at:number,prior:Map<number,Receipt>,settled?:Set<string>){
  const v=row(raw,"timeline day text","补写日记"),day=v.day;
  check(v.timeline===s.timeline&&typeof day==="number"&&Number.isSafeInteger(day));
  const id="d-lead-"+day,page=s.pages[id],end=(day+1)*DAY_MS;
  check(page?.actor==="lead"&&page.day===day&&end<=at&&s.jobs[id]?.created===end);
  if(v.text===undefined){
    check(at<end+DAY_MS&&!prior.has(day));
    check(settled?!settled.has(id):!page.result&&s.jobs[id]?.status==="ready");
  }else{
    check(prior.has(day)&&!prior.get(day)?.text&&page.result?.mode==="mock");
    check(!settled||settled.has(id));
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
  if(!history.has(DIARY))return;
  const receipts=new Map<number,Receipt>(),settled=new Set<string>();
  let online=false;
  for(const [,h] of history.entries(MODE,WORK,DIARY)){
    if(h.id===MODE)online=h.kind==="behavior"&&h.payload===true;
    if(h.kind==="behavior"&&h.id===WORK){
      const w=h.payload as {op:string;task:string;id:string;mode:string;timeline:string};
      if(w.op==="result"&&w.task==="daily"&&w.mode==="mock"&&w.timeline===s.timeline)settled.add(w.id);
    }
    if(h.id===DIARY){
      check(h.kind==="behavior"&&online);
      const receipt=read(h.payload,s,h.atMs,receipts,settled);
      receipts.set(receipt.day,receipt);
    }
  }
}
