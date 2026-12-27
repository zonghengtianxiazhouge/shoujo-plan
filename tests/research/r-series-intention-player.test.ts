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

test("本人没见过的原话可通过正式玩家核验；知情边界不能冒充同意赴约",async()=>{
  const question="你见过我夹在黑板后面的纸吗？", spoken="没见过呀。";
  for(const forge of [false,true]){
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
    try {
      await p.world.interact(g=>g.say(question));
      assert.deepEqual(calls,forge?["understand","draft"]:["understand","draft","verify"]);
      assert.equal(p.world.game!.journal().conversation.at(-1)?.reply?.text??null,forge?null:spoken);
      const story=p.read().world.attributes["story.world"] as StoryState;
      assert.ok(Object.keys(story.active).every(key=>!key.startsWith("offer-dialogue-")));
    } finally {p.world.close();}
  }
});

test("严格未知有不同实送，已送不重抽；下一轮原生出站保留程序原话，来话和断线不是亲历",async()=>{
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
  const state=()=>p.read().world.attributes["interaction.world"] as InteractionState;
  const latest=()=>Object.values(state().turns).at(-1)!;
  try {
    const originals=[];
    for(const query of queries){
      current=query;
      const delivered=await p.world.interact(g=>g.say(query)), original=latest();
      assert.equal(original.reply?.programVoice?.kind,"unknown");
      assert.equal(original.reply.text,delivered.text);
      assert.deepEqual(original.reply.refs,[]);
      originals.push(original);
    }
    const texts=originals.map(row=>row.reply!.text);
    assert.ok(texts.every(s=>programVoiceLines.some(line=>line.kind==="unknown"&&line.text===s)));
    assert.ok(texts.every((s,i)=>i===0||s!==texts[i-1]),JSON.stringify(texts));
    assert.deepEqual(calls,queries.flatMap(()=>["understand","express"]));
    const original=originals.at(-1)!, bytes=JSON.stringify(original.reply), writes=p.cas();
    const receipts=p.read().journal.filter(row=>row.id===RECEIPT).map(row=>JSON.stringify(row.payload));
    await p.world.interact(g=>g.retryConversation(original.id));
    assert.equal(JSON.stringify(latest().reply),bytes);
    assert.equal(p.cas(),writes);
    assert.deepEqual(p.read().journal.filter(row=>row.id===RECEIPT).map(row=>JSON.stringify(row.payload)),receipts);

    current=failed;
    const disconnect=await p.world.interact(g=>g.say(failed));
    assert.equal(disconnect.speaker,"观察");
    const outage=p.world.game!.journal().conversation.at(-1)!;
    assert.equal(outage.reply,null);

    current=next;
    await p.world.interact(g=>g.say(next));
    const payload=wire as {input:{role:string;content:string}[]};
    const assistants=payload.input.filter(row=>row.role==="assistant").map(row=>JSON.parse(row.content));
    assert.deepEqual(assistants.map(({source,text,speaker,to})=>({source,text,speaker,to})),texts.map(text=>
      ({source:"program",text,speaker:"lead",to:"external-voice"})));
    assert.doesNotMatch(JSON.stringify(payload.input),/纸盒|provider disconnected/u);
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
      assert.equal(mentioned.length,1);
      assert.equal(mentioned[0]!.channel,"heard");
      assert.ok(mentioned[0]!.roots.every(r=>r.kind==="utterance"));
      assert.ok(!evidence.some(x=>x.text.includes("provider disconnected")||x.utterance?.turn===outage.id&&x.channel!=="heard"));
      assert.ok(!scoped("practice").some(x=>x.utterance||/银钥匙|纸盒|provider disconnected/u.test(x.text)));
      const output=process.env.SHOUJO_PROGRAM_UNKNOWN_EVIDENCE;
      if(output)await writeFile(output,JSON.stringify({externalRequests:0,originals:originals.map(({id,input,reply})=>({id,input,reply})),
        outage:{heard:failed,result:disconnect,roleReply:outage.reply},retryByteIdentical:true,reopenByteIdentical:true,
        wire,heardOnly:mentioned,receipts:receipts.map(s=>JSON.parse(s)),calls},null,2)+"\n",{flag:"wx"});
    }
    finally {reopen.close();}
  } finally {p.world.close();}
});

test("本机动作试验走实际玩家存读路径；暂停、切观察和关闭都不重抽本人回想",()=>{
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
  const first=open();
  try {
    assert.equal(first.observe().time,cut);
    first.setTransparent(true);
    assert.deepEqual(readManualSave(first.save()).journal.filter(j=>acts.has(j.id)),wanted);
  } finally {first.close();}
  const again=open();
  try {
    assert.equal(again.observe().time,cut);
    assert.deepEqual(readManualSave(again.save()).journal.filter(j=>acts.has(j.id)),wanted);
    assert.equal(requests,0);
  } finally {again.close();}
});

test("同一玩家任务：先独立核对，原游戏仍可推进，耐久确认才同时展示原话和排期",async()=>{
  const verify=gate(),writing=gate(),phases:string[]=[];
  const p=player({async respond(r){
    if(r.task==="understand"){phases.push("understand");return send({scope:"personal",items:[{kind:"arrange",quote:input}],social:{signals:[],links:[]}});}
    if(r.data.intentionCheck===1) {
      phases.push("verify");
      assert.equal(r.data.heard,input);
      assert.equal(r.data.said,accepted);
      assert.equal((r.data.permittedSlot as {place:string}).place,"library");
      assert.equal(r.data.intention,undefined);
      assert.equal(r.data.intentionWindows,undefined,"独立核对只看实际重新排出的时段");
      assert.equal(r.history,undefined);
      assert.ok(!r.system.includes("朝仓澪"));
      await verify.ready;
      return reply(accepted);
    }
    phases.push("draft");
    assert.ok(Array.isArray(r.data.intentionOffers)&&r.data.intentionOffers.length===1);
    const windows=r.data.intentionWindows as {ref:string;start:string;end:string}[];
    assert.equal(windows.length,1);
    assert.deepEqual(Object.keys(windows[0]!).sort(),["end","ref","start"]);
    assert.equal(windows[0]!.ref,"read");
    assert.equal(p.read().journal.filter(h=>h.id===RECEIPT).length,0);
    return proposal(accepted,"accept");
  }});
  p.before(()=>writing.ready);
  const work=p.world.interact(g=>g.say(input));
  await wait();
  assert.deepEqual(phases,["understand","draft","verify"]);
  assert.equal(p.world.game!.journal().conversation.at(-1)?.reply,null);
  const beforeTime=p.world.observe().time;
  p.advance(2000);
  assert.equal(p.world.observe().time,beforeTime+2000);
  verify.release();
  await wait();
  const during=p.world.observe().time;
  p.advance(1000);
  assert.equal(p.world.observe().time,during);
  assert.equal(p.world.game!.journal().conversation.at(-1)?.reply,null);
  assert.equal(p.cas(),0);
  assert.throws(()=>p.world.submit({type:"pause",paused:true}),/写入/u);
  writing.release();
  const after=await work;
  assert.deepEqual(after,{speaker:"少女",text:accepted,accepted:true});
  assert.equal(p.cas(),1);
  assert.equal(p.world.game!.journal().conversation.at(-1)?.reply?.text,accepted);
  const state=p.read();
  const turn=Object.values((state.world.attributes["interaction.world"] as InteractionState).turns).at(-1)!;
  assert.equal(turn.reply?.mode,"mock");
  assert.equal(turn.intentDelivery?.terms?.place,"library");
  assert.equal((state.world.attributes["story.world"] as StoryState).active[turn.intentDelivery!.terms!.chain]?.slot?.place,"library");
  assert.equal(state.journal.filter(h=>h.id===RECEIPT).length,1);
  const reopened=p.start();
  assert.equal(reopened.game!.journal().conversation.at(-1)?.reply?.text,accepted);
  p.world.close();reopened.close();
});

test("none 侧车掩不住正文的虚假承诺；只修一次且修后必核，失败稿不进可见文字",async()=>{
  const phases:string[]=[];
  const question="这会儿冷吗？";
  const bad="好，我明天一定到学校图书馆等你。";
  const p=player({async respond(r){
    if(r.task==="understand"){phases.push("understand");return send({scope:"personal",items:[],social:{signals:[],links:[]}});}
    if(r.data.intentionCheck===1) {
      phases.push(r.data.said===bad?"verify":"repair_verify");
      return r.data.said===bad?send({verdict:"conflict",decision:"accept",offerRef:null,reason:"participant",quote:"到学校图书馆等你"}):
        send({verdict:"match",decision:"none",offerRef:null,reason:null,quote:null});
    }
    phases.push(r.data.intentionRepair?"repair":"draft");
    if(!r.data.intentionRepair) return proposal(bad,"none");
    assert.match(r.prompt,/不能替另一位当事人/u);
    return proposal(safe,"none");
  }});
  assert.equal((await p.world.interact(g=>g.say(question))).text,safe);
  assert.deepEqual(phases,["understand","draft","verify","repair","repair_verify"]);
  assert.deepEqual(p.read().journal.filter(h=>h.id===SPEND_INTENTION_CALL).map(h=>(h.payload as {phase:string}).phase),
    ["understand","express","verify","repair","repair_verify"]);
  assert.doesNotMatch(p.world.game!.journal().thread,/明天一定/u);
  assert.doesNotMatch(p.world.save(),/明天一定/u);
  assert.equal(p.cas(),1);
  p.world.close();
});

test("核对未知时不替角色编一句；手动重试也不重开同一轮机会",async()=>{
  let requests=0;
  const p=player({async respond(r){
    requests++;
    if(r.task==="understand")return send({scope:"personal",items:[{kind:"arrange",quote:input}],social:{signals:[],links:[]}});
    if(r.data.intentionCheck===1)return send({verdict:"unknown",decision:"none",offerRef:null,quote:null,reason:null});
    return proposal(accepted,"accept");
  }});
  const result=await p.world.interact(g=>g.say(input));
  assert.equal(result.speaker,"观察");
  assert.match(result.text,/含义未能确认/u);
  assert.equal(p.cas(),0);
  const owner=p.world.game!.journal().conversation.at(-1)!.id;
  await p.world.interact(g=>g.retryConversation(owner));
  assert.equal(requests,3);
  assert.match(p.world.game!.journal().conversation.at(-1)!.delivery,/核对已到上限/u);
  assert.equal(p.world.game!.journal().conversation.at(-1)?.reply,null);
  p.world.close();
});

test("普通闲聊不多做约定核对；选择沉默单独保存，不编一条人物消息",async()=>{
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
  assert.equal((await p.world.interact(g=>g.say("早安"))).text,"嗯，风有点凉。");
  const silent=await p.world.interact(g=>g.say(input));
  assert.deepEqual(silent,{speaker:"观察",text:"澪没有开口。",accepted:true});
  assert.equal(checks,0);
  const reopened=p.start();
  const record=reopened.game!.journal().conversation.at(-1)!;
  assert.equal(record.reply,null);
  assert.equal(record.delivery,"澪没有开口。");
  const s=p.read().world.attributes["story.world"] as StoryState;
  assert.ok(!Object.keys(s.active).some(id=>id.startsWith("offer-talk-")));
  p.world.close();reopened.close();
});

test("暂停与前台离开都让迟到核对失效，不补造任何话或安排",async()=>{
  for(const suspend of [false,true]) {
    const blocked=gate();
    let checked=false;
    let signal:AbortSignal|undefined;
    const p=player({async respond(r){
      if(r.task==="understand")return send({scope:"personal",items:[{kind:"arrange",quote:input}],social:{signals:[],links:[]}});
      if(r.data.intentionCheck!==1)return proposal(accepted,"accept");
      signal=r.signal;checked=true;
      await blocked.ready;
      return reply(accepted);
    }});
    const work=p.world.interact(g=>g.say(input));
    await wait();
    assert.equal(checked,true);
    if(suspend)p.world.suspend();else p.world.submit({type:"pause",paused:true});
    assert.equal(signal?.aborted,true);
    blocked.release();
    assert.equal((await work).speaker,"观察");
    await wait();
    assert.equal(p.cas(),0);
    assert.equal(p.world.game!.journal().conversation.at(-1)?.reply,null);
    p.world.close();
  }
});

test("提交回执丢失时旧页不覆盖，重新打开保留已落盘原话",async()=>{
  const p=player({async respond(r){
    if(r.task==="understand")return send({scope:"personal",items:[{kind:"arrange",quote:input}],social:{signals:[],links:[]}});
    return r.data.intentionCheck===1?reply(accepted):proposal(accepted,"accept");
  }});
  p.after(()=>{throw Error("传给旧页前断开");});
  const result=await p.world.interact(g=>g.say(input));
  assert.match(result.text,/没有确认写入/u);
  assert.equal(p.world.game!.journal().conversation.at(-1)?.reply,null);
  assert.equal(p.world.canRecoverCache,false);
  p.world.checkpoint(true);
  assert.equal(p.read().journal.filter(h=>h.id===RECEIPT).length,1);
  const reopened=p.start();
  assert.equal(reopened.game!.journal().conversation.at(-1)?.reply?.text,accepted);
  const saved=readManualSave(reopened.save());
  assert.equal(saved.journal.filter(h=>h.id===RECEIPT).length,1);
  p.world.close();reopened.close();
});

test("实际玩家发送前已持久扣账；理解、表达、独立核验使用同一根和最终多轮包络",async()=>{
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
  assert.equal((await p.world.interact(g=>g.say(input))).text,accepted);
  const s=await budget.ledger.read(), o=s.budget.opportunities[0]!, binding=Object.values(s.roots)[0]!;
  assert.equal(s.budget.opportunities.length,1);
  assert.deepEqual(calls,["understand","express","verify"]);
  assert.equal(binding.openedAt,10_000);
  assert.equal(binding.branch,"life-00000000000000000000000000000001");
  assert.equal(binding.actor,"lead");
  assert.deepEqual(o.attempts.map(a=>a.startedAt),[10000,10200,10200]);
  assert.equal(o.terminal?.outcome,"delivered");
  assert.deepEqual(s.used,{requests:3,inputTokens:600,outputTokens:120,costMicros:0,unknownReceipts:0});
  assert.equal(p.read().journal.filter(h=>h.id===RECEIPT).length,1);
  assert.equal(p.read().journal.filter(h=>h.id===SPEND_INTENTION_CALL).length,0,"只从权威总账扣一次");
  assert.equal((await p.world.interact(g=>g.say("早安"))).text,safe);
  assert.equal((await budget.ledger.read()).used.requests,4);
  p.world.close();
});

test("缺授权不发；预算写成却没收到确认时，换入口也不重发或编一句回复",async()=>{
  for(const missing of [true,false]) {
    const budget=fundedFixture(!missing);
    if(!missing)budget.loseAcknowledgement();
    let calls=0;
    const p=player({async respond(){calls++;return send({});}},budget);
    const result=await p.world.interact(g=>g.say(input));
    assert.equal(result.speaker,"观察");
    assert.match(result.text,missing?/没有可用的试验额度/u:/没有确认写入/u);
    const id=p.world.game!.journal().conversation.at(-1)!.id;
    p.world.close();
    const reopened=p.start();
    await reopened.interact(g=>g.retryConversation(id));
    assert.equal(calls,0);
    assert.equal(reopened.game!.journal().conversation.at(-1)?.reply,null);
    assert.equal(p.cas(),0);
    const s=await budget.ledger.read();
    assert.equal(s.used.requests,missing?0:1);
    assert.equal(s.used.unknownReceipts,missing?0:1);
    assert.equal(s.budget.opportunities[0]?.terminal?.outcome,missing?"budget_authorization_missing":undefined);
    reopened.close();
  }
});

test("技术重试与明确冲突共享五次；若没额度做终核，修复稿也不送达",async()=>{
  const bad="好，我明天一定到学校图书馆等你。", question="这会儿冷吗？";
  for(const breakFirst of [false,true]) {
    const budget=fundedFixture(), seen:string[]=[];
    const p=player({async respond(r){
      const attempt=(await budget.ledger.read()).budget.opportunities[0]!.attempts.at(-1)!;
      seen.push(attempt.kind);
      if(r.task==="understand"){
        if(breakFirst&&attempt.kind==="understand")throw Error("fixture: one transport failure");
        return send({scope:"personal",items:[],social:{signals:[],links:[]}});
      }
      if(r.data.intentionCheck===1)return r.data.said===bad?
        send({verdict:"conflict",decision:"accept",offerRef:null,reason:"participant",quote:"到学校图书馆等你"}):
        send({verdict:"match",decision:"none",offerRef:null,reason:null,quote:null});
      return proposal(r.data.intentionRepair?safe:bad,"none");
    }},budget);
    const outcome=await p.world.interact(g=>g.say(question));
    const root=(await budget.ledger.read()).budget.opportunities[0]!;
    assert.deepEqual(seen,breakFirst?["understand","transport_retry","express","verify","repair"]:
      ["understand","express","verify","repair","repair_verify"]);
    assert.equal(root.attempts.find(a=>a.kind==="verify")?.result?.verdict,"semantic_conflict");
    assert.equal(root.attempts.find(a=>a.kind==="verify")?.result?.conflictReason,"不能替另一位当事人作决定");
    if(breakFirst) {
      assert.equal(root.attempts[0]?.result?.verdict,"transport_failure");
      assert.equal(root.attempts[1]?.retryOf,root.attempts[0]?.id);
      assert.equal(outcome.speaker,"观察");
      assert.equal(p.cas(),0);
      assert.match(outcome.text,/核对已到上限/u);
    } else {
      assert.equal(outcome.text,safe);
      assert.equal(p.cas(),1);
    }
    assert.doesNotMatch(p.world.save(),/明天一定/u);
    p.world.close();
  }
});

test("预算中的后到核验只补记实耗，暂停/退出后不发布也不补发",async()=>{
  for(const timeout of [true,false]){
    const check=gate(), outer=gate(), budget=fundedFixture();
    const p=player({async respond(r){
      if(r.task==="understand")return send({scope:"personal",items:[{kind:"arrange",quote:input}],social:{signals:[],links:[]}});
      if(r.data.intentionCheck!==1)return proposal(accepted,"accept");
      outer.release();
      await check.ready;
      return {...reply(accepted),usage:{input:300,output:32}};
    }},budget);
    const work=p.world.interact(g=>g.say(input));
    await outer.ready;
    if(timeout)p.advance(45_000);
    else p.world.suspend();
    check.release();
    assert.equal((await work).speaker,"观察");
    if(!timeout)await p.world.settled();
    const root=(await budget.ledger.read()).budget.opportunities[0]!;
    assert.equal(root.attempts[2]?.result?.verdict,"canceled");
    assert.equal(root.attempts[2]?.result?.actual?.outputTokens,timeout?32:undefined);
    assert.equal(root.terminal?.outcome,timeout?"timeout":"interrupted");
    assert.equal(p.cas(),0);
    const owner=p.world.game!.journal().conversation.at(-1)!.id;
    p.world.close();
    const reopened=p.start();
    await reopened.interact(g=>g.retryConversation(owner));
    assert.equal(reopened.game!.journal().conversation.at(-1)?.reply,null);
    assert.equal((await budget.ledger.read()).used.requests,3);
    reopened.close();
  }
});
