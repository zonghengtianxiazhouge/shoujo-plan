import { keyOf, rates, resolve, type JobKind, type Layer, type Policy, kinds, people } from "./model-policy.ts";
import { ModelBlocked,type TaskResult } from "../model/tasks.ts";
import type { ProviderConnection } from "../adapters/provider-api.ts";

type Usage=NonNullable<TaskResult["usage"]>;
type Prices=[number,number,number,number];
export type Entry={id:string; day:string; hour?:number; parent?:"social"|"autonomy"; actor:string; kind:JobKind; probe:boolean; merged:boolean;
  reserved:number|null; cost:number|null; status:"pending"|"reported"|"missing"; usage?:Usage;
  price:"manual"|"astra"|"unknown"; bytes?:number; submittedAtMs?:number; sampleGroup?:string; inputLimit?:number;
  reconciled?:"bill"|"rates"; historicalPrices?:Prices};
const ledgerKey="shoujo.model.ledger.v1";
const requestKey=(id:string)=>ledgerKey+":"+id;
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
  if(![input,output,r??0,w??0].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
  if((r??0)+(w??0)>input)return null;
  if(r===undefined&&p[1]!==p[0]||w===undefined&&p[2]!==p[0])return null;
  return ((input-(r??0)-(w??0))*p[0]+(r??0)*p[1]+(w??0)*p[2]+output*p[3])/1e6;
}
export function priceFor(rule:Layer,astra:boolean){
  // Use the long-write ceiling from the project's school runs, not a live quote.
  return rule.prices?rates(rule.prices):astra?[8,.4,20,40] as Prices:null;
}
// Per connection, not a persistent fingerprint of the provider. Only the
// random id reaches the ledger; addresses, models and credentials stay out.
export function sampleRoutes(){
  const ids=new Map<string,string>();
  return (provider:ProviderConnection,model:string,slot?:string)=>{
    const key=JSON.stringify([slot,provider.protocol,provider.baseURL,model,provider.effort]);
    if(!ids.has(key))ids.set(key,crypto.randomUUID());
    return ids.get(key)!;
  };
}
type Attempt={day:string;hour?:number;parent?:"social"|"autonomy";actor:string;kind:JobKind;probe:boolean;merged:boolean;bytes:number;output:number;astra:boolean;rule:Layer;sampleGroup?:string};
export function reserve(rows:Entry[],p:Policy,a:Attempt,id=crypto.randomUUID()):Entry{
  const {kind,actor,day,probe,merged,rule}=a;
  const price=priceFor(rule,a.astra);
  const reserved=price?((a.bytes+1024)*Math.max(...price.slice(0,3))+a.output*price[3])/1e6:null;
  function check(cap:number|undefined,group:Entry[]){
    if(cap===undefined)return;
    if(reserved===null)throw new ModelBlocked("本次单价未知，未发送。请先在「任务与预算」填写单价。");
    let used=0,open=0,unknown=0;
    for(const row of group){
      const amount=row.cost??row.reserved;
      if(amount===null)unknown++;
      else used+=amount;
      if(row.cost===null)open++;
    }
    if(unknown)throw new ModelBlocked(`有 ${unknown} 笔费用未知，未发送。请在「用量账本」核对。`);
    if(used+reserved>cap){
      const money=(v:number)=>"$"+Number(v.toPrecision(7));
      const hint=open?`可在「用量账本」核对 ${open} 笔未结预留。`:"可减少输出上限或调整预算。";
      throw new ModelBlocked(`预算不足，未发送。本次需预留 ${money(reserved)}，可用 ${money(Math.max(0,cap-used))}。${hint}`);
    }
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
  const row:Entry={id,kind,actor,day,...a.hour===undefined?{}:{hour:a.hour},...a.parent?{parent:a.parent}:{},probe,merged,bytes:a.bytes,reserved,cost:null,status:"pending",
    ...!probe&&a.sampleGroup?{sampleGroup:a.sampleGroup,...rule.input?{inputLimit:rule.input}:{}}:{},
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
type Evidence=({amount:string}|{prices:string})&{confirmZero?:boolean};
export function billAmount(text:string){
  const value=text.trim(),amount=Number(value);
  if(!/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))
    throw Error("请填写账单上的美元金额，不能留空或填负数。");
  if(!Number.isFinite(amount)||amount>Number.MAX_SAFE_INTEGER||amount===0&&/[1-9]/.test(value.split(/[eE]/,1)[0]!))
    throw Error("金额太大或太小，无法准确核对。");
  return amount;
}
// Lock only this request during I/O. A second window cannot release its reserve,
// and a renderer restart leaves no stale lock on an unfinished historical row.
export async function reconcile(id:string,evidence:Evidence):Promise<Entry>{
  return navigator.locks.request(requestKey(id),{ifAvailable:true},async lock=>{
    if(!lock)throw Error("这笔请求仍在进行，请稍后刷新。");
    return update(rows=>{
      const matches=rows.filter(r=>r.id===id),row=matches[0];
      if(!row||matches.length!==1)throw Error("无法确认这笔记录，请刷新账本。");
      if(row.cost!==null)throw Error("这笔记录已经结算，请刷新账本。");
      let amount:number;
      if("prices" in evidence){
        const prices=rates(evidence.prices);
        const fee=row.usage?cost(row.usage,prices):null;
        if(fee===null)throw Error("回执用量不足，请按服务商账单填写金额。");
        amount=fee;
        row.historicalPrices=prices;
        row.reconciled="rates";
      }else{
        amount=billAmount(evidence.amount);
        row.reconciled="bill";
      }
      if(amount===0&&evidence.confirmZero!==true)throw Error("请先确认服务商没有收费。");
      row.cost=amount;
      if(row.status==="pending")row.status=row.usage?"reported":"missing";
      return row;
    });
  });
}
export async function meter(policy:Policy,a:Attempt,signal:AbortSignal|undefined,send:(record:(u:Usage|undefined)=>void)=>Promise<TaskResult>){
  if(typeof window==="undefined")return send(()=>{});
  const id=crypto.randomUUID();
  return navigator.locks.request(requestKey(id),async()=>{
    await update(rows=>{
      signal?.throwIfAborted();
      // Wall time is for matching a provider bill in the local ledger only.
      // It never enters the game clock, a save, or a model request.
      reserve(rows,policy,a,id).submittedAtMs=Date.now();
    });
    // An abort while persisting the reservation is known not to have reached
    // transport. Once handed off, no reply is not evidence of a free call.
    if(signal?.aborted){
      await update(rows=>{
        const index=rows.findIndex(x=>x.id===id);
        if(index!==-1)rows.splice(index,1);
      });
      signal.throwIfAborted();
    }
    let usage:Usage|undefined,received=false;
    try{
      const reply=await send(u=>{usage=u;received=true;});
      received=true;
      usage=reply.usage;
      return reply;
    }finally{
      if(received)await update(rows=>{
        const current=rows.find(x=>x.id===id);
        if(!current)throw Error("找不到本次用量记录。");
        settle(current,usage,priceFor(a.rule,a.astra));
      });
    }
  });
}
// Show only the latest route for each kind of request in the selected rows.
// A new route starts cold even if an older one has plenty of receipts.
export function inputSamples(rows:readonly Entry[]){
  const groups=new Map<string,{last:Entry;ratios:number[]}>();
  for(let i=rows.length-1;i>=0;i--){
    const r=rows[i]!;
    if(r.probe||!r.sampleGroup||!r.bytes||!Number.isSafeInteger(r.bytes)||r.bytes<0)continue;
    const id=[r.kind,r.actor,r.parent,r.merged].join(":");
    if(!groups.has(id))groups.set(id,{last:r,ratios:[]});
    const {last,ratios}=groups.get(id)!;
    const input=r.usage?.input;
    if(r.sampleGroup!==last.sampleGroup||ratios.length>=20||r.status!=="reported"||
      !input||!Number.isSafeInteger(input)||input<0)continue;
    ratios.push(input/r.bytes);
  }
  return [...groups].map(([id,{last,ratios}])=>{
    ratios.sort((a,b)=>a-b);
    const n=ratios.length,mid=Math.floor(n/2);
    const rate=n<3?null:n%2?ratios[mid]!:(ratios[mid-1]!+ratios[mid]!)/2;
    return {id,last,n,rate};
  });
}
export function totals(rows:Entry[]){
  const sum=(f:(r:Entry)=>number|undefined|null)=>rows.length&&rows.every(r=>f(r)!=null)?rows.reduce((n,r)=>n+f(r)!,0):null;
  const input=sum(r=>r.usage?.input),output=sum(r=>r.usage?.output),read=sum(r=>r.usage?.cacheRead);
  return {calls:rows.length,days:new Set(rows.map(r=>r.day)).size,input,output,read,write:sum(r=>r.usage?.cacheWrite),
    tokens:input===null||output===null?null:input+output,cost:sum(r=>r.cost),
    hit:input&&read!==null?read/input:null,pending:rows.filter(r=>r.status==="pending").length,
    missing:rows.filter(r=>r.status==="missing").length};
}
