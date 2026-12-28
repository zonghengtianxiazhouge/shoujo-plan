import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { json } from "../src/core/json.ts";
import { interactionLife, interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { createInteractionRegistry, startInteractionWorld, restoreInteractionWorld, command } from "../src/interaction/runtime.ts";
import { interactionView as view, BEGIN, WORK } from "../src/interaction/state.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { mockSettings } from "../src/model/tasks.ts";
import type { TaskPort, TaskRequest } from "../src/model/tasks.ts";
import { createStoryRegistry, startStoryWorld, storyView, sendStoryInput } from "../src/story/runtime.ts";
import { campusLife } from "../src/content/story-lab.ts";
import { HOUR, MINUTE } from "../src/life/types.ts";
import { writeManualSave, readManualSave } from "../src/storage/schemas.ts";
import { knownBy } from "../src/story/ledger.ts";
import type { Choice } from "../src/interaction/types.ts";

const start = { seed:20261201, startMs:Date.UTC(2026,11,7,7) };
function lab(trust = 21, window = 240) {
  const life = interactionLife(), options = interactionOptions();
  life.actors.lead!.traits.trust = trust;
  options.replyWindowMin = window;
  const registry = createInteractionRegistry(life,campusStories(),options);
  const engine = startInteractionWorld(registry,start);
  const begin = (id: string, input: string, pick: Choice | null = null, actor="lead") =>
    command(engine,BEGIN,{id,input,actor,choice:pick});
  const runner = (port: TaskPort = interactionMock, timeout = 2000) => new InteractionRunner(engine,options,
    {defaults:{...mockSettings,timeoutMs:timeout}}, {mock:port});
  return {engine,life,options,registry,begin,runner};
}
function latch<T>() { let resolve!: (v:T) => void; const promise = new Promise<T>(r => {resolve=r}); return {promise, resolve}; }

type Lab=ReturnType<typeof lab>;
function checkpoint({life,registry,options,engine}:Lab){
  const payload=writeManualSave(engine.snapshot());
  const other=restoreInteractionWorld(registry,life,options,readManualSave(payload));
  assert.deepEqual(other.snapshot(),engine.snapshot());
  return other;
}
function wire(l:Lab,respond:TaskPort["respond"]=q=>interactionMock.respond(q),ms=2000){
  const sent:TaskRequest[]=[];
  const service=l.runner({async respond(q){sent.push(q);return respond(q);}},ms);
  async function chat(...args:Parameters<Lab["begin"]>){
    l.begin(...args);
    await service.run();
    return view(l.engine).turns[args[0]]!;
  }
  return {chat,service,sent};
}

test("收到一句话才理解一次，相同键重试不多发；假设性转述没有动作权限",async t=>{
  const l=lab(70);
  l.engine.advanceVirtual(2*HOUR);
  const observations=json(storyView(l.engine).observations);
  const {chat,service,sent}=wire(l,async q=>
    q.task==="understand"&&String(q.data.original).includes("转述")?
      {text:JSON.stringify({items:[{kind:"request",quote:"转述"}]})}:interactionMock.respond(q));
  t.after(()=>service.close());
  assert.deepEqual((await chat("quiet","一起听雨吧")).receipt!.meanings,[]);
  const {meanings,moodChange,trustChange}=(await chat("kind","辛苦啦，我答应明天等你。")).receipt!;
  assert.deepEqual(meanings.map(m=>m.kind),["care","promise"]);
  assert.ok(moodChange>0&&trustChange>0);
  const quote="如果我说‘转述’，你会怎么理解？";
  const first=await chat("quoted",quote);
  assert.deepEqual(await chat("quoted",quote),first);
  assert.throws(()=>l.begin("quoted","另一个输入"));
  assert.deepEqual(sent.map(x=>x.task),Array(3).fill(["understand","express"]).flat());
  assert.deepEqual(storyView(checkpoint(l)).observations,observations);
});

test("通知先归本人；重发、越权编号不增加转述，模型看不到幕后事实",async t=>{
  const l=lab(70), {engine}=l;
  sendStoryInput(engine,{op:"register",id:"notice-test",request:"notice-start",definition:
    {id:"public-notice",version:1,entry:"secret",deadline:20,size:"small",nodes:{
      secret:{kind:"objective",start:0,end:1,branches:[{on:"done",tag:"secret-inspection",next:"notify"}]},
      notify:{kind:"objective",start:1,end:3,branches:[{on:"done",tag:"class-canceled",next:"completed",
        observations:[{actor:"lead",tag:"class-canceled",channel:"notified"}]}]}
    }}});
  engine.advanceVirtual(2*MINUTE);
  const known=knownBy(storyView(engine),"lead",engine.nowMs).find(x=>x.tag==="class-canceled")!;

  const {service,sent,chat}=wire(l);
  t.after(()=>service.close());
  const friend=()=>knownBy(storyView(engine),"friend",engine.nowMs);
  await chat("ask","她知道停课的原因了吗？");
  assert.deepEqual(friend(),[]);
  const relay:Choice={type:"relay",to:"friend",observation:known.id};
  for(const [id,observation,outcome] of [["badref","k-623",/没有收到过/],["relay",known.id,/已经转述/],["again",known.id,/先前已收到/]] as const){
    const record=await chat(id,"请帮我转述那条通知。",{...relay,observation});
    assert.match(record.receipt!.disposition,outcome);
    assert.equal(friend().length,id==="badref"?0:1);
  }
  const restored=checkpoint(l);
  assert.deepEqual(knownBy(storyView(restored),"friend",restored.nowMs).map(({tag,channel,from})=>[tag,channel,from]),
    [["class-canceled","told","lead"]]);
  for(const request of sent)assert.doesNotMatch(JSON.stringify(request.data),/secret-inspection|closureDraft|幕后|f-\d/);
});

test("有了转述许可，本人仍能拒绝",async t=>{
  const l=lab(), {service}=wire(l);
  t.after(()=>service.close());
  l.engine.advanceVirtual(2*HOUR);
  l.begin("refusal","请转述",{type:"relay",observation:"k-0",to:"friend"});
  l.engine.advanceVirtual(80*MINUTE);
  await service.run();
  assert.match(view(l.engine).turns.refusal!.receipt!.disposition,/不愿/);
});

test("问句不能排约；明确选择后只建故事，读档推进才等到结果",async t=>{
  const l=lab(70),{service,chat}=wire(l);
  t.after(()=>service.close());
  const line="我们一起看书吗？";
  assert.equal((await chat("ask",line)).receipt!.chain,null);
  const receipt=(await chat("offer",line,{type:"offer",key:"read"})).receipt!;
  const key="offer-offer";
  assert.equal(receipt.chain,key);
  assert.match(receipt.disposition,/接受|未确定/);
  const fork=checkpoint(l), at=storyView(fork);
  assert.ok(at.active[key]||at.archive[key]);
  assert.equal(at.facts.some(f=>f.tag==="reading-done"),false);
  for(const e of [fork,l.engine])e.advanceVirtual(8*HOUR);
  assert.ok(storyView(fork).archive[key]);
  assert.deepEqual(fork.snapshot(),l.engine.snapshot());
});

for(const trust of [10,70])test("上课时的回应窗口按关系决定，等待不多答，信任="+trust,async t=>{
  const l=lab(trust),{service,sent,chat}=wire(l);
  t.after(()=>service.close());
  l.engine.advanceVirtual(130*MINUTE);
  await chat("class","你好");
  assert.equal(view(l.engine).jobs["u-class"]!.status,trust===70?"done":"waiting");
  l.engine.advanceVirtual(60*MINUTE);
  await service.run();
  assert.ok(view(l.engine).turns.class!.reply);
  assert.equal(sent.filter(x=>x.task==="understand").length,1);
});

test("表达引用幽灵记忆时只重试表达，不重算听取和信任；无模型重放到同一份存档",async t=>{
  const l=lab(70);
  let reject=true;
  const {service,sent,chat}=wire(l,async q=>reject&&q.task==="express"?
    {text:'{"text":"偷看","refs":["m-ghost"]}'}:interactionMock.respond(q));
  t.after(()=>service.close());
  await chat("fail","辛苦啦！");
  function hearing(){
    const state=view(l.engine), {receipt,rolls}=state.turns.fail!;
    return json({receipt,rolls,trust:state.trust.lead});
  }
  const failed=view(l.engine).jobs["v-fail"]!,once=hearing();
  assert.deepEqual([failed.status,failed.error],["failed","invalid"]);
  reject=false;
  service.retry("v-fail");
  await service.run();
  assert.deepEqual(hearing(),once);
  assert.deepEqual(sent.map(x=>x.task),["understand","express","express"]);
  const recorded=checkpoint(l).snapshot(), replay=startInteractionWorld(l.registry,start);
  for(const h of recorded.journal){
    if(h.kind!=="behavior"||![WORK,BEGIN].includes(h.id))continue;
    replay.advanceVirtual(h.atMs-replay.nowMs);
    command(replay,h.id,h.payload);
  }
  assert.deepEqual(replay.snapshot(),recorded);
});

test("一人超时不阻塞同学；恢复在途工作后独立重试，两边均不接收旧答复",async t=>{
  const l=lab(70), entered=latch<void>(), delayed=latch<{text:string}>();
  let block=true;
  const {service}=wire(l,async q=>{
    if(block&&q.task==="understand"&&q.data.original==="一号"){
      entered.resolve();
      return delayed.promise;
    }
    return interactionMock.respond(q);
  },50);
  t.after(()=>service.close());
  l.begin("one","一号");l.begin("two","你好",null,"friend");
  const round=service.run();
  await entered.promise;
  l.engine.advanceVirtual(2*MINUTE);
  const inFlight=writeManualSave(l.engine.snapshot());
  await round;
  const failed=view(l.engine);
  assert.equal(failed.jobs["u-one"]!.error,"timeout");
  assert.ok(failed.turns.two!.reply);
  block=false;
  const fork=restoreInteractionWorld(l.registry,l.life,l.options,readManualSave(inFlight));
  const other=new InteractionRunner(fork,l.options,{defaults:mockSettings},{mock:interactionMock});
  t.after(()=>other.close());
  other.recoverInterrupted();
  for(const [e,r] of [[l.engine,service],[fork,other]] as const){
    r.retry("u-one");await r.run();
    assert.ok(view(e).turns.one!.reply);
  }
  const copies=()=>[l.engine,fork].map(e=>writeManualSave(e.snapshot()));
  const before=copies();
  delayed.resolve({text:'{"items":[{"kind":"praise","quote":"一号"}]}'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(copies(),before);
});

test("三天离线形成六页独立冻结资料，补写每页一次，不能载入纯故事世界",async t=>{
  const l=lab(70), {service,chat}=wire(l);
  await chat("earlier","辛苦啦。");
  service.close();
  l.engine.advanceVirtual(DAY_MS);
  const first=Object.entries(view(l.engine).pages).find(([,p])=>p.actor==="lead")!;
  assert.equal(first[1].result,null);
  l.begin("future","明天的新暗号仙人掌");
  l.engine.advanceVirtual(2*DAY_MS);
  const fork=checkpoint(l);
  const {service:writer,sent}=wire({...l,engine:fork,runner:(port=interactionMock)=>new InteractionRunner(fork,l.options,{defaults:mockSettings},{mock:port})});
  t.after(()=>writer.close());
  await writer.run();
  const pages=view(fork).pages;
  assert.deepEqual(pages[first[0]]!.frame,first[1].frame);
  assert.doesNotMatch(JSON.stringify(pages[first[0]]!.frame),/仙人掌/);
  assert.equal(Object.keys(pages).length,6);
  assert.ok(Object.values(pages).every(p=>p.result?.mode==="mock"&&p.result.diary.trim()));
  await writer.run();
  assert.deepEqual(view(fork).pages,pages);
  assert.equal(sent.filter(q=>q.task==="daily").length,6);
  const stories=startStoryWorld(createStoryRegistry(campusLife(),campusStories()),start);
  stories.advanceVirtual(2*DAY_MS);
  assert.throws(()=>restoreInteractionWorld(l.registry,l.life,l.options,stories.snapshot()));
});
