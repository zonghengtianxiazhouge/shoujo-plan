import { sendLifeInput } from "../../src/life/runtime.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { hearingStudy } from "../fixtures/mechanism-town.ts";
import { pairRunner } from "../fixtures/pair-runner.ts";
import { BEGIN,interactionView } from "../../src/interaction/state.ts";
import { diary } from "../../src/model/language.ts";
import { command } from "../../src/interaction/runtime.ts";
import { ANSWER,ISSUE,START,concerns,records,scenes,personalScenes,note,selfAt } from "../../src/interaction/school-days.ts";
import { revisions,acceptEdit } from "../../src/interaction/school-portrait.ts";
import { storyView } from "../../src/story/runtime.ts";
import { MINUTE,type Person } from "../../src/life/types.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import type { TaskPort } from "../../src/model/tasks.ts";

const town=hearingStudy(),life=town.config.life;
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
function meeting(){
  const e=fresh();
  e.advanceVirtual(1336*MINUTE);
  return e;
}
async function drive(r:ReturnType<typeof connect>,e:SimulationEngine,...minutes:number[]){
  for(const step of minutes){
    if(step)e.advanceVirtual(step*MINUTE);
    await r.drain();
  }
}
function replay(e:SimulationEngine){
  const other=fresh();
  for(const step of e.snapshot().journal){
    if(step.kind!=="behavior"||![START,ISSUE,ANSWER].includes(step.id))continue;
    other.advanceVirtual(step.atMs-other.nowMs);
    other.runBehavior(step.id,step.payload);
    other.advanceVirtual(0);
  }
  other.advanceVirtual(e.nowMs-other.nowMs);
  assert.deepEqual(records(other),records(e));
  assert.deepEqual(visible(other),visible(e));
}

async function invitation(plan=0){
  const e=meeting();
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
  await drive(r,e,0);
  assert.equal(replies.length,0);
  await drive(r,e,1,0);
  assert.equal(replies.length,1);
  for(const actor of ["lead","shiori"])assert.deepEqual(scope(e,actor),[]);
  assert.equal(scope(e,"rina").find(x=>x.id==="step-0")?.source,"亲耳听到的说法");
  assert.doesNotMatch(JSON.stringify(visible(e)),/私事/);
  return clone(e);
}

test("邀请分成四种实际回应，唯有本人同意才能产生预约；无玩家插话也可重放",async()=>{
  const before=await invitation();
  assert.throws(()=>command(before,BEGIN,{actor:"rina",input:"听得见吗？",choice:null,id:"bad"}),/听不到/);
  assert.equal(town.start().historyBetween(0,Infinity,new Set([START])).length,0);
  const file=writeManualSave(before.snapshot());
  for(const choice of ["pass","decline","talk","accept"]){
    const e=await replyAt(town.restore(readManualSave(file)),choice);
    e.advanceVirtual(90*MINUTE);
    const restored=clone(e);
    assert.deepEqual(visible(restored),visible(e));
    assert.deepEqual([!!records(restored)[1]!.delivery?.booking,visible(restored).filter(x=>x.text.includes("结束了")).length],
      choice==="accept"?[true,1]:[false,0]);
    assert.ok(Object.values(interactionView(restored).turns).every(x=>!x.input));
    replay(restored);
  }
});

test("同一出行预约：关园导致次日失约，反复处理也只有一次提醒",async()=>{
  const e=await replyAt(await invitation(2),"accept");
  assert.ok(records(e)[1]?.delivery?.booking);
  sendLifeInput(e,{type:"environment",place:"park",closed:true});
  e.advanceVirtual(Date.UTC(2026,11,8,12,17)-e.nowMs);
  const prompted:string[]=[];
  const r=connect(e,service(data=>{prompted.push(data.remind);return pass;}));
  await drive(r,e,0,0);
  assert.equal(prompted.filter(text=>text==="昨天的决定").length,1);
  e.advanceVirtual(360*MINUTE);
  const scenes=visible(clone(e));
  assert.deepEqual(scenes,visible(e));
  assert.doesNotMatch(JSON.stringify(scenes),/结束了/);
  assert.match(JSON.stringify(scenes),/没能按原计划|没能成行/);
});

test("人格修订从送达开始生效；无效版本、重复或跨人依据都不能抢先",async()=>{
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
  await drive(connect(e,service(()=>({...pass,edit}))),e,0);
  const rows=records(clone(e));
  assert.equal(rows[1]!.thought?.edit?.version,1);
  assert.equal(selfAt(policy,rows,s,"chinatsu",e.nowMs,interactionView(e).since,[]).changes.size,0);
  const bad=e.snapshot();
  const record=bad.journal.find(h=>h.id===note&&Object.hasOwn(h.payload as object,"thought"))!;
  (record.payload as {thought:{peer:string}}).thought.peer="lead";
  assert.throws(()=>town.restore(bad));
});

test("断线前保存和断线后到达分别验证，不向另一世界补发",async()=>{
  const e=meeting();
  let finish!:(out:{text:string})=>void;
  const pending=new Promise<{text:string}>(resolve=>{finish=resolve;});
  let calls=0;
  const r=connect(e,{respond(){calls++;return pending;}});
  const started=r.drain(),other=clone(e);
  r.stop();
  finish({text:JSON.stringify(pass)});
  await started;
  const retry=connect(other,service(()=>{calls++;return pass;}));
  await drive(retry,other,0,0);
  assert.equal(calls,1);
  assert.equal(records(e)[0]?.thought,undefined);
  assert.deepEqual(records(e),records(other));
});

test("不可用端口只尝试一次，停用状态及错误可查",async()=>{
  const e=meeting();
  let calls=0;
  const r=connect(e,{async respond(){calls++;throw Error("offline");}});
  await drive(r,e,0,0);
  assert.deepEqual([calls,r.active,records(clone(e))[0]?.error],[1,false,"unavailable"]);
});

test("双方同意后可以当面取消，无须伪造另一人的新决定",async()=>{
  const e=await invitation(2);
  e.advanceVirtual(MINUTE);
  const runner=connect(e,service(d=>{
    if(d.invitation)return {choice:"accept",peer:"chinatsu",mind:"想去",say:"好。"};
    const joint=d.booked.find((x:{cancel:boolean})=>x.cancel);
    if(joint&&joint.with==="rina")return {choice:"cancel",cancel:joint.id,peer:"rina",say:"抱歉，先不约了。",mind:"改主意了"};
    return pass;
  }));
  await drive(runner,e,0);
  assert.equal(records(e)[2]?.thought?.choice,"cancel");
  e.advanceVirtual(24*60*MINUTE);
  assert.match(JSON.stringify(visible(clone(e))),/约定没能成行/);
  assert.ok(!visible(e).some(x=>x.text.includes("开始")));
});

test("同一回执按权限逐项裁决，保留内心但舍弃非法提醒、人格修订与行动",async()=>{
  const e=meeting();
  const r=connect(e,service((d,system)=>{
    if(!system.includes("你是藤原千夏"))return pass;
    assert.doesNotMatch(JSON.stringify(d.evidence),/原想拿聊天/);
    return {mind:"这次还想再想想",choice:"invite",peer:"lead",say:"来吗？",plan:0,
      concern:"以后",remind:"stranger",edit:{slot:"habit",version:0,pick:1,refs:["run-0"]}};
  }));
  await drive(r,e,0);
  const thought=records(clone(e))[0]!.thought!;
  assert.deepEqual([thought.mind,thought.edit,thought.remind],["这次还想再想想",null,null]);
  assert.deepEqual(thought.ignored,["reminder","edit","action"]);
  assert.deepEqual(visible(e),[]);
});

test("同一段关系按得知时刻分别撤下两份自我描述",()=>{
  const e=fresh(),story=storyView(e),policy=town.options.schoolPair!;
  const before=story.observations.find(o=>o.observer==="lead"&&o.tag==="chi-distance-mio")!;
  const page=(actor:string,at:number)=>selfAt(policy,[],story,actor,at,interactionView(e).since,[]).body;
  const original=page("chinatsu",e.nowMs);
  const later=e.nowMs+MINUTE;
  story.observations.push({...before,tag:"friend-returned",at:later});
  for(const [at,stillDistant] of [[e.nowMs,true],[later,false]] as const){
    assert.equal(page("lead",at).includes("还有些疏远"),stillDistant);
    assert.equal(page("chinatsu",at),original);
  }
  assert.match(page("lead",later),/提出过先保持一点距离/);
  story.observations.push({...before,observer:"chinatsu",tag:"friend-returned-chi",at:later+1});
  assert.match(page("chinatsu",later+1),/又有了来往/);
  assert.doesNotMatch(page("chinatsu",later+1),/澪现在愿不愿意见你/);
});

test("一问一答可以继续到第五句；第三句后保存和恢复不重答",async()=>{
  const e=meeting();
  const dialogue:string[]=[];
  const reply=service(d=>{
    assert.ok(d.minutes>=1);
    const i=dialogue.length,peer=d.peers[0].id;
    if(i)assert.ok(d.classmates.some((x:{text:string})=>x.text.includes(dialogue[i-1]!)));
    const say="第"+(i+1)+"句";
    dialogue.push(say);
    return {choice:"talk",mind:"没说出口的"+i,say,peer,floor:i<4?"ask":"end"};
  });
  const first=connect(e,reply);
  await drive(first,e,0,1);
  assert.equal(dialogue.length,3);
  first.stop();
  const after=clone(e),resumed=connect(after,reply);
  await drive(resumed,after,0);
  assert.equal(dialogue.length,3);
  await drive(resumed,after,1,4);
  const lines=visible(clone(after));
  assert.deepEqual([records(after).length,lines.filter(l=>l.channel==="speech").length],[5,5]);
  assert.doesNotMatch(JSON.stringify(lines),/没说出口的/);
});

for(const [floor,count] of [["ask",3],["share",2],["end",2]] as const)test("重复信息的交谈会自行结束："+floor,async()=>{
  const e=meeting();
  const r=connect(e,service(d=>({choice:"talk",mind:"不公开",say:"听见了吗？",peer:d.peers[0].id,floor})));
  await drive(r,e,0,1,1,1,1);
  e.advanceVirtual(MINUTE);
  assert.equal(records(clone(e)).length,count);
});

test("看到同学而没开口，另一人仍有独处机会",async()=>{
  const e=meeting();
  const r=connect(e,service(d=>d.peers.length?{mind:"决定还是自己去。",choice:"pass"}:pass));
  await drive(r,e,0,150);
  const rows=records(clone(e));
  assert.equal(rows[0]?.thought?.choice,"pass");
  assert.ok(rows.some(x=>x.actor==="rina"&&x.why==="quiet"));
  assert.deepEqual(scope(e,"rina"),[]);
});

test("相同碰面前的多条心事只对各自保留；合并提醒后不再唤醒",async()=>{
  const e=meeting();
  let n=0;
  const r=connect(e,service(d=>{
    const i=n++;
    return i<2?{mind:"还没定",choice:"talk",peer:d.peers[0].id,say:"我想想。",floor:"ask",
      concern:i?"她的想法":"再见她时",remind:d.peers[0].id}:
      {...pass,concern:"明天再看",remind:"tomorrow"};
  }));
  await drive(r,e,0,1);
  const rows=records(clone(e)),tomorrow=e.nowMs+1440*MINUTE;
  assert.equal(rows.length,3);
  const fourDays=e.nowMs+4*1440*MINUTE;
  for(const [who,refs] of [["chinatsu",["step-0"]],["rina",["step-1"]],["lead",[]]] as const){
    assert.deepEqual(concerns(rows,who,fourDays).map(x=>x.id),refs);
  }
  assert.equal(concerns(rows,"chinatsu",tomorrow).length,2);
  assert.deepEqual(concerns([...rows,{...rows[0]!,id:"test",at:tomorrow,
    reminder:"step-0",also:["step-2"],thought:{...rows[2]!.thought!,remind:null,concern:null}}],"chinatsu",tomorrow),[]);
});

test("未开口只允许看见动作，不能据此听到内心或修改人格",async()=>{
  const e=meeting();
  const r=connect(e,service(()=>({mind:"想问个问题",choice:"talk",peer:"rina",say:null})));
  await drive(r,e,0);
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
  await drive(t,resumed,0);
  const result=clone(resumed);
  assert.deepEqual([records(result).length,records(result)[0]?.delivery?.status],[2,"seen"]);
  assert.deepEqual(visible(result).map(x=>x.channel),["activity","activity","result"]);
  assert.deepEqual(scope(result,"lead"),[]);
});

test("多段原话可写同一页；超长摘要、跨人证据、重复引用和普通模式仍拒绝",()=>{
  const refs=Array.from({length:11},(_,i)=>"step-"+i);
  const raw={diary:"今天碰见两位同学。",refs,summaries:[]};
  assert.deepEqual(diary(raw,refs,true).refs,refs);
  for(const invalid of [
    ()=>diary(raw,refs.slice(1),true),
    ()=>diary({...raw,refs:[refs[0]!,...refs.slice(0,-1)]},refs,true),
    ()=>diary({...raw,summaries:[{text:"一件事",refs}]},refs,true)
  ])assert.throws(invalid);
  const plain=refs.map((_,i)=>"m-"+i);
  assert.throws(()=>diary({...raw,refs:plain},plain));
});

test("实名归到正确同学，夜间的两条心事只在一次独处中出现",async()=>{
  const e=meeting();
  let i=0;
  const r=connect(e,service(()=>{
    if(i++===0)return {mind:"心里一件事",choice:"talk",peer:"rina",say:"走吧？",floor:"ask",concern:"先想的"};
    if(i===2)return {mind:"只在这里",choice:"talk",peer:"chinatsu",say:"你呢？",floor:"ask",
      concern:"莉奈自己的",remind:"藤原千夏"};
    return {...pass,concern:"后想的",remind:"evening"};
  }));
  await drive(r,e,0,1);
  r.stop();
  const later=clone(e);
  assert.equal(records(later)[1]!.thought!.remind,"chinatsu");
  later.advanceVirtual(Date.UTC(2026,11,7,20,30)-later.nowMs);
  const seen:string[]=[];
  const resume=connect(later,service((d,s)=>{
    if(s.includes("你是藤原千夏"))seen.push(d.remind,...d.also);
    return pass;
  }));
  await drive(resume,later,0,0);
  assert.deepEqual(seen,["先想的","后想的"]);
  assert.deepEqual(concerns(records(clone(later)),"chinatsu",later.nowMs),[]);
});
