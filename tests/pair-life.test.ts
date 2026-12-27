import { sendLifeInput } from "../src/life/runtime.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { pairRunner } from "../src/adapters/pair-runner.ts";
import { BEGIN,interactionView } from "../src/interaction/state.ts";
import { readPage } from "../src/interaction/work.ts";
import { command } from "../src/interaction/runtime.ts";
import { ANSWER,ISSUE,START,concerns,records,scenes,personalScenes,note,selfAt } from "../src/interaction/school-days.ts";
import { revisions,acceptEdit } from "../src/interaction/school-portrait.ts";
import { storyView } from "../src/story/runtime.ts";
import { MINUTE,type Person } from "../src/life/types.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { TaskPort } from "../src/model/tasks.ts";

const town=officialTown(),life=town.config.life;
const fresh=()=>town.start(16,"aoniwa");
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
  e.advanceVirtual(1336*MINUTE);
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
  const e=await replyAt(await invitation(2),"accept");
  assert.ok(records(e)[1]?.delivery?.booking);
  sendLifeInput(e,{type:"environment",place:"park",closed:true});
  e.advanceVirtual(Date.UTC(2026,11,8,12,17)-e.nowMs);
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
  const menu=()=>revisions(e,life,who,records(e),selfAt(policy,records(e),s,who,e.nowMs,interactionView(e).since,[]),policy,s);
  const accept=(raw:unknown)=>acceptEdit(raw,menu(),records(e),who);
  const edit={slot:"with-chinatsu",version:0,after:"你想等空一点再和千夏讨论这次出门的安排。",reason:"她特意来问了我。",refs:["step-0"]};
  assert.equal(accept(edit),null);
  e.advanceVirtual(MINUTE);
  assert.ok(accept(edit));
  for(const change of [{refs:[]},{refs:["step-1"]},{version:1},{slot:"habit"},{pick:10},{refs:["step-0","step-0"]}])
    assert.equal(accept({...edit,...change}),null);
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
  const e=fresh();e.advanceVirtual(1336*MINUTE);
  let finish!:(v:{text:string})=>void,calls=0;
  const r=connect(e,{respond(){calls++;return new Promise(resolve=>{finish=resolve;});}});
  const waiting=r.drain(),other=clone(e);
  r.stop();finish({text:JSON.stringify(pass)});await waiting;
  const replacement=connect(other,service(()=>{calls++;return pass;}));
  await replacement.drain();
  assert.equal(calls,1);
  assert.equal(records(e)[0]?.thought,undefined);
  assert.deepEqual(records(e),records(other));
  const failed=fresh();failed.advanceVirtual(1336*MINUTE);
  const runner=connect(failed,{async respond(){calls++;throw Error("offline");}});
  await runner.drain();await runner.drain();
  assert.equal(calls,2);assert.equal(runner.active,false);
  assert.equal(records(clone(failed))[0]?.error,"unavailable");
});

test("两个人都同意后，仍能当面改口；不用生成第二份内心或假装另一个人也变了",async()=>{
  const e=await invitation(2);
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
  const e=fresh();e.advanceVirtual(1336*MINUTE);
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

test("回答带来的新问题能留到第五句，愿意收尾便结束；隔一分钟读档不重答",async()=>{
  let e=fresh();e.advanceVirtual(1336*MINUTE);
  const dialogue:string[]=[];
  const reply=service(d=>{
    assert.ok(d.minutes>=1);
    const i=dialogue.length,peer=d.peers[0].id;
    if(i)assert.ok(d.classmates.some((x:{text:string})=>x.text.includes(dialogue[i-1]!)));
    const say="第"+(i+1)+"句";
    dialogue.push(say);
    return {choice:"talk",mind:"没说出口的"+i,say,peer,floor:i<4?"ask":"end"};
  });
  const r=connect(e,reply);
  await r.drain();
  e.advanceVirtual(MINUTE);await r.drain();
  assert.equal(dialogue.length,3);
  r.stop();e=clone(e);
  const resumed=connect(e,reply);
  await resumed.drain();assert.equal(dialogue.length,3);
  e.advanceVirtual(MINUTE);await resumed.drain();
  e.advanceVirtual(4*MINUTE);await resumed.drain();
  const lines=visible(clone(e));
  assert.equal(lines.filter(l=>l.channel==="speech").length,5);
  assert.equal(records(e).length,5);
  assert.doesNotMatch(JSON.stringify(lines),/没说出口的/);
});

test("只在原地重复问题不回环，两次分享或主动说完可以早于四句结束",async()=>{
  for(const [floor,count] of [["ask",3],["share",2],["end",2]] as const){
    const e=fresh();e.advanceVirtual(1336*MINUTE);
    const r=connect(e,service(d=>({choice:"talk",mind:"不公开",say:"听见了吗？",peer:d.peers[0].id,floor})));
    for(let i=0;i<5;i++){await r.drain();e.advanceVirtual(MINUTE);}
    assert.equal(records(e).length,count);
  }
});

test("看到了但没去接近，不会占用别人独处的机会",async()=>{
  const e=fresh();e.advanceVirtual(1336*MINUTE);
  const r=connect(e,service(d=>d.peers.length?
    {mind:"决定还是自己去。",choice:"pass"}:pass));
  await r.drain();
  e.advanceVirtual(150*MINUTE);await r.drain();
  assert.equal(records(e)[0]?.thought?.choice,"pass");
  assert.ok(records(e).some(x=>x.actor==="rina"&&x.why==="quiet"));
  assert.deepEqual(scope(e,"rina"),[]);
});

test("同一次碰面前的几条心事按本人合并，放下后不再唤醒；隔四天重逢也能想起来",async()=>{
  const e=fresh();e.advanceVirtual(1336*MINUTE);
  let n=0;
  const r=connect(e,service(d=>{
    const i=n++;
    return i<2?{mind:"还没定",choice:"talk",peer:d.peers[0].id,say:"我想想。",floor:"ask",
      concern:i?"她的想法":"再见她时",remind:d.peers[0].id}:
      {...pass,concern:"明天再看",remind:"tomorrow"};
  }));
  await r.drain();e.advanceVirtual(MINUTE);await r.drain();
  const rows=records(e);
  assert.equal(rows.length,3);
  const fourDays=e.nowMs+4*1440*MINUTE;
  assert.deepEqual(concerns(rows,"chinatsu",fourDays).map(x=>x.id),["step-0"]);
  assert.deepEqual(concerns(rows,"rina",fourDays).map(x=>x.id),["step-1"]);
  assert.deepEqual(concerns(rows,"lead",fourDays),[]);
  const due=concerns(rows,"chinatsu",e.nowMs+1440*MINUTE);
  assert.equal(due.length,2);
  assert.deepEqual(concerns([...rows,{...rows[0]!,id:"test",at:e.nowMs+1440*MINUTE,
    reminder:"step-0",also:["step-2"],thought:{...rows[2]!.thought!,remind:null,concern:null}}],"chinatsu",e.nowMs+1440*MINUTE),[]);
});

test("走到旁边还没开口，另一人只看见接近，不会听见私下的念头",async()=>{
  const e=fresh();e.advanceVirtual(1336*MINUTE);
  const r=connect(e,service(()=>({mind:"想问个问题",choice:"talk",peer:"rina",say:null})));
  await r.drain();
  assert.deepEqual(visible(e),[]);
  const resumed=clone(e);
  resumed.advanceVirtual(MINUTE);
  const t=connect(resumed,service(d=>{
    assert.match(d.now,/还没说话/);
    assert.equal(d.invitation,null);
    assert.equal(d.classmates.length,1);
    assert.doesNotMatch(JSON.stringify(d),/想问个问题|亲耳听到/);
    assert.deepEqual(d.revisions,[]);
    return {...pass,gesture:"点点头"};
  }));
  await t.drain();
  const result=clone(resumed);
  assert.equal(records(result)[0]?.delivery?.status,"seen");
  assert.equal(records(result).length,2);
  assert.deepEqual(visible(result).map(x=>x.channel),["activity","activity","result"]);
  assert.deepEqual(scope(result,"lead"),[]);
});

test("一整天的几段原话可支撑同篇日记；跨人的编号、重复编号与过长单条摘要仍不合法",()=>{
  const refs=Array.from({length:11},(_,i)=>"step-"+i);
  const raw={diary:"今天碰见两位同学。",refs,summaries:[]};
  assert.deepEqual(readPage(town.options,raw,refs).refs,refs);
  assert.throws(()=>readPage(town.options,raw,refs.slice(1)));
  assert.throws(()=>readPage(town.options,{...raw,refs:[refs[0]!,...refs.slice(0,-1)]},refs));
  assert.throws(()=>readPage(town.options,{...raw,summaries:[{text:"一件事",refs}]},refs));
  const plain=refs.map((_,i)=>"m-"+i);
  assert.throws(()=>readPage(town.options,{...raw,refs:plain},plain));
});

test("两条到期心事合在一次独处，不再重复；唯一实名可指向下一次见面",async()=>{
  const e=fresh();e.advanceVirtual(1336*MINUTE);
  let i=0;
  const r=connect(e,service(()=>{
    if(i++===0)return {mind:"心里一件事",choice:"talk",peer:"rina",say:"走吧？",floor:"ask",concern:"先想的"};
    if(i===2)return {mind:"只在这里",choice:"talk",peer:"chinatsu",say:"你呢？",floor:"ask",
      concern:"莉奈自己的",remind:"藤原千夏"};
    return {...pass,concern:"后想的",remind:"evening"};
  }));
  await r.drain();e.advanceVirtual(MINUTE);await r.drain();r.stop();
  const later=clone(e);
  assert.equal(records(later)[1]!.thought!.remind,"chinatsu");
  later.advanceVirtual(Date.UTC(2026,11,7,20,30)-later.nowMs);
  const seen:string[]=[];
  const resume=connect(later,service((d,s)=>{
    if(s.includes("你是藤原千夏"))seen.push(d.remind,...d.also);
    return pass;
  }));
  await resume.drain();await resume.drain();
  assert.deepEqual(seen,["先想的","后想的"]);
  assert.equal(concerns(records(clone(later)),"chinatsu",later.nowMs).length,0);
});
