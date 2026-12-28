import assert from "node:assert/strict";
import test,{type TestContext} from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { DAY_MS } from "../src/core/clock.ts";
import { MINUTE } from "../src/life/types.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { interactionLife,interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { rank } from "../src/interaction/memory.ts";
import { command,createInteractionRegistry,restoreInteractionWorld,startInteractionWorld } from "../src/interaction/runtime.ts";
import { BEGIN,STATE,WORK,interactionView } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { packet } from "../src/interaction/work.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { mockSettings,requestFor,type TaskPort } from "../src/model/tasks.ts";
import { knownBy } from "../src/story/ledger.ts";
import { sendStoryInput,storyView } from "../src/story/runtime.ts";

// Exercise the shared job/restore machinery directly, without a player connection.
function queue(t:TestContext,at=Date.UTC(2026,11,7,7),threshold?:number){
  const life=interactionLife(),options=interactionOptions();
  life.actors.lead!.traits.trust=threshold===undefined?80:90;
  if(threshold!==undefined){
    const read=options.offers.read as {nodes:{ask:{score:{threshold:number}}}};
    read.nodes.ask.score.threshold=threshold;
  }
  const registry=createInteractionRegistry(life,campusStories(),options);
  const engine=startInteractionWorld(registry,{startMs:at,seed:threshold===undefined?77:9},"jobs");
  const state=()=>interactionView(engine);
  const restore=(snapshot=engine.snapshot())=>restoreInteractionWorld(registry,life,options,snapshot);
  function run(respond:TaskPort["respond"]=r=>interactionMock.respond(r),target=engine,defaults=mockSettings){
    const worker=new InteractionRunner(target,options,{defaults},{mock:{respond}});
    t.after(()=>worker.close());
    return worker;
  }
  return {engine,options,state,restore,run,
    say:(id:string,input:string)=>command(engine,BEGIN,{id,input,actor:"lead"})};
}

test("只转述发给本人的那一条通知，不能借邻近事件补全原因",t=>{
  for(const explain of [true,false]){
    const q=queue(t);
    const notices=["class-canceled",...explain?["closure-explained"]:[]].map(tag=>({actor:"lead",channel:"notified",tag}));
    sendStoryInput(q.engine,{op:"register",request:"privacy",id:"school",definition:{id:"notice",version:1,
      size:"small",entry:"inspection",deadline:10,nodes:{
        inspection:{kind:"objective",start:0,end:1,branches:[{on:"done",tag:"building-inspection",next:"notice"}]},
        notice:{kind:"objective",start:1,end:3,branches:[{on:"done",tag:"class-canceled",observations:notices,next:"completed"}]},
      }}});
    q.engine.advanceVirtual(MINUTE);
    const {memories,timeline}=q.state(),at=q.engine.nowMs;
    const clues=rank(memories.lead!,{actor:"lead",timeline,at},"校舍安全检查",q.options.memory);
    assert.equal(clues.some(({m})=>m.text.includes("校舍安全检查")),explain);
    assert.ok(!memories.friend!.some(m=>m.text.includes("停课")));
    const [lesson]=knownBy(storyView(q.engine),"lead",at);
    sendStoryInput(q.engine,{op:"tell",request:"relay",actor:"lead",to:"friend",observation:lesson!.id});
    const heard=q.state().memories.friend!.at(-1)!.text;
    assert.match(heard,/转述.*取消/);
    assert.doesNotMatch(heard,/检查/);
  }
});

test("两个消费者并行领取，同一人仍逐句交付；跨日积压共享两席并发预算",async t=>{
  for(const backlog of [false,true]){
    const q=queue(t),events:string[]=[];
    let pending=0,peak=0;
    const service:TaskPort["respond"]=async r=>{
      events.push(r.task+":"+(r.data.original??r.data.input));
      peak=Math.max(peak,++pending);
      try{await flush();return await interactionMock.respond(r);}
      finally{pending--;}
    };
    if(backlog)q.engine.advanceVirtual(3*DAY_MS);
    else {q.say("first","你好");q.say("second","还好吗");}
    const a=q.run(service),b=q.run(service);
    await Promise.all([a.run(),b.run()]);
    await a.run();
    assert.equal(pending,0);
    if(backlog){
      assert.equal(peak,2);
      const pages=Object.values(q.state().pages);
      assert.ok(pages.length>1&&pages.every(p=>p.result));
    }else{
      assert.deepEqual(events,["understand:你好","express:你好","understand:还好吗","express:还好吗"]);
      assert.ok(q.state().turns.second!.reply);
    }
  }
});

test("角色自己决定是否接受建议，高信任不能跳过判断，更不能提前完成",async t=>{
  for(const threshold of [100,0]){
    const q=queue(t,undefined,threshold);
    q.say("ask","我建议一起看书。");
    await q.run().run();
    const {id,receipt}=q.state().turns.ask!;
    assert.equal(receipt?.chain,"offer-"+id);
    assert.match(receipt!.disposition,threshold?/不接受/:/我接受了/);
    const {facts}=storyView(q.engine);
    assert.ok(facts.some(f=>f.chain===receipt!.chain&&f.tag===(threshold?"reading-declined":"reading-promised")));
    assert.ok(!facts.some(f=>f.tag==="reading-done"));
  }
});

test("裁剪输入后只允许引用真正送达的记忆，原话与回执不可裁掉",async t=>{
  const q=queue(t);
  Object.assign(q.options.memory,{cueFloor:1,maxChance:1});
  const collect=q.run();
  for(let n=1;n<=5;n++){
    q.say("note-"+n,"读书用的海报颜色记号"+n+"群青"+"，慢慢写".repeat(14));
    await collect.run();
  }
  collect.close();
  q.say("recall","你还记得读书用的海报颜色吗？");
  const contract={timeline:q.state().timeline,id:"u-recall",task:"understand"};
  command(q.engine,WORK,{...contract,attempt:0,op:"claim",refs:[]});
  command(q.engine,WORK,{...contract,attempt:1,op:"result",value:{items:[]},mode:"mock"});
  const state=q.state(),turn=state.turns.recall!,job=state.jobs["v-recall"]!;
  const hidden=turn.frame!.evidence[0]!.ref,full=packet(state,q.options,job);
  const minimal=requestFor({defaults:mockSettings},{...full,data:{...full.data,evidence:[],recent:[]}});
  const inputBudget=Buffer.byteLength(minimal.system+minimal.prompt)+64;
  const sent:unknown[]=[];
  const worker=q.run(async r=>{
    sent.push([r.data.input,r.data.receipt,r.data.evidence,r.data.recent]);
    return {text:JSON.stringify({text:"我想起来了",refs:[hidden]})};
  },q.engine,{...mockSettings,inputBudget});
  await worker.run();
  assert.deepEqual(sent,[[turn.input,turn.receipt!.disposition,[],[]]]);
  assert.equal(q.state().jobs[job.id]!.error,"invalid");
  assert.equal(q.state().turns.recall!.reply,null);
});

for(const stage of ["understand","express"] as const)test(stage+" 租约失效后迟到结果不能覆写新一轮",async t=>{
  const hearing=stage==="understand";
  const q=queue(t,hearing?Date.UTC(2026,11,7,23,59):undefined);
  let entered!:()=>void,release!:(value:{text:string})=>void;
  const launched=new Promise<void>(done=>{entered=done;});
  const held=new Promise<{text:string}>(done=>{release=done;});
  const old=q.run(r=>{if(r.task!==stage)return interactionMock.respond(r);entered();return held;});
  q.say("pending","辛苦啦");
  const working=old.run();
  await launched;
  const id=(hearing?"u-":"v-")+"pending";
  assert.equal(q.state().jobs[id]!.status,"running");
  const target=hearing?q.engine:q.restore();
  if(hearing)target.advanceVirtual(2*MINUTE);
  else{
    old.close();
    const current=q.run(undefined,target);
    current.recoverInterrupted();
    current.retry(id);
    await current.run();
    assert.equal(interactionView(target).jobs[id]!.attempt,2);
    assert.ok(interactionView(target).turns.pending!.reply);
  }
  release({text:hearing?'{"items":[{"kind":"praise","quote":"辛苦啦"}]}':'{"text":"迟到","refs":[]}'});
  await working;
  await flush();
  if(hearing){
    assert.equal(q.state().jobs[id]!.status,"expired");
    assert.equal(q.state().turns.pending!.receipt,null);
    assert.equal(q.state().trust.lead,undefined);
  }else assert.equal(q.state().turns.pending!.reply,null);
  const fresh=interactionView(target),random=target.snapshot().world.random;
  for(const timeline of [fresh.timeline,"unrelated"]){
    command(target,WORK,{op:"result",timeline,id,task:stage,attempt:1,mode:"mock",
      value:hearing?{items:[]}:{text:"不该出现",refs:[]}});
  }
  assert.deepEqual(interactionView(target),fresh);
  assert.deepEqual(target.snapshot().world.random,random);
});

test("无效副作用不入账，后来已有合法回执则不能倒回去补旧话",async t=>{
  const q=queue(t),worker=q.run(r=>r.data.original==="旧问题"?Promise.resolve({
    text:'{"items":[],"delta":100,"op":"tell"}'}):interactionMock.respond(r));
  q.say("old","旧问题");
  await worker.run();
  assert.equal(q.state().jobs["u-old"]!.error,"invalid");
  assert.equal(q.state().turns.old!.receipt,null);
  q.say("current","你好");
  await worker.run();
  const accepted=q.state();
  assert.ok(accepted.turns.current!.receipt);
  worker.retry("u-old");
  await worker.run();
  assert.equal(q.state().jobs["u-old"]!.status,"expired");
  assert.equal(q.state().turns.old!.receipt,null);
  assert.deepEqual(q.state().trust,accepted.trust);
});

test("离线主动意图重新核对时窗，过期无效，有效也只说一次且不虚构来话",async t=>{
  const q=queue(t);
  q.engine.advanceVirtual(610*MINUTE);
  assert.ok(q.state().intents.lead);
  assert.deepEqual(Object.keys(q.state().turns),[]);
  for(const delay of [0,300]){
    const copy=q.restore();
    if(delay)copy.advanceVirtual(delay*MINUTE);
    const worker=q.run(undefined,copy);
    await worker.run();
    await worker.run();
    const state=interactionView(copy),lines=Object.values(state.turns).filter(r=>r.actor==="lead");
    assert.equal(lines.length,delay?0:1);
    if(!delay){
      assert.equal(lines[0]!.input,null);
      assert.ok(lines[0]!.reply);
      assert.equal(state.jobs["u-"+lines[0]!.id],undefined);
    }
  }
});

test("故事只提议未来活动，不能更改历史、直接完成或附送数值",async t=>{
  for(const legal of [false,true]){
    const q=queue(t);
    q.engine.advanceVirtual(17*60*MINUTE);
    const previous=storyView(q.engine).facts;
    const node={id:"after",kind:"activity",use:"read",offerAt:1,window:[720,960],next:{done:"completed"}};
    const candidate={kind:"graph",causes:[],nodes:[legal?node:{...node,delta:200}]};
    await q.run(async r=>r.task==="story"?{text:JSON.stringify({candidate})}:interactionMock.respond(r)).run();
    assert.deepEqual(storyView(q.engine).facts,previous);
    q.engine.advanceVirtual(MINUTE);
    const facts=storyView(q.engine).facts;
    assert.deepEqual(facts.slice(0,previous.length),previous);
    assert.equal(Object.values(q.state().jobs).find(j=>j.task==="story")!.status,legal?"done":"failed");
    const added=facts.filter(f=>f.chain?.startsWith("model-s-"));
    assert.equal(added.some(f=>f.tag==="choice-presented"),legal);
    assert.ok(!added.some(f=>f.tag==="proposal-activity-read-done"));
    if(!legal)assert.deepEqual(added,[]);
  }
});

test("坏的记忆归属、私有字段、跨日证据和丢失唤醒事件都让导入整体失败",async t=>{
  const q=queue(t);
  q.say("check","你好");
  await q.run().run();
  q.engine.advanceVirtual(2*DAY_MS);
  const original=q.engine.snapshot();
  const corruptions:Record<string,(state:InteractionState)=>void>={
    owner:s=>{s.memories.lead![0]!.actor="friend";},
    privateProfile:s=>{s.turns.check!.frame!.profile[2]="幕后检查校舍";},
    invisible:s=>{
      const page=Object.values(s.pages).find(p=>p.frame.evidence.length)!;
      Object.assign(page.frame.evidence[0]!,{privateFact:"不可见"});
    },
    wrongDay:s=>{
      const [a,b]=Object.values(s.pages).filter(p=>p.actor==="lead");
      a!.frame.evidence=b!.frame.evidence;
    },
    missingDelivery:s=>{delete s.jobs["v-check"];},
  };
  for(const [issue,change] of Object.entries(corruptions)){
    const copy=structuredClone(original);
    change(copy.world.attributes[STATE] as InteractionState);
    assert.throws(()=>q.restore(copy),issue);
  }
  const events=original.world.events.filter(e=>e.id!=="interaction.calendar");
  assert.throws(()=>q.restore({...original,world:{...original.world,events}}));
  assert.ok(knownBy(storyView(q.restore()),"lead",q.engine.nowMs).length>0);
});
