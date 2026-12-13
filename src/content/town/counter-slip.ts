import type { SimulationContext } from "../../core/registry.ts";
import { placeName, purchaseOffer } from "./event-language.ts";
import type { Experience } from "./experiences.ts";
import { economy } from "./stock.ts";

export type CounterSlip={shop:string;item:string;paid:number};
const kinds=new Set(["life.stock","life.resource","life.action","story.fact"]);

// A slip belongs to a witnessed purchase, not a nearby shop visit or the
// current inventory. The checkout commits the sale, debit and item in order.
// Look up only that instant; never return a balance, stock level or batch.
export function counterSlip(history:SimulationContext["historyBetween"],row:Experience):CounterSlip|undefined{
  const {fact:f,action}=row;
  if(!row.line||!action||f.chain!==null||f.kind!=="objective"||!f.actors.includes("lead"))return;
  const id=purchaseOffer(action),offer=id&&economy.offers[id];
  const data=f.data as {action?:string;serial?:number}|null;
  if(!offer||f.place!==offer.place||data?.action!==action||!Number.isSafeInteger(data.serial))return;
  const shop=placeName(offer.place),item=economy.items[offer.item]?.label;
  if(!shop||!item)return;
  const events=history(f.at,f.at,kinds);
  function note(i:number,key:string){
    const e=events[i],p=e?.payload;
    if(e?.id===key&&e.kind==="note"&&e.atMs===f.at&&p&&typeof p==="object"&&!Array.isArray(p))return p;
  }
  const witness=events.findIndex((_,i)=>{
    const p=note(i,"story.fact");
    return p?.id===f.id&&p.tag===f.tag&&p.kind===f.kind&&p.chain===null;
  });
  for(let i=3;i<witness;i++){
    const run=note(i,"life.action");
    if(run?.phase!=="complete"||run.actor!=="lead"||run.action!==action||
       run.serial!==data.serial||run.place!==offer.place)continue;
    const sale=note(i-3,"life.stock"),debit=note(i-2,"life.resource"),held=note(i-1,"life.resource");
    const paid=sale?.price;
    if(!sale||sale.id!==id||sale.source!=="sale"||sale.units!==-1||
       typeof paid!=="number"||!Number.isSafeInteger(paid)||paid<=0||
       debit?.actor!=="lead"||debit.source!=="purchase:"+id||debit.resource!==economy.currency||debit.delta!==-paid||
       held?.actor!=="lead"||held.source!==debit.source||held.resource!==offer.item||held.delta!==1)return;
    return {shop,item:row.label==="book-bought"?"推理小说":item,paid};
  }
}
