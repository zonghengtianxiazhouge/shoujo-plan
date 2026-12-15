import { test } from "node:test";
import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { pairRunner } from "../src/adapters/pair-runner.ts";
import { BEGIN,interactionView } from "../src/interaction/state.ts";
import { command } from "../src/interaction/runtime.ts";
import { ANSWER,ISSUE,START,records,scenes,personalScenes,note,selfAt,acceptEdit,revisions } from "../src/interaction/school-days.ts";
import { storyView } from "../src/story/runtime.ts";
import { MINUTE,type Person } from "../src/life/types.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { TaskPort } from "../src/model/tasks.ts";

const town=officialTown(),life=town.config.life;
const fresh=()=>town.start(undefined,"school");
const clone=(e:SimulationEngine)=>town.restore(readManualSave(writeManualSave(e.snapshot())));
const visible=(e:SimulationEngine)=>scenes(records(e),life,storyView(e),e.nowMs);
const scope=(e:SimulationEngine,actor:string)=>personalScenes(records(e),life,storyView(e),e.nowMs,actor);
const pass={choice:"pass",mind:"我先不说。"};
const service=(take:(data:ReturnType<typeof JSON.parse>,system:string)=>unknown):TaskPort=>({
  async respond(r){return {text:JSON.stringify(take(JSON.parse(r.prompt),r.system))};}
});
const connect=(e:SimulationEngine,port:TaskPort)=>{
  const r=pairRunner(e,town.options);r.enable(port);return r;
};
async function invitation(plan=0){
  const e=fresh();
  e.advanceVirtual(22*MINUTE);
  const r=connect(e,service((d,system)=>{
    assert.match(system,/你是藤原千夏/);
    assert.deepEqual(d.peers.map((x:{id:string})=>x.id),["rina"]);
    return {mind:"千夏的私事",choice:"invite",plan,peer:"rina",say:"一起去吗？",remind:"tomorrow",concern:"昨天的决定"};
  }));
  await r.drain();
  assert.equal(visible(e).length,0);
  assert.equal(records(e)[0]?.actor,"chinatsu");
  assert.notEqual((e.attribute("life.person.lead") as Person).place,records(e)[0]?.place);
  e.setPaused(true);
  return clone(e);
}
async function replyAt(e:SimulationEngine,choice:string){
  const replies:string[]=[];
  const r=connect(e,service((d,system)=>{
    if(!d.invitation)return pass;
    replies.push(system);
    assert.match(system,/你是水野莉奈/);
    assert.match(JSON.stringify(d),/一起去吗/);
    assert.doesNotMatch(JSON.stringify(d),/千夏的私事/);
    return {mind:"莉奈的私事",choice,peer:"chinatsu",say:choice==="pass"?null:choice==="decline"?"这次算了。":"我去。"};
  }));
  await r.drain();assert.equal(replies.length,0);
  e.advanceVirtual(MINUTE);
  await r.drain();await r.drain();
  assert.equal(replies.length,1);
  assert.deepEqual(scope(e,"lead"),[]);
  assert.deepEqual(scope(e,"shiori"),[]);
  assert.equal(scope(e,"rina").find(x=>x.id==="step-0")?.source,"亲耳听到的说法");
  assert.doesNotMatch(JSON.stringify(visible(e)),/私事/);
  return clone(e);
}
test("学校新局：同一次接近中途存读，各自作答，不能替同学同意",async()=>{
  const before=await invitation();
  for(const choice of ["pass","decline","talk","accept"]){
    const e=await replyAt(clone(before),choice);
    e.advanceVirtual(90*MINUTE);
    const booked=choice==="accept";
    assert.equal(!!records(e)[1]!.delivery?.booking,booked);
    assert.equal(visible(e).filter(x=>x.text.includes("结束了")).length,Number(booked));
    assert.deepEqual(visible(clone(e)),visible(e));
    assert.equal(Object.values(interactionView(e).turns).filter(x=>x.input).length,0);
    if(booked){
      const replay=fresh();
      for(const h of e.snapshot().journal)if(h.kind==="behavior"&&[START,ISSUE,ANSWER].includes(h.id)){
        replay.advanceVirtual(h.atMs-replay.nowMs);replay.runBehavior(h.id,h.payload);replay.advanceVirtual(0);
      }
      replay.advanceVirtual(e.nowMs-replay.nowMs);
      assert.deepEqual(records(replay),records(e));
      assert.deepEqual(visible(replay),visible(e));
    }
  }
  assert.throws(()=>command(before,BEGIN,{actor:"rina",input:"听得见吗？",choice:null,id:"bad"}),/听不到/);
  assert.equal(town.start().historyBetween(0,Infinity,new Set([START])).length,0);
});

test("跨天提醒只触发一次，身体或日程可以使已谈妥的计划落空",async()=>{
  const e=await replyAt(await invitation(5),"accept");
  assert.ok(records(e)[1]?.delivery?.booking);
  e.advanceVirtual(Date.UTC(2026,11,7,12)-e.nowMs);
  let times=0;
  const r=connect(e,service(d=>{
    if(d.remind==="昨天的决定")times++;
    return pass;
  }));
  await r.drain();await r.drain();
  assert.equal(times,1);
  e.advanceVirtual(6*60*MINUTE);
  assert.equal(visible(e).filter(x=>x.text.includes("结束了")).length,0);
  assert.match(JSON.stringify(visible(e)),/没能按原计划|没能成行/);
  assert.deepEqual(visible(clone(e)),visible(e));
});

test("没听到不能改观。过时、无效、重复、跨人的人格依据不生效",async()=>{
  const e=await invitation();
  const who="rina",s=storyView(e),policy=town.options.schoolPair!;
  const menu=()=>revisions(e,life,who,records(e),selfAt(policy,records(e),s,who,e.nowMs,interactionView(e).since,[]));
  const edit={slot:"with-chinatsu",version:0,pick:1,refs:["step-0"]};
  assert.equal(acceptEdit(edit,menu()),null);
  e.advanceVirtual(MINUTE);
  assert.ok(acceptEdit(edit,menu()));
  for(const change of [{refs:[]},{refs:["step-1"]},{version:1},{slot:"habit"},{pick:10},{refs:["step-0","step-0"]}])
    assert.equal(acceptEdit({...edit,...change},menu()),null);
  const r=connect(e,service(()=>({...pass,edit})));
  await r.drain();
  const entries=records(e);
  assert.equal(entries[1]!.thought?.edit?.version,1);
  assert.ok(!selfAt(policy,entries,s,"chinatsu",e.nowMs,interactionView(e).since,[]).changes.size);
  const broken=clone(e).snapshot();
  const bad=broken.journal.filter(h=>h.id===note).find(h=>Object.hasOwn(h.payload as object,"thought"))!;
  (bad.payload as {thought:{peer:string}}).thought.peer="lead";
  assert.throws(()=>town.restore(broken));
});

test("断线或迟到不补写、不重发，也不会跑进另一份存档",async()=>{
  const e=fresh();e.advanceVirtual(22*MINUTE);
  let finish!:(v:{text:string})=>void,calls=0;
  const r=connect(e,{respond(){calls++;return new Promise(resolve=>{finish=resolve;});}});
  const waiting=r.drain(),other=clone(e);
  r.stop();finish({text:JSON.stringify(pass)});await waiting;
  const replacement=connect(other,service(()=>{calls++;return pass;}));
  await replacement.drain();
  assert.equal(calls,1);
  assert.equal(records(e)[0]?.thought,undefined);
  assert.deepEqual(records(e),records(other));
  const failed=fresh();failed.advanceVirtual(22*MINUTE);
  const runner=connect(failed,{async respond(){calls++;throw Error("offline");}});
  await runner.drain();await runner.drain();
  assert.equal(calls,2);assert.equal(runner.active,false);
  assert.equal(records(clone(failed))[0]?.error,"unavailable");
});

test("两个人都同意后，仍能当面改口；不用生成第二份内心或假装另一个人也变了",async()=>{
  const e=await invitation(5);
  e.advanceVirtual(MINUTE);
  const runner=connect(e,service(d=>{
    if(d.invitation)return {choice:"accept",peer:"chinatsu",mind:"想去",say:"好。"};
    const joint=d.booked.find((x:{cancel:boolean})=>x.cancel);
    if(joint&&joint.with==="rina")return {choice:"cancel",cancel:joint.id,peer:"rina",say:"抱歉，先不约了。",mind:"改主意了"};
    return pass;
  }));
  await runner.drain();
  assert.equal(records(e)[2]?.thought?.choice,"cancel");
  e.advanceVirtual(24*60*MINUTE);
  assert.match(JSON.stringify(visible(clone(e))),/约定没能成行/);
  assert.ok(!visible(e).some(x=>x.text.includes("开始")));
});

test("一次回执逐项处理：合规思绪留下，越权行动、修订和无效提醒不生效",async()=>{
  const e=fresh();e.advanceVirtual(22*MINUTE);
  const r=connect(e,service((d,system)=>{
    if(!system.includes("你是藤原千夏"))return pass;
    assert.doesNotMatch(JSON.stringify(d.evidence),/原想拿聊天/);
    return {mind:"这次还想再想想",choice:"invite",peer:"lead",say:"来吗？",plan:0,
      concern:"以后",remind:"stranger",edit:{slot:"habit",version:0,pick:1,refs:["run-0"]}};
  }));
  await r.drain();
  const t=records(clone(e))[0]!.thought!;
  assert.equal(t.mind,"这次还想再想想");
  assert.deepEqual(t.ignored,["reminder","edit","action"]);
  assert.deepEqual(visible(e),[]);
  assert.equal(t.edit,null);assert.equal(t.remind,null);
});

test("本人阶段按得知时间撤下，另一位的当前正文不能跟着改",()=>{
  const e=fresh(),story=storyView(e),policy=town.options.schoolPair!;
  const before=story.observations.find(o=>o.observer==="lead"&&o.tag==="chi-distance-mio")!;
  const page=(actor:string,at:number)=>selfAt(policy,[],story,actor,at,interactionView(e).since,[]).body;
  const original=page("chinatsu",e.nowMs);
  const later=e.nowMs+MINUTE;
  story.observations.push({...before,tag:"friend-returned",at:later});
  assert.match(page("lead",e.nowMs),/还有些疏远/);
  assert.doesNotMatch(page("lead",later),/还有些疏远/);
  assert.match(page("lead",later),/提出过先保持一点距离/);
  assert.equal(page("chinatsu",later),original);
  story.observations.push({...before,observer:"chinatsu",tag:"friend-returned-chi",at:later+1});
  assert.match(page("chinatsu",later+1),/又有了来往/);
  assert.doesNotMatch(page("chinatsu",later+1),/澪现在愿不愿意见你/);
});
