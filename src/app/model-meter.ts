import { keyOf, rates, resolve, type JobKind, type Layer, type Policy, kinds, people } from "./model-policy.ts";
import { ModelBlocked,type TaskResult } from "../model/tasks.ts";

type Usage=NonNullable<TaskResult["usage"]>;
type Prices=[number,number,number,number];
export type Entry={id:string; day:string; hour?:number; parent?:"social"|"autonomy"; actor:string; kind:JobKind; probe:boolean; merged:boolean;
  reserved:number|null; cost:number|null; status:"pending"|"reported"|"missing"; usage?:Usage;
  price:"manual"|"astra"|"unknown"};
const ledgerKey="shoujo.model.ledger.v1";
export function ledger(store:Pick<Storage,"getItem">=localStorage):Entry[]{
  const raw=store.getItem(ledgerKey);
  if(raw===null)return [];
  const data=JSON.parse(raw);
  const amount=(x:unknown)=>x===null||typeof x==="number"&&Number.isFinite(x)&&x>=0;
  if(data?.version!==1||!Array.isArray(data.rows)||data.rows.some((r:Entry)=>!r||!kinds.includes(r.kind)||
    r.actor!==""&&!Object.hasOwn(people,r.actor)||!amount(r.reserved)||!amount(r.cost)||typeof r.id!=="string"||
    !/^\d{4}-\d\d-\d\d$/.test(r.day)))throw Error("用量记录无法读取，已停止请求。");
  return data.rows;
}
export function cost(u:Usage,p:Prices){
  const {input,output,cacheRead:r,cacheWrite:w}=u;
  if((r??0)+(w??0)>input)return null;
  if(r===undefined&&p[1]!==p[0]||w===undefined&&p[2]!==p[0])return null;
  return ((input-(r??0)-(w??0))*p[0]+(r??0)*p[1]+(w??0)*p[2]+output*p[3])/1e6;
}
export function priceFor(rule:Layer,astra:boolean){
  // Use the long-write ceiling from the project's school runs, not a live quote.
  return rule.prices?rates(rule.prices):astra?[8,.4,20,40] as Prices:null;
}
type Attempt={day:string;hour?:number;parent?:"social"|"autonomy";actor:string;kind:JobKind;probe:boolean;merged:boolean;bytes:number;output:number;astra:boolean;rule:Layer};
export function reserve(rows:Entry[],p:Policy,a:Attempt):Entry{
  const {kind,actor,day,probe,merged,rule}=a;
  const price=priceFor(rule,a.astra);
  const reserved=price?((a.bytes+1024)*Math.max(...price.slice(0,3))+a.output*price[3])/1e6:null;
  function check(cap:number|undefined,group:Entry[]){
    if(cap===undefined)return;
    if(reserved===null||group.some(x=>x.cost===null&&x.reserved===null))
      throw new ModelBlocked("单价未知，无法核对累计预算。请设置单价；旧的未知账目仍占用预算。");
    if(group.reduce((n,x)=>n+(x.cost??x.reserved!),0)+reserved>cap)
      throw new ModelBlocked("预算不足，未发送。请提高上限或降低输出上限。");
  }
  check(p.rules.all?.cap,rows);
  for(const part of merged?[kind,"growth" as const]:[kind]){
    const group=rows.filter(x=>x.kind===part||part==="growth"&&x.merged);
    const own=group.filter(x=>x.actor===actor);
    check(p.rules[part]?.cap,group);
    if(actor)check(p.rules[keyOf(part,actor)]?.cap,own);
    const limit=resolve(p,part,actor).value.times;
    if(!probe&&limit&&own.filter(x=>!x.probe&&x.day===day).length>=limit)throw new ModelBlocked("今天这项任务已达次数上限。");
  }
  const row:Entry={id:crypto.randomUUID(),kind,actor,day,...a.hour===undefined?{}:{hour:a.hour},...a.parent?{parent:a.parent}:{},probe,merged,reserved,cost:null,status:"pending",
    price:rule.prices?"manual":a.astra?"astra":"unknown"};
  rows.push(row);
  return row;
}
export function settle(row:Entry,u:Usage|undefined,price:Prices|null){
  if(row.status!=="pending")return;
  row.status=u?"reported":"missing";
  if(u){
    row.usage=u;
    row.cost=price?cost(u,price):null;
  }
}
async function update<T>(action:(rows:Entry[])=>T){
  // Reject through a promise. Node 24 can keep the lock forever when a
  // synchronous callback throws on budget refusal, blocking the next probe.
  return navigator.locks.request(ledgerKey,async()=>{
    const rows=ledger();
    const value=action(rows);
    localStorage.setItem(ledgerKey,JSON.stringify({version:1,rows}));
    return value;
  });
}
export async function meter(policy:Policy,a:Attempt,signal:AbortSignal|undefined,send:(record:(u:Usage|undefined)=>void)=>Promise<TaskResult>){
  if(typeof window==="undefined")return send(()=>{});
  const row=await update(rows=>{signal?.throwIfAborted();return reserve(rows,policy,a);});
  let usage:Usage|undefined,received=false;
  try{
    const reply=await send(u=>{usage=u;received=true;});
    received=true;
    usage=reply.usage;
    return reply;
  }finally{
    if(received)await update(rows=>{
      const current=rows.find(x=>x.id===row.id);
      if(!current)throw Error("找不到本次用量记录。");
      settle(current,usage,priceFor(a.rule,a.astra));
    });
  }
}
export function totals(rows:Entry[]){
  const sum=(f:(r:Entry)=>number|undefined|null)=>rows.length&&rows.every(r=>f(r)!=null)?rows.reduce((n,r)=>n+f(r)!,0):null;
  const input=sum(r=>r.usage?.input),output=sum(r=>r.usage?.output),read=sum(r=>r.usage?.cacheRead);
  return {calls:rows.length,days:new Set(rows.map(r=>r.day)).size,input,output,read,write:sum(r=>r.usage?.cacheWrite),
    tokens:input===null||output===null?null:input+output,cost:sum(r=>r.cost),
    hit:input&&read!==null?read/input:null,pending:rows.filter(r=>r.status==="pending").length,
    missing:rows.filter(r=>r.status==="missing").length};
}
