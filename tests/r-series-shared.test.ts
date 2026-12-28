import assert from "node:assert/strict";
import test from "node:test";
import { foregroundOrder } from "../src/adapters/interaction-runner.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { InteractionState,Job } from "../src/interaction/types.ts";
import { adjustSupply,expireSupplies,moveItem,transferItem } from "../src/life/economy.ts";
import { MINUTE,type Person } from "../src/life/types.ts";

test("前台来话先行，公平派发只计今天；队列输入顺序不影响优先级",()=>{
  const mk=(id:string,actor:string,task:Job["task"],created:number,attempt=0):Job=>
    ({id,actor,owner:id,task,created,attempt,until:null,refs:[],status:attempt?"done":"ready",error:null});
  const past=mk("past","lead","express",DAY_MS-1,4), shiori=mk("old","shiori","express",DAY_MS,1);
  const lead=mk("lead","lead","express",DAY_MS+20), other=mk("shiori","shiori","express",DAY_MS+10);
  const player=mk("player","rina","understand",DAY_MS+30), diary=mk("diary","lead","daily",DAY_MS);
  const jobs=[past,shiori,lead,other,player,diary];
  const s={jobs:Object.fromEntries(jobs.map(j=>[j.id,j])),turns:Object.fromEntries(jobs.slice(0,5)
    .map(j=>[j.id,{input:j===player?"我先说":null}]))} as unknown as InteractionState;
  const ready=[diary,other,lead,player];
  for(let i=0;i<ready.length;i++){
    const order=[...ready.slice(i),...ready.slice(0,i)];
    assert.deepEqual(foregroundOrder(s,order,DAY_MS+40).map(job=>job.id),["player","lead","shiori","diary"]);
  }
});

test("同刻过期的午餐赠送与存取保持制作者；到期前、当刻与重复收尾",()=>{
  const t=officialTown(), e=t.start(19), config=t.config.life.economy!, item="packed-meal", now=e.nowMs, until=now+MINUTE;
  const from=e.attribute("life.person.lead") as Person, to=e.attribute("life.person.shiori") as Person, maker={actor:"lead",serial:1};
  for(const p of [from,to]){p.supplies={held:{},stored:{}};p.resources[item]=1;}
  adjustSupply(config,from,item,1,now,until,maker);
  adjustSupply(config,to,item,1,now,until);
  const plain={units:1,until},made={...plain,maker};
  assert.deepEqual(transferItem(config,from,to,item,1),[made]);
  for(const [op,lot] of [["store",plain],["store",made],["retrieve",plain]] as const){
    assert.deepEqual(moveItem(config,to,item,1,op),[lot]);
  }
  const losses:unknown[]=[];
  const expire=(when:number)=>expireSupplies(to,when,(key,qty,balance,lots)=>losses.push({key,qty,balance,lots}));
  expire(until-1);
  assert.deepEqual(losses,[]);
  expire(until);
  const expected=[plain,made].map(lot=>({key:item,qty:-1,balance:0,lots:[lot]}));
  assert.deepEqual(losses,expected);
  expire(until);
  assert.deepEqual(losses,expected);
});
