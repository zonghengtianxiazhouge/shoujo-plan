import type { SimulationContext } from "../core/registry.ts";
import type { HistoryEntry } from "../core/world.ts";
import { dayNumber } from "./calendar.ts";
import { weekDay } from "./places.ts";
import { MINUTE } from "./types.ts";
import type { Economy, LifeConfig, Lot, Maker, Person, Stock } from "./types.ts";

export const MARKET = "life.market";
const qty = (lots: Lot[] = []) => lots.reduce((n, lot) => n + lot.units, 0);
const fresh = (lots: Lot[] = [], at: number) => lots.filter(lot => lot.until === null || lot.until > at);
export const freshUntil = (shelf: number | undefined, at: number) => shelf === undefined ? null : at + shelf * MINUTE;
const add = (rows: Lot[], units: number, until: number | null,maker?:Maker) => {
  const lot = rows.find(row => row.until === until&&row.maker?.actor===maker?.actor&&row.maker?.serial===maker?.serial);
  if (lot) lot.units += units;
  else rows.push({units,until,...(maker?{maker}:{})});
  rows.sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity));
};
function take(rows: Lot[], units: number): Lot[] {
  const moved: Lot[] = [];
  while (units > 0) {
    const lot = rows[0]!;
    const amount = Math.min(units, lot.units);
    moved.push({...lot,units:amount});
    units -= amount;
    lot.units -= amount;
    if (!lot.units) rows.shift();
  }
  return moved;
}

export function adjustSupply(config: Economy | undefined, person: Person, key: string, change: number,
  at: number, until?: number | null,maker?:Maker):Lot[]|undefined {
  const item = config?.items[key];
  if (!change || item?.shelfMinutes === undefined) return;
  const rows = person.supplies!.held[key] ??= [];
  if (change < 0)return take(rows,-change);
  const expires=until??freshUntil(item.shelfMinutes,at);
  add(rows,change,expires,maker);
  return [{units:change,until:expires,...(maker?{maker}:{})}];
}

export function provision(config: Economy, person: Person, at: number) {
  for (const [key, count] of Object.entries(person.resources)) adjustSupply(config, person, key, count, at);
}

export function expireSupplies(person: Person, at: number, note: (item: string, units: number, balance: number, lots:Lot[]) => void) {
  if (!person.supplies) return;
  for (const [item, rows] of Object.entries(person.supplies.held)) {
    const keep = fresh(rows, at), lost = qty(rows) - qty(keep);
    person.supplies.held[item] = keep;
    if (lost) {
      person.resources[item] = (person.resources[item] ?? 0) - lost;
      note(item,-lost,person.resources[item]!,rows.filter(lot=>lot.until!==null&&lot.until<=at));
    }
  }
  for (const [item, rows] of Object.entries(person.supplies.stored)) {
    const keep = fresh(rows, at), lost = qty(rows) - qty(keep);
    person.supplies.stored[item] = keep;
    if(lost)note(item,-lost,qty(keep),rows.filter(lot=>lot.until!==null&&lot.until<=at));
  }
}

export function nextExpiry(person: Person) {
  return person.supplies ? Math.min(Infinity, ...[person.supplies.held, person.supplies.stored]
    .flatMap(table => Object.values(table).flatMap(rows => rows.map(lot => lot.until ?? Infinity)))) : Infinity;
}

export function moveItem(config: Economy, person: Person, item: string, units: number,
  direction: "store" | "retrieve") {
  const { held, stored } = person.supplies!;
  const stores = stored[item] ??= [];
  const perishable = config.items[item]!.shelfMinutes !== undefined;
  const rows = perishable ? held[item] ??= [] : [];
  const moved:Lot[]=direction==="store"?(perishable?take(rows,units):[{units,until:null}]):take(stores,units);
  if(direction==="store")for(const lot of moved)add(stores,lot.units,lot.until,lot.maker);
  else if(perishable)for(const lot of moved)add(rows,lot.units,lot.until,lot.maker);
  person.resources[item] = (person.resources[item] ?? 0) + (direction === "store" ? -units : units);
  return moved;
}
export const storedUnits = (person: Person, item: string) => qty(person.supplies?.stored[item]);

export function transferItem(config: Economy, from: Person, to: Person, key: string, units: number) {
  let lots:Lot[]|undefined;
  if (config.items[key]?.shelfMinutes !== undefined) {
    lots=take(from.supplies!.held[key]!,units);
    const received = to.supplies!.held[key] ??= [];
    for(const lot of lots)add(received,lot.units,lot.until,lot.maker);
  }
  from.resources[key] = (from.resources[key] ?? 0) - units;
  to.resources[key] = (to.resources[key] ?? 0) + units;
  return lots;
}

export function marketDelivery(config: Economy, ctx: SimulationContext, edition?:string) {
  const stock = ctx.getAttribute(MARKET) as Stock;
  for (const [id, offer] of Object.entries(config.offers)) {
    if(offer.pack&&offer.pack.edition!==edition)continue;
    const rows = fresh(stock[id], ctx.nowMs);
    const spoiled = qty(stock[id]) - qty(rows);
    if (spoiled) ctx.note("life.stock", { id, units:-spoiled, balance:qty(rows), source:"expired" });
    if(offer.freshDaily&&rows.length){
      ctx.note("life.stock",{id,units:-qty(rows),balance:0,source:"withdrawn"});
      rows.length=0;
    }
    const units = Math.min(offer.delivery, offer.target - qty(rows));
    if (units > 0) {
      add(rows, units, freshUntil(offer.shelfMinutes ?? config.items[offer.item]!.shelfMinutes, ctx.nowMs));
      ctx.note("life.stock", { id, units, balance: qty(rows), source: "delivery" });
    }
    stock[id] = rows;
  }
  ctx.setAttribute(MARKET, stock);
}

export function quote(config: Economy, stock: Stock, id: string, at: number) {
  const offer = config.offers[id]!;
  const rows = fresh(stock[id], at);
  if (!rows.length) return null;
  const until = rows[0]!.until;
  const discount = until !== null && offer.markdown && until - at <= offer.markdown.within * MINUTE ? offer.markdown.price : offer.price;
  const promo = offer.promo?.days.includes(weekDay(dayNumber(at))) ? offer.promo.price : offer.price;
  return { id, item: offer.item, price: Math.min(discount, promo), units: qty(rows), until };
}

export function takeFromMarket(config: Economy, ctx: SimulationContext, id: string, price: number) {
  const stock = ctx.getAttribute(MARKET) as Stock;
  const purchase = quote(config, stock, id, ctx.nowMs);
  if (!purchase || purchase.price !== price) throw new Error("成交价或商品库存已变化");
  const rows = fresh(stock[id], ctx.nowMs);
  const spoiled = qty(stock[id]) - qty(rows);
  if (spoiled) ctx.note("life.stock", { id, units:-spoiled, balance:qty(rows), source:"expired" });
  take(rows, 1);
  stock[id] = rows;
  ctx.setAttribute(MARKET, stock);
  ctx.note("life.stock", { id, units: -1, balance: qty(rows), source: "sale", price });
  return purchase;
}

function validMaker(maker:Maker,actors:LifeConfig["actors"]):boolean {
  return !!maker&&typeof maker==="object"&&typeof maker.actor==="string"&&Object.hasOwn(actors,maker.actor)&&
    Number.isSafeInteger(maker.serial)&&maker.serial>=0;
}

export function validStock(value: unknown, keys: object, provenance?:Pick<LifeConfig,"supplyProvenance"|"actors">): value is Stock {
  return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.entries(value).every(([id,rows])=>{
    if(!Object.hasOwn(keys,id)||!Array.isArray(rows))return false;
    const traced=provenance?.supplyProvenance&&Object.hasOwn(provenance.supplyProvenance,id), seen=new Set<string>();
    return rows.every((lot:Lot,i)=>{
      if(!lot||typeof lot!=="object"||!Number.isSafeInteger(lot.units)||lot.units<1||
        !(lot.until===null||Number.isSafeInteger(lot.until)&&lot.until>=0))return false;
      if(lot.maker!==undefined&&(!traced||!validMaker(lot.maker,provenance!.actors)))return false;
      const earlier=i===0?-Infinity:rows[i-1]!.until??Infinity, now=lot.until??Infinity;
      if(earlier>now||earlier===now&&!traced)return false;
      if(traced){
        const key=JSON.stringify([lot.until,lot.maker?.actor,lot.maker?.serial]);
        if(seen.has(key))return false;
        seen.add(key);
      }
      return true;
    });
  });
}
export const stockUnits = qty;

/** Validate the provenance added by the experimental rules, not old saves or
 * an inferred inventory history. Stock changes still use the normal economy. */
export function assertSupplyOrigins(life:LifeConfig,journal:readonly HistoryEntry[],read:(actor:string)=>Person) {
  const items=life.supplyProvenance;
  if(!items)return;
  const invalid=()=>new Error("成品批次与原制作、流转或现存库存不符");
  type Receipt={actor:string;resource:string;source:string;delta:number;action?:string;serial?:number;lots:Lot[]};
  const ownerKey=(owner:string,item:string,lot:Lot)=>JSON.stringify([owner,item,lot.until,lot.maker!.actor,lot.maker!.serial]);
  const runKey=(actor:string,serial:number,action:string)=>JSON.stringify([actor,serial,action]);
  const producers=new Set(Object.values(items).flat()), opened=new Set<string>(), issued=new Set<string>();
  const held=new Map<string,number>(), gifts=new Set<string>();
  for(const row of journal){
    if(row.kind!=="note")continue;
    if(row.id==="life.action"){
      const f=row.payload as {actor:string;serial:number;action:string;phase:string};
      if(!producers.has(f.action))continue;
      const key=runKey(f.actor,f.serial,f.action);
      if(f.phase==="start")opened.add(key);
      if(f.phase==="complete"||f.phase==="fail"||f.phase==="abandon")opened.delete(key);
    }else if(row.id==="life.resource"){
      const r=row.payload as Receipt;
      if(!Object.hasOwn(items,r.resource))continue;
      if(!Object.hasOwn(life.actors,r.actor)||typeof r.source!=="string"||!Number.isSafeInteger(r.delta)||!r.delta||
        !validStock({[r.resource]:r.lots},items,life)||qty(r.lots)!==Math.abs(r.delta))throw invalid();
      const creating=r.delta>0&&r.action&&items[r.resource]!.includes(r.action)&&r.source.startsWith(r.action+":phase-");
      const transfer=r.source.startsWith("store:")||r.source.startsWith("retrieve:");
      const gift=r.source.startsWith("gift:");
      if(gift){
        const [,from,to]=r.source.split(":");
        const key=JSON.stringify([row.atMs,r.source,r.resource,r.lots]);
        if(from===to||!from||!to||!Object.hasOwn(life.actors,from)||!Object.hasOwn(life.actors,to)||Math.abs(r.delta)!==1||
          r.actor!==(r.delta<0?from:to)||(r.delta<0?gifts.has(key):!gifts.delete(key)))throw invalid();
        if(r.delta<0)gifts.add(key);
      }
      if(creating&&(r.lots.length!==1||!r.lots[0]!.maker))throw invalid();
      for(const lot of r.lots){
        if(!lot.maker)continue;
        const key=ownerKey(r.actor,r.resource,lot), previous=held.get(key)??0;
        if(creating){
          const phase=life.actions[r.action!]!.phases?.[Number(r.source.split(":phase-")[1])-1];
          const birthKey=JSON.stringify([r.actor,r.serial,r.resource]);
          if(r.actor!==lot.maker.actor||r.serial!==lot.maker.serial||!opened.has(runKey(r.actor,lot.maker.serial,r.action!))||
            issued.has(birthKey)||phase?.at!==1||(phase.resources?.[r.resource]??0)<r.delta||
            lot.until!==freshUntil(life.economy!.items[r.resource]!.shelfMinutes,row.atMs))throw invalid();
          issued.add(birthKey);
        }else if(r.delta>0&&!gift&&!transfer)throw invalid();
        if(transfer){if(previous<lot.units)throw invalid();continue;}
        const next=previous+Math.sign(r.delta)*lot.units;
        if(next<0)throw invalid();
        if(next)held.set(key,next);else held.delete(key);
      }
    }
  }
  for(const actor of Object.keys(life.actors)){
    const supplies=read(actor).supplies!;
    for(const item of Object.keys(items))for(const lot of [...(supplies.held[item]??[]),...(supplies.stored[item]??[])]){
      if(!lot.maker)continue;
      const key=ownerKey(actor,item,lot), left=(held.get(key)??0)-lot.units;
      if(left<0)throw invalid();
      if(left)held.set(key,left);else held.delete(key);
    }
  }
  if(held.size||gifts.size)throw invalid();
}

export function validateEconomy(life: LifeConfig) {
  const config = life.economy!;
  if (!Object.hasOwn(life.inventoryCaps, config.currency)) throw new Error("货币未登记");
  for (const [id, item] of Object.entries(config.items)) if (!life.inventoryCaps[id] || id === config.currency ||
    item.shelfMinutes !== undefined && (!Number.isSafeInteger(item.shelfMinutes) || item.shelfMinutes <= 0)) throw new Error(`物品配置无效：${id}`);
  for (const [id, offer] of Object.entries(config.offers)) if (!life.places[offer.place] || !config.items[offer.item] ||
    offer.pack&&(!offer.pack.label||offer.pack.edition!==life.network?.edition||offer.pack.count>life.inventoryCaps[offer.item]!)||
    ![offer.target, offer.delivery, offer.price,offer.pack?.count??1, ...(offer.markdown ? [offer.markdown.within, offer.markdown.price] : []),
      ...(offer.promo ? [offer.promo.price] : [])].every(v => Number.isSafeInteger(v) && v > 0)) throw new Error(`商品配置无效：${id}`);
  for (const [id, action] of Object.entries(life.actions)) if (action.purchase &&
      (config.offers[action.purchase]?.place !== action.place || action.interrupt !== false || action.phases?.some(p => p.resources)) ||
      action.transfer && !config.items[action.transfer.item]) throw new Error(`物品行为配置无效：${id}`);
  for(const [item,producers] of Object.entries(life.supplyProvenance??{})){
    if(config.items[item]?.shelfMinutes===undefined||!producers.length||new Set(producers).size!==producers.length||producers.some(id=>{
      const producing=life.actions[id]?.phases?.filter(p=>(p.resources?.[item]??0)>0);
      return producing?.length!==1||producing[0]!.at!==1;
    }))throw Error(`只能追溯已登记的易腐成品及实际制成阶段：${item}`);
  }
}
