import type { Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { HistoryEntry } from "../core/world.ts";
import { COMMIT } from "../divine/protocol.ts";
import { economy } from "../content/town/stock.ts";
import type { Experience } from "../content/town/experiences.ts";

// A keepsake for the player. Nothing here becomes a character's observation,
// a payment, an acknowledgement or a forecast of what she will do.
export type Keepsake={at:number;item:string};
export type Parcel=Keepsake&{quantity:number;uses:{id:string;at:number;title:string;leaf:string}[]};
type History=SimulationContext["historyBetween"];
const movements=new Set(["life.resource",COMMIT]),actions=new Set(["life.action"]);
const object=(x:Json|undefined):x is Record<string,Json>=>!!x&&typeof x==="object"&&!Array.isArray(x);

function offered(e:HistoryEntry|undefined){
  const p=e?.payload;
  if(e?.id!==COMMIT||e.kind!=="behavior"||!object(p)||!object(p.plan)||
    p.source!=="direct"&&p.source!=="wish")return;
  const ops=p.plan.operations;
  if(!Array.isArray(ops)||ops.length!==1)return;
  const op=ops[0];
  if(object(op)&&op.op==="gift"&&op.actor==="lead"&&typeof op.key==="string"&&Object.hasOwn(economy.items,op.key))
    return {key:op.key,quantity:op.quantity,at:e.atMs};
}

export function keepsakes(history:History,entries:HistoryEntry[],now:number,parcels:Parcel[]){
  const first=entries.find(offered);
  if(!first)return;
  const stock=new Map<string,{left:number;gift:Parcel}>();
  const used=new Map<string,Parcel|null>();
  const rows=history(first.atMs,now,movements);
  for(const [i,e] of rows.entries()){
    const p=e.payload;
    if(e.kind!=="note"||e.id!=="life.resource"||!object(p)||p.actor!=="lead"||typeof p.resource!=="string")continue;
    const key=p.resource,holding=stock.get(key);
    stock.delete(key);
    if(typeof p.delta!=="number"||!Number.isSafeInteger(p.delta)||!p.delta)continue;
    if(p.delta>0){
      // The balance must have been empty. Any other incoming lot, including
      // another gift in the same tick, makes the attribution ambiguous.
      const grant=p.source==="divine-resource"&&offered(rows[i+1]);
      if(grant&&grant.at===e.atMs&&grant.key===key&&grant.quantity===p.delta){
        // I know what I left, even if it was mixed in with other supplies.
        // I don't know which one she used unless it was the only lot.
        const gift:Parcel={at:e.atMs,item:economy.items[key]!.label,quantity:p.delta,uses:[]};
        parcels.push(gift);
        if(p.balance===p.delta)stock.set(key,{left:p.delta,gift});
      }
      continue;
    }
    if(!holding||holding.left+p.delta!==p.balance||holding.left+p.delta<0)continue;
    holding.left+=p.delta;
    if(holding.left)stock.set(key,holding);
    // Expiration, storage and transfers also reduce inventory. Only an
    // action phase spends the item on the experience in question.
    const action=typeof p.source==="string"&&/^(.+):phase-[1-9]\d*$/.exec(p.source)?.[1];
    if(!action)continue;
    const id=e.atMs+"/"+action;
    used.set(id,used.has(id)?null:holding.gift);
  }
  return ({fact:f,action,line}:Experience)=>{
    if(!line||!action||f.kind!=="objective"||f.chain!==null||!f.actors.includes("lead"))return;
    const gift=used.get(f.at+"/"+action);
    if(!gift||!object(f.data)||f.data.action!==action||!Number.isSafeInteger(f.data.serial))return;
    const matches=history(f.at,f.at,actions).filter(e=>e.kind==="note"&&object(e.payload)&&
      e.payload.actor==="lead"&&e.payload.action===action&&e.payload.phase==="complete");
    const run=matches[0]?.payload;
    if(matches.length===1&&object(run)&&run.serial===f.data.serial&&run.place===f.place)return gift;
  };
}
