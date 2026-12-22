import type { SimulationContext } from "../../core/registry.ts";
import { placeName, purchaseOffer } from "./event-language.ts";
import type { Experience } from "./experiences.ts";
import { economy } from "./stock.ts";

export type CounterSlip={shop:string;item:string;paid:number};
const kinds=new Set(["life.stock","life.resource","life.action","story.fact"]);
type History=SimulationContext["historyBetween"];
type Till=ReturnType<History>;

function note(e:Till[number]|undefined,key:string,at:number){
  const p=e?.payload;
  if(e?.id===key&&e.kind==="note"&&e.atMs===at&&p&&typeof p==="object"&&!Array.isArray(p))return p;
}

// A single completed action is the end of a checkout. Never pair a debit
// with a delivery from a different tick, actor, shop or action.
function paidAt(events:Till,i:number,action:string,at:number,serial?:number){
  const id=purchaseOffer(action),offer=id&&economy.offers[id];
  const run=note(events[i],"life.action",at);
  if(!offer||run?.phase!=="complete"||run.actor!=="lead"||run.action!==action||
     !Number.isSafeInteger(run.serial)||serial!==undefined&&run.serial!==serial||run.place!==offer.place)return;
  const sale=note(events[i-3],"life.stock",at),debit=note(events[i-2],"life.resource",at),held=note(events[i-1],"life.resource",at);
  const paid=sale?.price;
  if(!sale||sale.id!==id||sale.source!=="sale"||sale.units!==-1||
     typeof paid!=="number"||!Number.isSafeInteger(paid)||paid<=0||
     debit?.actor!=="lead"||debit.source!=="purchase:"+id||debit.resource!==economy.currency||debit.delta!==-paid||
     held?.actor!=="lead"||held.source!==debit.source||held.resource!==offer.item||held.delta!==(offer.pack?.count??1))return;
  return paid;
}

// A slip belongs to a witnessed purchase, not a nearby shop visit or the
// current inventory. The checkout commits the sale, debit and item in order.
// Look up only that instant; never return a balance, stock level or batch.
export function counterSlip(history:History,row:Experience):CounterSlip|undefined{
  const {fact:f,action}=row;
  if(!row.line||!action||f.chain!==null||f.kind!=="objective"||!f.actors.includes("lead"))return;
  const id=purchaseOffer(action),offer=id&&economy.offers[id];
  const data=f.data as {action?:string;serial?:number}|null;
  if(!offer||f.place!==offer.place||data?.action!==action||!Number.isSafeInteger(data.serial))return;
  const shop=placeName(offer.place),item=offer.pack?.label??economy.items[offer.item]?.label;
  if(!shop||!item)return;
  const events=history(f.at,f.at,kinds);
  const witness=events.findIndex(e=>{
    const p=note(e,"story.fact",f.at);
    return p?.id===f.id&&p.tag===f.tag&&p.kind===f.kind&&p.chain===null;
  });
  for(let i=3;i<witness;i++){
    const paid=paidAt(events,i,action,f.at,data.serial);
    if(paid!==undefined)return {shop,item:row.label==="book-bought"?"推理小说":item,paid};
  }
}

// Keep only the most recent two of her own receipts for this exact item.
// Repetitions often have no new story headline. The first slip still has
// to be witnessed, and its page never acquires the price of a later visit.
type Paid={at:number;paid:number};
export function recentPayments(history:History,first:Experience,through:number){
  if(!first.action||first.fact.at>through)return;
  const anchor=counterSlip(history,first);
  if(!anchor)return;
  let previous:Paid|undefined,latest:Paid|undefined={at:first.fact.at,paid:anchor.paid};
  const later=through===first.fact.at?[]:history(first.fact.at+1,through,kinds);
  for(const [i,e] of later.entries()){
    if(e.atMs<=first.fact.at||e.atMs>through)continue;
    const run=note(e,"life.action",e.atMs);
    if(run?.actor!=="lead"||run.action!==first.action||run.phase!=="complete")continue;
    const paid=paidAt(later,i,first.action,e.atMs);
    // A gap cannot be filled by silently reaching further back.
    previous=latest;
    latest=paid===undefined?undefined:{at:e.atMs,paid};
  }
  if(latest)return {latest,previous};
}
