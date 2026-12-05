import assert from "node:assert/strict";
import test from "node:test";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { recentDialogue } from "../src/interaction/recent-dialogue.ts";
import { packet } from "../src/interaction/work.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN, interactionView } from "../src/interaction/state.ts";
import type { Turn } from "../src/interaction/types.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { ContextInsufficient, fitRequest, mockSettings } from "../src/model/tasks.ts";
import type { TaskRequest } from "../src/model/tasks.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { providerCapacity, providerPayload, providerPresets } from "../src/adapters/provider-api.ts";
import { compactHistoryEncoding,historyMessages } from "../src/model/history-messages.ts";

test("正式引擎三天实际走完 100 轮；10/30/50/100 按完整交流读回，不截 90/100/160 字", async () => {
  const town = officialTown({rSeriesContext:{recentTurns:100}});
  let engine = town.start(19);
  engine.advanceVirtual(60 * 60_000);
  const choose = [1,5,15,30,50,80];
  const long = (n:number) => choose.includes(n) || n===100;
  const input = (n:number) => `${long(n)?"路边亮着灯。".repeat(28):""}第${n}轮的记号是𠮷。`;
  const shortReply = "嗯，我听见了。";
  const longReply = `嗯，我听着呢。${"窗台上晒着书签。".repeat(23)}最后仍是𠮷。`;
  const sent:TaskRequest[]=[];
  function bind() {
    const session = bindMioSession(engine,town);
    session.ordinary({ async respond(request) {
      if (request.task === "understand") return { text:JSON.stringify({ scope:"personal",items:[] }) };
      if (request.task === "express") {
        sent.push(request);
        return { text:JSON.stringify({ say:String(request.data.input).length>160?longReply:shortReply,refs:[] }) };
      }
      return townInteractionMock.respond(request);
    } });
    return session;
  }
  let session = bind();
  try {
    for (let n = 1; n <= 100; n++) {
      if (n === 34 || n === 67) {
        session.close();
        engine.advanceVirtual(DAY_MS);
        engine = town.restore(readManualSave(writeManualSave(engine.snapshot())));
        session = bind();
      }
      await session.say(input(n));
      const now = interactionView(engine);
      const justSent = Object.values(now.turns).find(t => t.input === input(n))!;
      assert.equal(now.jobs["v-"+justSent.id]?.status, "done", `第 ${n} 轮：${JSON.stringify(now.jobs["v-"+justSent.id])}`);
    }
    await session.say("我又回来了。");
    const state = interactionView(engine);
    const turns = Object.values(state.turns).filter(t => t.actor === "lead" && t.input !== null);
    assert.equal(turns.length,101);
    for (const [index,turn] of turns.entries())
      assert.equal(turn.reply?.text,index<=99&&long(index+1)?longReply:shortReply,
        `第 ${index+1} 轮：${new Date(turn.at).toISOString()}，${state.jobs["u-"+turn.id]?.status}/${state.jobs["v-"+turn.id]?.status}`);
    const current = turns.at(-1)!;
    const completed = Object.values(state.turns).filter(t => t.actor === "lead" && t.id !== current.id && (t.reply || t.silence));
    for (const n of [10,30,50,100]) {
      const view = recentDialogue(state,current.id,engine.nowMs,n);
      assert.equal(view.exchanges.length,n);
      assert.equal(view.current?.text,current.input);
      assert.deepEqual(view.exchanges.map(e => e.turnId),completed.slice(-n).map(t => t.id));
      assert.equal(view.exchanges.at(-1)!.incoming?.text,input(100));
      assert.equal(view.exchanges.at(-1)!.outgoing?.text,longReply);
      for (const anchor of choose) {
        const original = turns[anchor-1]!;
        assert.equal(original.input,input(anchor));
        const retained = completed.slice(-n).includes(original);
        assert.equal(view.exchanges.find(e => e.turnId === original.id)?.incoming?.text,retained ? input(anchor) : undefined);
      }
    }
    assert.equal(recentDialogue(state,current.id,engine.nowMs).exchanges.length,30);
    assert.equal(turns[0]!.input,input(1)); // 出窗口仍保留原文。
    const finalWire=sent.find(r=>r.data.input===current.input)!;
    assert.equal(finalWire.historyFit?.target,100);
    assert.equal(finalWire.historyFit?.cut,"context_budget");
    const larger=fitRequest({defaults:{...mockSettings,inputBudget:64_000}},
      packet(state,town.options,state.jobs["v-"+current.id]!,engine));
    assert.equal(larger.historyFit?.retained,100);
    assert.equal(larger.historyFit?.cut,null);
    const transportBound=fitRequest({defaults:mockSettings,historyRoute:{
      capacity:{source:"deepseek_models",contextTokens:1_048_576,maxOutputTokens:393_216},transportLimitBytes:4000,
      measure(system,prompt,history,output){
        const wire=providerPayload(providerPresets.deepseek,"deepseek-flash",system,prompt,output,history);
        return {bytes:Buffer.byteLength(JSON.stringify(wire.body)),outputTokens:wire.outputTokens};
      }}},packet(state,town.options,state.jobs["v-"+current.id]!,engine));
    assert.equal(transportBound.historyFit?.cut,"transport_budget");
    assert.equal(transportBound.historyFit?.target,100);
    assert.ok((transportBound.historyFit?.retained??100)<100);
    assert.ok((transportBound.historyFit?.route?.bodyBytes??Infinity)<=4000);
    assert.equal(transportBound.historyFit?.route?.outputTokensReserved,4096);
    const solCapacity=await providerCapacity(providerPresets.openai,"gpt-6.2-sol","fixture",undefined,async()=>assert.fail("不为固定规格联网"));
    const fitInput=packet(state,town.options,state.jobs["v-"+current.id]!,engine);
    const compact=fitRequest({defaults:mockSettings,historyRoute:{capacity:solCapacity,encoding:compactHistoryEncoding,
      transportLimitBytes:64*1024,measure(system,prompt,history,output){
        const wire=providerPayload(providerPresets.openai,"gpt-6.2-sol",system,prompt,output,history);
        return {bytes:Buffer.byteLength(JSON.stringify(wire.body)),outputTokens:wire.outputTokens};
      }}},fitInput);
    assert.equal(compact.historyFit?.retained,100);
    assert.equal(compact.historyFit?.encoding,"compact-v2");
    assert.equal(compact.historyFit?.route?.inputLimitUnits,922_000);
    assert.ok(Buffer.byteLength(JSON.stringify(compact.history))<.75*Buffer.byteLength(JSON.stringify(larger.history)));
    const messages=compact.history!;
    const anchor80=messages.findIndex(m=>m.role==="user"&&JSON.parse(m.content)[5]?.[4]===input(80));
    assert.ok(anchor80>=0);
    assert.deepEqual(JSON.parse(messages[anchor80]!.content)[5].slice(0,2),["external-voice","lead"]);
    assert.equal(JSON.parse(messages[anchor80+1]!.content)[5],longReply);
    const saved = engine.snapshot();
    const restored = interactionView(town.restore(readManualSave(writeManualSave(saved))));
    assert.deepEqual(recentDialogue(restored,current.id,engine.nowMs,100),recentDialogue(state,current.id,engine.nowMs,100));
  } finally { session.close(); }
});

test("装不下当前必需内容时，运行器记实际零轮，不向角色模型发请求或显示答话", async () => {
  const town=officialTown({rSeriesContext:{recentTurns:30}});
  const engine=town.start(19);
  engine.advanceVirtual(60*60_000);
  let expressionCalls=0;
  const runner=new InteractionRunner(engine,town.options,{defaults:mockSettings,tasks:{express:{inputBudget:256}}},
    {mock:{async respond(r){
      if(r.task==="express") expressionCalls++;
      if(r.task==="understand") return {text:'{"scope":"personal","items":[]}'};
      return townInteractionMock.respond(r);
    }}},1,{contact:false,accepts:j=>j.actor==="lead"});
  try {
    command(engine,BEGIN,{id:"budget-no-fit",actor:"lead",input:"𠮷写在最里面，我说的是别扔掉。",choice:null});
    await runner.run();
    const s=interactionView(engine);
    assert.equal(expressionCalls,0);
    assert.deepEqual([s.turns["budget-no-fit"]?.reply,s.jobs["v-budget-no-fit"]?.error],[null,"context_insufficient"]);
    const fit=engine.historyTail(80).find(h=>h.id==="r-series.history-fit");
    assert.match(JSON.stringify(fit?.payload),/"retained":0.*"cut":"context_insufficient"/u);
  } finally {runner.close();}
});

test("本轮和历史都只使用本人实听部分，保留主动发起、沉默与不同消息来源", () => {
  const at = 50;
  const reply = { text:"我先去吃饭。",refs:[],at,mode:"mock" } as const;
  const ordinary = (id:string): Turn => ({
    id,actor:"lead",at,input:"先聊这个。替我写邮件。以前那句话呢？",choice:null,topic:"",rolls:[],frame:null,
    receipt:{ at,meanings:[],scope:{ personal:["先聊这个。"],past:["以前那句话呢？"] },
      disposition:"",moodChange:0,trustChange:0,chain:null },
    reply:{ ...reply,refs:[] },
  });
  const parsed = ordinary("personal");
  const initiative = { ...ordinary("initiative"),input:null,receipt:null };
  const silence = { ...ordinary("silence"),reply:null,silence:{ at,mode:"model" as const } };
  const other = { ...ordinary("other"),actor:"shiori" };
  const pending = { ...ordinary("pending"),reply:null };
  const outside = ordinary("outside");
  outside.receipt!.scope = "outside";
  const current = ordinary("current");
  const future = ordinary("future");
  const turns = Object.fromEntries([parsed,initiative,silence,other,pending,outside,current,future].map(t => [t.id,t]));
  const context = recentDialogue({turns},"current",at);
  assert.deepEqual(context.exchanges.map(e => e.turnId),["personal","initiative","silence"]);
  assert.equal(context.exchanges[0]!.incoming?.text,"先聊这个。\n以前那句话呢？");
  assert.equal(context.exchanges[0]!.outgoing?.source,"legacy_unknown");
  assert.equal(context.exchanges[1]!.initiator,"lead");
  assert.equal(context.exchanges[1]!.incoming,null);
  assert.equal(context.exchanges[2]!.result,"intentional_silence");
  assert.equal(context.exchanges[2]!.outgoing,null);
  assert.equal(context.current?.text,"先聊这个。\n以前那句话呢？");
  const encoded=historyMessages(context.exchanges,compactHistoryEncoding);
  const exact=(i:number)=>JSON.parse(encoded[i]!.content);
  assert.deepEqual(encoded.map(x=>x.role),["user","assistant","user","assistant","user"]);
  assert.deepEqual(exact(0),[1,"external-voice","lead",at,"spoken",
    ["external-voice","lead",at,"heard_player","先聊这个。\n以前那句话呢？"]]);
  assert.deepEqual(exact(1),[1,"lead","external-voice",at,"legacy_unknown","我先去吃饭。"]);
  assert.deepEqual(exact(2),[2,"lead","lead",at,"spoken",null]);
  assert.deepEqual(exact(4),[3,"external-voice","lead",at,"intentional_silence",exact(0)[5]]);
  assert.throws(() => recentDialogue({turns},"current",at,101), /10 到 100/);
});

test("候选实际出站：整轮用原生角色消息；代办不外送，超预算只去完整轮次", async () => {
  const town=officialTown({rSeriesContext:{recentTurns:30}});
  const engine=town.start(19);
  engine.advanceVirtual(60*60_000);
  const session=bindMioSession(engine,town);
  const heard=`那天下雨。${"窗边水滴一直没停。".repeat(17)}𠮷才是我留的记号。`;
  const outside="请替我转交这段仅理解器可看的内容。";
  const delivered=`嗯。${"我记得那天的天气。".repeat(18)}真的是𠮷。`;
  const sent:TaskRequest[]=[];
  session.ordinary({async respond(r){
    if(r.task==="understand"){
      const original=String(r.data.original);
      const scope=original===outside ? "outside" : original===heard+outside ? {personal:[heard],outside:[outside]} : "personal";
      return {text:JSON.stringify({items:[],scope})};
    }
    if(r.task==="express"){sent.push(r);return {text:JSON.stringify({say:delivered,refs:[]})};}
    return townInteractionMock.respond(r);
  }});
  try {
    await session.say(heard+outside);
    await session.say("记号后来还在吗？");
    await session.say(outside);
    const actor=sent[1]!, restricted=sent[2]!;
    const past=actor.history!;
    assert.deepEqual(past.map(m=>m.role),["user","assistant"]);
    assert.equal(JSON.parse(past[0]!.content).incoming.text,heard);
    assert.equal(JSON.parse(past[1]!.content).text,delivered);
    assert.equal(JSON.parse(actor.prompt).input,"记号后来还在吗？");
    assert.ok(!actor.prompt.includes(heard));
    assert.ok(!JSON.stringify(sent.map(r=>[r.prompt,r.history])).includes(outside));
    assert.equal(JSON.parse(restricted.prompt).input,null);
    const saved=interactionView(engine);
    const playerTurns=Object.values(saved.turns).filter(t=>t.input!==null);
    assert.equal(playerTurns[0]!.input,heard+outside);
    assert.ok(engine.historyTail(80).some(h=>h.id==="r-series.history-fit"));
    const input=packet(saved,town.options,saved.jobs["v-"+playerTurns[1]!.id]!,engine);
    const bareInput={...input,data:{...input.data,evidence:[]}};
    const full=fitRequest({defaults:mockSettings},bareInput);
    const mixed=fitRequest({defaults:mockSettings},{...bareInput,data:{...bareInput.data,
      input:"我也爱放书签。\n昨天你还拿着它吗？",personalRemainder:"我也爱放书签。"}});
    assert.equal(JSON.parse(mixed.prompt).input,"我也爱放书签。\n昨天你还拿着它吗？");
    assert.equal(JSON.parse(mixed.prompt).unconfirmedMixedPast,true);
    const tight=fitRequest({defaults:{...mockSettings,inputBudget:full.historyFit!.estimatedInputUnits-1}},bareInput);
    assert.equal(tight.historyFit?.cut,"context_budget");
    assert.equal(tight.historyFit.retained,0);
    assert.equal(JSON.parse(tight.prompt).input,"记号后来还在吗？");
    assert.throws(()=>fitRequest({defaults:{...mockSettings,inputBudget:256}},input),error=>
      error instanceof ContextInsufficient && error.fit?.target===30 && error.fit.available===1 &&
      error.fit.retained===0 && error.fit.cut==="context_insufficient");
    assert.deepEqual(town.restore(readManualSave(writeManualSave(engine.snapshot()))).snapshot(),engine.snapshot());
    assert.throws(()=>officialTown().restore(engine.snapshot()),/长对话试验存档/u);
    assert.throws(()=>town.restore(officialTown().start(19).snapshot()),/正式入口/u);
  } finally {session.close();}
});
