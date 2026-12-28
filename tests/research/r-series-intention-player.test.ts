import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import { officialTown } from "../../src/app/town-session.ts";
import { RECEIPT } from "../../src/adapters/r-series-commit.ts";
import { budgetLedger } from "../../src/adapters/r-series-budget-ledger.ts";
import { providerPayload } from "../../src/adapters/provider-api.ts";
import type { LocalIntentionBudget } from "../../src/adapters/r-series-intention-budget.ts";
import { playerRuntime } from "../../src/player/runtime.ts";
import type { TaskPort } from "../../src/model/tasks.ts";
import type { Json } from "../../src/core/json.ts";
import { SPEND_INTENTION_CALL } from "../../src/interaction/intention.ts";
import { memorySources } from "../../src/interaction/memory-sources.ts";
import { programVoiceLines } from "../../src/model/program-voice.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import { readManualSave, readRuntimeCache, writeRuntimeCache } from "../../src/storage/schemas.ts";
import type { StoryState } from "../../src/story/types.ts";
import { bindRecollectionBranch,recallNote } from "../../src/interaction/recollection.ts";
import { recallActionNote } from "../../src/interaction/recollection-action.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";

const config={rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal:true,rSeriesHearing:true,rSeriesIntents:true};
const input="有空要不要去学校图书馆看会儿书？你想待多久就待多久。";
const accepted="行。还是学校图书馆，我挑一段空去坐坐。";
const safe="我现在想先读手边这页。";
const playerBranch="life-00000000000000000000000000000001";
const send=(value:Json)=>({text:JSON.stringify(value)});
const wait=()=>new Promise<void>(resolve=>setImmediate(resolve));
function gate() {
  let release!:()=>void;
  const ready=new Promise<void>(resolve=>{release=resolve;});
  return {ready,release};
}
const proposal=(say:string,decision:"accept"|"none"|"decline"|"undecided")=>
  send({say,refs:[],intention:{decision,offerRef:decision==="none"?null:"read"}});
const reply=(quote:string)=>send({verdict:"match",decision:"accept",offerRef:"read",quote,reason:null});

function fundedFixture(granted=true) {
  let entry:string|null=null, lost=false;
  const ledger=budgetLedger({readAuthority:async()=>entry,async compareAndWrite(expected,next){
    assert.equal(expected,entry);
    entry=next;
    if(lost){lost=false;throw Error("fixture: budget write acknowledged by nobody");}
  }},{id:"player-fixture",stage:"development",opensAt:9000,closesAt:90_000,
    authorization:granted?{reference:"synthetic-fixture-only",currency:"CNY",maxCostMicros:100}:null});
  return {ledger,purpose:"development" as const, loseAcknowledgement(){lost=true;}};
}

function player(service:TaskPort,budget?:LocalIntentionBudget,naturalBoundary=false) {
  const town=officialTown({...config,...naturalBoundary?{rSeriesNaturalBoundary:true}:{}}), seed=town.start(19,"aoniwa");
  seed.advanceVirtual(60*60_000);
  seed.setRate("offline",0);
  let wall=10_000, monotonic=0;
  let source=writeRuntimeCache({checkpointWallMs:wall,timeline:{id:playerBranch,parent:null,forkAt:null},
    snapshot:seed.snapshot()});
  let cas=0;
  let afterWrite:(()=>void|Promise<void>)|undefined;
  let beforeWrite:(()=>void|Promise<void>)|undefined;
  const store={read:()=>source,readAuthority:async()=>source,write(next:string){source=next;},async compareAndWrite(expected:string|null,next:string){
    assert.equal(expected,source);
    if(beforeWrite)await beforeWrite();
    assert.equal(expected,source,"登记期间不能另写旧世界");
    source=next;cas++;
    if(afterWrite)await afterWrite();
  }};
  const start=()=>playerRuntime(new Date(wall),()=>monotonic,store,false,true,undefined,()=>wall,undefined,{turns:30,save:()=>true},
    budget||naturalBoundary?{service,...budget?{budget}:{},...(naturalBoundary?{naturalBoundary:true}:{})}:service);
  const world=start();
  return {world,read:()=>readRuntimeCache(source).snapshot,start,cas:()=>cas,
    advance(ms:number){wall+=ms;monotonic+=ms;world.tick();},
    before(write?:()=>void|Promise<void>){beforeWrite=write;},
    after(write?:()=>void|Promise<void>){afterWrite=write;}};
}
import {heldResponse} from "./held-response.ts";

type Client=ReturnType<typeof player>;
const latest=(p:Client)=>p.world.game!.journal().conversation.at(-1)!;
const say=(p:Client,line=input)=>p.world.interact(g=>g.say(line));
const hearing=()=>send({scope:"personal",items:[{kind:"arrange",quote:input}],social:{signals:[],links:[]}});
const readBack=(p:Client)=>p.read().journal.filter(row=>row.id===RECEIPT);
const valid:TaskPort["respond"]=async r=>r.task==="understand"?hearing():
  r.data.intentionCheck===1?reply(accepted):proposal(accepted,"accept");

for(const forge of [false,true])test("没见过是认知短答，不是赴约许可；夹带预约："+forge,async()=>{
const question="你见过我夹在黑板后面的纸吗？", spoken="没见过呀。";
  const calls:string[]=[];
  const p=player({async respond(r){
    if(r.task==="understand"){
      calls.push("understand");
      return send({scope:"past",items:[],social:{signals:[],links:[]}});
    }
    if(r.data.intentionCheck===1){
      calls.push("verify");
      assert.equal(r.data.said,spoken);
      return send({verdict:"match",decision:"none",offerRef:null,quote:null,reason:null});
    }
    calls.push("draft");
    assert.match(r.system,/自己给得出话就用 say 说原话/u);
    return send({boundary:"unseen",say:spoken,refs:[],intention:forge?{decision:"accept",offerRef:"read"}:{decision:"none",offerRef:null}});
  }},undefined,true);
  try{
    await say(p,question);
    assert.deepEqual(calls,forge?["understand","draft"]:["understand","draft","verify"]);
    assert.equal(latest(p).reply?.text??null,forge?null:spoken);
    const {active}=p.read().world.attributes["story.world"] as StoryState;
    assert.ok(!Object.keys(active).some(id=>id.startsWith("offer-dialogue-")));
  }finally{p.world.close();}
});

test("边界短答不会重抽；听说的事留在对话，不转成实践来源",async()=>{
  const rumors="听说昨晚桥底落下了一把银钥匙。";
  const queries=["楼梯间那把灰伞是谁的？","车站背面换了张什么海报？",rumors,"她夹在书套里那张票写的是什么？","你知道窗外是哪户人家挂了铃吗？"];
  const failed="屋檐下那只纸盒后来放哪儿了？", next="我刚才问了好几件事。";
  const calls:string[]=[];
  let current="", wire:unknown;
  const p=player({async respond(r){
    calls.push(r.task);
    if(r.task==="understand")return send({scope:"personal",items:current===rumors?[{kind:"inform",quote:rumors}]:[],social:{signals:[],links:[]}});
    assert.equal(r.data.intentionCheck,undefined);
    if(current===failed)throw Error("fixture: provider disconnected before any reply");
    if(current===next)wire=JSON.parse(JSON.stringify(providerPayload({protocol:"responses",baseURL:"http://127.0.0.1/v1"},
      r.settings.model,r.system,r.prompt,r.settings.maxOutput,r.history).body));
    return send({unknown:true,intention:{decision:"none",offerRef:null}});
  }},undefined,true);
  const ask=(query:string)=>{current=query;return say(p,query);};
  const last=()=>Object.values((p.read().world.attributes["interaction.world"] as InteractionState).turns).at(-1)!;
  const audit=()=>readBack(p).map(row=>JSON.stringify(row.payload));
  try{
    const originals=[];
    const texts:string[]=[];
    for(const line of queries){
      const delivered=await ask(line),record=last();
      assert.ok(record.reply?.programVoice?.kind==="unknown");
      assert.deepEqual([record.reply.text,record.reply.refs],[delivered.text,[]]);
      assert.ok(programVoiceLines.some(v=>v.kind==="unknown"&&v.text===delivered.text));
      assert.notEqual(texts.at(-1),delivered.text);
      texts.push(delivered.text);originals.push(record);
    }
    assert.deepEqual(calls,queries.flatMap(()=>["understand","express"]));
    const original=originals.at(-1)!,bytes=JSON.stringify(original.reply),receipts=audit(),writes=p.cas();
    await p.world.interact(g=>g.retryConversation(original.id));
    assert.deepEqual([JSON.stringify(last().reply),audit(),p.cas()],[bytes,receipts,writes]);
    const disconnect=await ask(failed),outage=latest(p);
    assert.deepEqual([disconnect.speaker,outage.reply],["观察",null]);
    await ask(next);
    const rows=(wire as {input:{role:string;content:string}[]}).input;
    const heard=rows.filter(x=>x.role==="assistant").map(x=>{
      const {source,text,speaker,to}=JSON.parse(x.content);
      return [source,text,speaker,to];
    });
    assert.deepEqual(heard,texts.map(text=>["program",text,"lead","external-voice"]));
    assert.doesNotMatch(JSON.stringify(rows),/纸盒|provider disconnected/);
    assert.deepEqual(calls,[...queries,failed,next].flatMap(()=>["understand","express"]));
    const reopen=p.start();
    try {
      const saved=readManualSave(reopen.save()), restored=saved.world.attributes["interaction.world"] as InteractionState;
      assert.equal(JSON.stringify(restored.turns[original.id]!.reply),bytes);
      const t=officialTown({...config,rSeriesNaturalBoundary:true});
      const st=saved.world.attributes["story.world"] as StoryState, timeline={id:playerBranch,parent:null,forkAt:null};
      const scope={branch:playerBranch,actor:"lead",at:saved.world.nowMs,observationCursor:st.nextObservation,
        memoryCursor:restored.memories.lead!.length};
      const scoped=(purpose:"dialogue"|"practice")=>memorySources({snapshot:saved,timeline},{...scope,purpose},t.config.life,t.options).items;
      const evidence=scoped("dialogue"), mentioned=evidence.filter(x=>x.text.includes("银钥匙"));
      assert.deepEqual(mentioned.map(m=>m.channel),["heard"]);
      assert.ok(mentioned.every(m=>m.roots.every(r=>r.kind==="utterance")));
      for(const item of evidence){
        assert.doesNotMatch(item.text,/provider disconnected/);
        if(item.utterance?.turn===outage.id)assert.equal(item.channel,"heard");
      }
      for(const item of scoped("practice")){
        assert.ok(!item.utterance);
        assert.doesNotMatch(item.text,/银钥匙|纸盒|provider disconnected/);
      }
      const output=process.env.SHOUJO_PROGRAM_UNKNOWN_EVIDENCE;
      if(output)await writeFile(output,JSON.stringify({externalRequests:0,originals:originals.map(({id,input,reply})=>({id,input,reply})),
        outage:{heard:failed,result:disconnect,roleReply:outage.reply},retryByteIdentical:true,reopenByteIdentical:true,
        wire,heardOnly:mentioned,receipts:receipts.map(s=>JSON.parse(s)),calls},null,2)+"\n",{flag:"wx"});
    }
    finally {reopen.close();}
  } finally {p.world.close();}
});

test("从有回想选择的暂停档两次启动，切观察不重抽",()=>{
  const town=officialTown({...config,rSeriesLife:localLifeMechanisms,rSeriesSocial:"revisions",rSeriesRecall:"active",
    rSeriesRecallDomains:true,rSeriesMemoryRevisions:true,rSeriesRecallBias:"ordinary-apply",rSeriesRecallBudget:"afternoon_slot"});
  const e=town.start(19), cut=Date.UTC(2026,11,12,13,4);
  const branch="life-00000000000000000000000000002219", wall=10_000;
  bindRecollectionBranch(e,branch);e.advanceVirtual(cut-e.nowMs);e.setRate("offline",0);e.setPaused(true);
  const acts=new Set([recallNote,recallActionNote,"life.action"]);
  const wanted=e.snapshot().journal.filter(j=>acts.has(j.id));
  assert.ok(wanted.some(j=>j.id===recallActionNote&&j.atMs===cut));
  let requests=0, raw=writeRuntimeCache({snapshot:e.snapshot(),checkpointWallMs:wall,timeline:{id:branch,parent:null,forkAt:null}});
  const store={read:()=>raw,write(next:string){raw=next;}};
  const fixture={recallChoices:true as const,service:{async respond(){requests++;throw Error("此路径不应推理");}}};
  const open=()=>playerRuntime(new Date(wall),()=>0,store,false,true,undefined,()=>wall,
    undefined,{turns:30,save:()=>true},fixture,"revisions");
  for(const changeView of [true,false]){
    const p=open();
    try{
      assert.equal(p.observe().time,cut);
      if(changeView)p.setTransparent(true);
      const {journal}=readManualSave(p.save());
      assert.deepEqual(journal.filter(j=>acts.has(j.id)),wanted);
      assert.equal(requests,0);
    }finally{p.close();}
  }
});

test("独立核对期间可走时，原子提交期间冻结；界面只在耐久写入以后展示",async()=>{
  const verify=heldResponse<ReturnType<typeof reply>>(),writing=gate(),phases:string[]=[];
  const p=player({async respond(r){
    if(r.task==="understand"){phases.push("understand");return hearing();}
    if(r.data.intentionCheck===1){phases.push("verify");return verify.respond(r);}
    phases.push("draft");
    const windows=r.data.intentionWindows as {ref:string}[];
    assert.ok(Array.isArray(r.data.intentionOffers)&&r.data.intentionOffers.length===1);
    assert.deepEqual(windows.map(w=>w.ref),["read"]);
    assert.deepEqual(Object.keys(windows[0]!).sort(),["end","ref","start"]);
    assert.deepEqual(readBack(p),[]);
    return proposal(accepted,"accept");
  }});
  p.before(()=>writing.ready);
  const work=say(p);
  try{
    const req=await verify.reached(work);
    assert.deepEqual(phases,["understand","draft","verify"]);
    assert.deepEqual([req.data.heard,req.data.said,(req.data.permittedSlot as {place:string}).place],[input,accepted,"library"]);
    assert.deepEqual([req.data.intention,req.data.intentionWindows,req.history],[undefined,undefined,undefined]);
    assert.doesNotMatch(req.system,/朝仓澪/);
    for(const [delta,elapsed] of [[2000,2000],[1000,0]] as const){
      const clock=p.world.observe().time;
      p.advance(delta);
      assert.deepEqual([p.world.observe().time,latest(p).reply,p.cas()],[clock+elapsed,null,0]);
      if(elapsed){verify.answer(reply(accepted));await wait();}
    }
    assert.throws(()=>p.world.submit({type:"pause",paused:true}),/写入/);
    writing.release();
    assert.deepEqual(await work,{speaker:"少女",text:accepted,accepted:true});
    assert.deepEqual([p.cas(),latest(p).reply?.text,readBack(p).length],[1,accepted,1]);
    const attrs=p.read().world.attributes;
    const turn=Object.values((attrs["interaction.world"] as InteractionState).turns).at(-1)!;
    const terms=turn.intentDelivery!.terms!;
    const slot=(attrs["story.world"] as StoryState).active[terms.chain]?.slot;
    assert.deepEqual([turn.reply?.mode,terms.place,slot?.place],["mock","library","library"]);
    const opened=p.start();
    try{assert.equal(opened.game!.journal().conversation.at(-1)?.reply?.text,accepted);}finally{opened.close();}
  }finally{writing.release();p.world.close();}
});

const question="这会儿冷吗？",bad="好，我明天一定到学校图书馆等你。";
const phases=["understand","express","verify","repair","repair_verify"];
for(const mode of ["journal","funded","retry"] as const)test("冲突修复必须再核，五次上限包含断线重试："+mode,async()=>{
  const budget=mode==="journal"?undefined:fundedFixture(),seen:string[]=[];
  const p=player({async respond(r){
    const phase=r.task==="understand"?"understand":r.data.intentionCheck===1?
      (r.data.said===bad?"verify":"repair_verify"):r.data.intentionRepair?"repair":"express";
    const attempt=budget&&(await budget.ledger.read()).budget.opportunities[0]!.attempts.at(-1)!;
    seen.push(attempt?.kind??phase);
    if(phase==="understand"){
      if(mode==="retry"&&attempt?.kind==="understand")throw Error("fixture: one transport failure");
      return send({scope:"personal",items:[],social:{signals:[],links:[]}});
    }
    if(phase==="verify")return send({verdict:"conflict",decision:"accept",offerRef:null,reason:"participant",quote:"到学校图书馆等你"});
    if(phase==="repair_verify")return send({verdict:"match",decision:"none",offerRef:null,reason:null,quote:null});
    if(phase==="repair")assert.match(r.prompt,/不能替另一位当事人/);
    return proposal(phase==="repair"?safe:bad,"none");
  }},budget);
  try{
    const outcome=await say(p,question);
    assert.deepEqual(seen,mode==="retry"?["understand","transport_retry","express","verify","repair"]:phases);
    if(budget){
      const root=(await budget.ledger.read()).budget.opportunities[0]!;
      const check=root.attempts.find(a=>a.kind==="verify")?.result;
      assert.deepEqual([check?.verdict,check?.conflictReason],["semantic_conflict","不能替另一位当事人作决定"]);
      if(mode==="retry"){
        assert.equal(root.attempts[0]?.result?.verdict,"transport_failure");
        assert.equal(root.attempts[1]?.retryOf,root.attempts[0]?.id);
      }
    }else{
      const charged=p.read().journal.filter(h=>h.id===SPEND_INTENTION_CALL);
      assert.deepEqual(charged.map(h=>(h.payload as {phase:string}).phase),phases);
    }
    if(mode==="retry"){
      assert.equal(outcome.speaker,"观察");assert.match(outcome.text,/核对已到上限/);
    }else assert.equal(outcome.text,safe);
    assert.equal(p.cas(),mode==="retry"?0:1);
    for(const visible of [JSON.stringify(p.world.game!.journal().conversation),p.world.save()])assert.doesNotMatch(visible,/明天一定/);
  }finally{p.world.close();}
});

test("核对不确定：重试仍沿用原次数，不替本人接话",async()=>{
  let count=0;
  const p=player({async respond(r){
    count++;
    if(r.data.intentionCheck===1)return send({verdict:"unknown",decision:"none",offerRef:null,quote:null,reason:null});
    return valid(r);
  }});
  try{
    const result=await say(p);
    assert.equal(result.speaker,"观察");assert.match(result.text,/含义未能确认/);
    await p.world.interact(g=>g.retryConversation(latest(p).id));
    assert.deepEqual([count,p.cas(),latest(p).reply],[3,0,null]);
    assert.match(latest(p).delivery,/核对已到上限/);
  }finally{p.world.close();}
});

test("普通闲聊和主动沉默不核对；重开有沉默记录而没有预约",async()=>{
  let checks=0;
  const p=player({async respond(r){
    if(r.task==="understand")return send({scope:"personal",items:[{kind:"arrange",quote:input}],social:{signals:[],links:[]}});
    if(r.data.intentionCheck===1){checks++;assert.fail("闲聊和零文字沉默不需另一份模型回复");}
    if(r.data.input===input) {
      assert.equal(r.data.intentionMayKeepSilent,true);
      return send({silence:true});
    }
    return proposal("嗯，风有点凉。","none");
  }});
  try{
    assert.equal((await say(p,"早安")).text,"嗯，风有点凉。");
    assert.deepEqual(await say(p),{speaker:"观察",text:"澪没有开口。",accepted:true});
    assert.equal(checks,0);
    const restored=p.start();
    try{
      const line=restored.game!.journal().conversation.at(-1)!;
      assert.deepEqual([line.reply,line.delivery],[null,"澪没有开口。"]);
      const {active}=p.read().world.attributes["story.world"] as StoryState;
      assert.ok(Object.keys(active).every(id=>!id.startsWith("offer-talk-")));
    }finally{restored.close();}
  }finally{p.world.close();}
});

test("写入后传回确认失败，当前页不能用未确认副本抹掉实际落盘内容",async()=>{
  const p=player({respond:valid});
  try{
    p.after(()=>{throw Error("传给旧页前断开");});
    assert.match((await say(p)).text,/没有确认写入/);
    assert.deepEqual([latest(p).reply,p.world.canRecoverCache],[null,false]);
    p.world.checkpoint(true);
    assert.equal(readBack(p).length,1);
    const opened=p.start();
    try{
      const saved=readManualSave(opened.save());
      assert.equal(opened.game!.journal().conversation.at(-1)?.reply?.text,accepted);
      assert.equal(saved.journal.filter(h=>h.id===RECEIPT).length,1);
    }finally{opened.close();}
  }finally{p.world.close();}
});

test("请求预算按完整多轮包络先扣后发，核对与原表达同根",async()=>{
  const budget=fundedFixture(), calls:string[]=[];
  const p=player({async respond(r){
    const s=await budget.ledger.read(), attempt=s.budget.opportunities.at(-1)!.attempts.at(-1)!;
    assert.equal(attempt.result,undefined,"提供商接到请求前已有未结算扣账");
    const {body,outputTokens}=providerPayload({protocol:"chat",baseURL:"http://127.0.0.1/v1"},r.settings.model,
      r.system,r.prompt,r.settings.maxOutput,r.history);
    assert.equal(attempt.reserved.inputTokens,Buffer.byteLength(JSON.stringify(body)));
    assert.equal(attempt.reserved.outputTokens,outputTokens);
    calls.push(attempt.kind);
    if(calls.length===1)p.advance(200);
    if(calls.length===4) {
      assert.ok(r.history?.some(m=>m.role==="user"&&m.content.includes(input)));
      assert.ok(r.history?.some(m=>m.role==="assistant"&&m.content.includes(accepted)));
      return send({say:safe,refs:[],intention:{decision:"none",offerRef:null}});
    }
    const bodyResult=r.task==="understand" ? send({scope:"personal",items:[{kind:"arrange",quote:input}],social:{signals:[],links:[]}}) :
      r.data.intentionCheck===1 ? reply(accepted) : proposal(accepted,"accept");
    return {...bodyResult,usage:{input:200,output:40}};
  }},budget);
  try{
    assert.equal((await say(p)).text,accepted);
    const {budget:book,roots,used}=await budget.ledger.read();
    assert.deepEqual(calls,phases.slice(0,3));
    assert.deepEqual(Object.values(roots).map(r=>[r.openedAt,r.branch,r.actor]),[[10000,playerBranch,"lead"]]);
    assert.deepEqual(book.opportunities.map(o=>[o.attempts.map(a=>a.startedAt),o.terminal?.outcome]),
      [[[10000,10200,10200],"delivered"]]);
    assert.deepEqual(used,{requests:3,inputTokens:600,outputTokens:120,costMicros:0,unknownReceipts:0});
    assert.deepEqual([readBack(p).length,p.read().journal.filter(h=>h.id===SPEND_INTENTION_CALL).length],[1,0]);
    assert.equal((await say(p,"早安")).text,safe);
    assert.equal((await budget.ledger.read()).used.requests,4);
  }finally{p.world.close();}
});

for(const missing of [true,false])test("无授权或预算确认丢失，重开不能重复发请求："+missing,async()=>{
  const budget=fundedFixture(!missing);
  if(!missing)budget.loseAcknowledgement();
  let calls=0;
  const p=player({async respond(){calls++;return send({});}},budget);
  const result=await say(p),id=latest(p).id;
  p.world.close();
  assert.equal(result.speaker,"观察");
  assert.match(result.text,missing?/没有可用的试验额度/:/没有确认写入/);
  const reopened=p.start();
  try{
    await reopened.interact(g=>g.retryConversation(id));
    assert.deepEqual([calls,p.cas(),reopened.game!.journal().conversation.at(-1)?.reply],[0,0,null]);
    const {used,budget:book}=await budget.ledger.read();
    assert.deepEqual([used.requests,used.unknownReceipts],missing?[0,0]:[1,1]);
    assert.equal(book.opportunities[0]?.terminal?.outcome,missing?"budget_authorization_missing":undefined);
  }finally{reopened.close();}
});

for(const mode of ["pause","suspend","budget-suspend","budget-timeout"] as const)
test("独立核对晚到不补发："+mode,async()=>{
  const budget=mode.startsWith("budget")?fundedFixture():undefined;
  const gate=heldResponse<{text:string;usage:{input:number;output:number}}>();
  const p=player({respond:r=>r.data.intentionCheck===1?gate.respond(r):valid(r)},budget);
  const task=say(p),request=await gate.reached(task);
  const timeout=mode==="budget-timeout";
  if(timeout)p.advance(45_000);
  else if(mode==="pause")p.world.submit({type:"pause",paused:true});
  else p.world.suspend();
  if(!budget)assert.equal(request.signal?.aborted,true);
  gate.answer({...reply(accepted),usage:{input:300,output:32}});
  assert.equal((await task).speaker,"观察");
  if(!timeout)await p.world.settled();
  assert.deepEqual([p.cas(),latest(p).reply],[0,null]);
  const owner=latest(p).id;
  p.world.close();
  if(!budget)return;
  const root=(await budget.ledger.read()).budget.opportunities[0]!,result=root.attempts[2]?.result;
  assert.deepEqual([result?.verdict,result?.actual?.outputTokens,root.terminal?.outcome],
    ["canceled",timeout?32:undefined,timeout?"timeout":"interrupted"]);
  const reopened=p.start();
  try{
    await reopened.interact(g=>g.retryConversation(owner));
    assert.equal(reopened.game!.journal().conversation.at(-1)?.reply,null);
    assert.equal((await budget.ledger.read()).used.requests,3);
  }finally{reopened.close();}
});
