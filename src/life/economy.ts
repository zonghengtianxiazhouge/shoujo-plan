import { DAY_MS } from "../core/clock.ts";
import type { SimulationContext } from "../core/registry.ts";
import { dayNumber } from "./calendar.ts";
import { weekDay } from "./places.ts";
import { MINUTE } from "./types.ts";
import type { Economy, LifeConfig, Lot, Person, Stock } from "./types.ts";

export const MARKET = "life.market";
const qty = (lots: Lot[] = []) => lots.reduce((n, lot) => n + lot.units, 0);
const fresh = (lots: Lot[] = [], at: number) => lots.filter(lot => lot.until === null || lot.until > at);
export const freshUntil = (shelf: number | undefined, at: number) => shelf === undefined ? null : at + shelf * MINUTE;
const add = (rows: Lot[], units: number, until: number | null) => {
  const lot = rows.find(row => row.until === until);
  if (lot) lot.units += units;
  else rows.push({ units, until });
  rows.sort((a, b) => (a.until ?? Infinity) - (b.until ?? Infinity));
};
function take(rows: Lot[], units: number): Lot[] {
  const moved: Lot[] = [];
  while (units > 0) {
    const lot = rows[0]!;
    const amount = Math.min(units, lot.units);
    moved.push({ units: amount, until: lot.until });
    units -= amount;
    lot.units -= amount;
    if (!lot.units) rows.shift();
  }
  return moved;
}

export function adjustSupply(config: Economy | undefined, person: Person, key: string, change: number,
  at: number, until?: number | null) {
  const item = config?.items[key];
  if (!change || item?.shelfMinutes === undefined) return;
  const rows = person.supplies!.held[key] ??= [];
  if (change > 0) add(rows, change, until ?? freshUntil(item.shelfMinutes, at));
  else take(rows, -change);
}

export function provision(config: Economy, person: Person, at: number) {
  for (const [key, count] of Object.entries(person.resources)) adjustSupply(config, person, key, count, at);
}

export function expireSupplies(person: Person, at: number, note: (item: string, units: number, balance: number) => void) {
  if (!person.supplies) return;
  for (const [item, rows] of Object.entries(person.supplies.held)) {
    const keep = fresh(rows, at), lost = qty(rows) - qty(keep);
    person.supplies.held[item] = keep;
    if (lost) {
      person.resources[item] = (person.resources[item] ?? 0) - lost;
      note(item, -lost, person.resources[item]!);
    }
  }
  for (const [item, rows] of Object.entries(person.supplies.stored)) {
    const keep = fresh(rows, at), lost = qty(rows) - qty(keep);
    person.supplies.stored[item] = keep;
    if (lost) note(item, -lost, qty(keep));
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
  if (direction === "store") {
    for (const lot of perishable ? take(rows, units) : [{ units, until: null }]) add(stores, lot.units, lot.until);
  } else for (const lot of take(stores, units)) if (perishable) add(rows, lot.units, lot.until);
  person.resources[item] = (person.resources[item] ?? 0) + (direction === "store" ? -units : units);
}
export const storedUnits = (person: Person, item: string) => qty(person.supplies?.stored[item]);

export function transferItem(config: Economy, from: Person, to: Person, key: string, units: number) {
  if (config.items[key]?.shelfMinutes !== undefined) {
    const lots = take(from.supplies!.held[key]!, units);
    const received = to.supplies!.held[key] ??= [];
    for (const lot of lots) add(received, lot.units, lot.until);
  }
  from.resources[key] = (from.resources[key] ?? 0) - units;
  to.resources[key] = (to.resources[key] ?? 0) + units;
}

export function marketDelivery(config: Economy, ctx: SimulationContext) {
  const stock = ctx.getAttribute(MARKET) as Stock;
  for (const [id, offer] of Object.entries(config.offers)) {
    const rows = fresh(stock[id], ctx.nowMs);
    const spoiled = qty(stock[id]) - qty(rows);
    if (spoiled) ctx.note("life.stock", { id, units:-spoiled, balance:qty(rows), source:"expired" });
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

export function validStock(value: unknown, keys: object): value is Stock {
  return !!value && typeof value === "object" && !Array.isArray(value) && Object.entries(value).every(([id, rows]) =>
    Object.hasOwn(keys, id) && Array.isArray(rows) && rows.every((row, i) => row && typeof row === "object" &&
      Number.isSafeInteger(row.units) && row.units > 0 && (row.until === null || Number.isSafeInteger(row.until) && row.until >= 0) &&
      (i === 0 || (rows[i - 1].until ?? Infinity) < (row.until ?? Infinity))));
}
export const stockUnits = qty;

export function validateEconomy(life: LifeConfig) {
  const config = life.economy!;
  if (!Object.hasOwn(life.inventoryCaps, config.currency)) throw new Error("货币未登记");
  for (const [id, item] of Object.entries(config.items)) if (!life.inventoryCaps[id] || id === config.currency ||
    item.shelfMinutes !== undefined && (!Number.isSafeInteger(item.shelfMinutes) || item.shelfMinutes <= 0)) throw new Error(`物品配置无效：${id}`);
  for (const [id, offer] of Object.entries(config.offers)) if (!life.places[offer.place] || !config.items[offer.item] ||
    ![offer.target, offer.delivery, offer.price, ...(offer.markdown ? [offer.markdown.within, offer.markdown.price] : []),
      ...(offer.promo ? [offer.promo.price] : [])].every(v => Number.isSafeInteger(v) && v > 0)) throw new Error(`商品配置无效：${id}`);
  for (const [id, action] of Object.entries(life.actions)) if (action.purchase &&
      (config.offers[action.purchase]?.place !== action.place || action.interrupt !== false || action.phases?.some(p => p.resources)) ||
      action.transfer && !config.items[action.transfer.item]) throw new Error(`物品行为配置无效：${id}`);
}
