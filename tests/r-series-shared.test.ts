import assert from "node:assert/strict";
import test from "node:test";
import { foregroundOrder } from "../src/adapters/interaction-runner.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { InteractionState,Job } from "../src/interaction/types.ts";
import { adjustSupply,expireSupplies,moveItem,transferItem } from "../src/life/economy.ts";
import { MINUTE,type Person } from "../src/life/types.ts";

test("前台优先处理玩家来话，同日先轮到较少派发的角色，前一天不占当日顺序",()=>{
  const mk=(id:string,actor:string,task:Job["task"],created:number,attempt=0):Job=>
    ({id,actor,owner:id,task,created,attempt,until:null,refs:[],status:attempt?"done":"ready",error:null});
  const past=mk("past","lead","express",DAY_MS-1,4), shiori=mk("old","shiori","express",DAY_MS,1);
  const lead=mk("lead","lead","express",DAY_MS+20), other=mk("shiori","shiori","express",DAY_MS+10);
  const player=mk("player","rina","understand",DAY_MS+30), diary=mk("diary","lead","daily",DAY_MS);
  const jobs=[past,shiori,lead,other,player,diary];
  const s={jobs:Object.fromEntries(jobs.map(j=>[j.id,j])),turns:Object.fromEntries(jobs.slice(0,5)
    .map(j=>[j.id,{input:j===player?"我先说":null}]))} as unknown as InteractionState;
  assert.deepEqual(foregroundOrder(s,[diary,other,lead,player],DAY_MS+40).map(j=>j.id),["player","lead","shiori","diary"]);
});

test("同保质时刻的成品保持原制作者；原生赠送、存取和过期不洗掉批次",()=>{
  const t=officialTown(), e=t.start(19), config=t.config.life.economy!, item="packed-meal", now=e.nowMs, until=now+MINUTE;
  const from=e.attribute("life.person.lead") as Person, to=e.attribute("life.person.shiori") as Person, maker={actor:"lead",serial:1};
  for(const p of [from,to]){p.supplies={held:{},stored:{}};p.resources[item]=1;}
  adjustSupply(config,from,item,1,now,until,maker);
  adjustSupply(config,to,item,1,now,until);
  assert.deepEqual(transferItem(config,from,to,item,1),[{units:1,until,maker}]);
  assert.deepEqual(moveItem(config,to,item,1,"store"),[{units:1,until}]);
  assert.deepEqual(moveItem(config,to,item,1,"store"),[{units:1,until,maker}]);
  assert.deepEqual(moveItem(config,to,item,1,"retrieve"),[{units:1,until}]);
  const losses:unknown[]=[];
  expireSupplies(to,until,(_,qty,balance,lots)=>losses.push({qty,balance,lots}));
  assert.deepEqual(losses,[{qty:-1,balance:0,lots:[{units:1,until}]},{qty:-1,balance:0,lots:[{units:1,until,maker}]}]);
});
