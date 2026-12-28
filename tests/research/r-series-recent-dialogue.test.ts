import assert from "node:assert/strict";
import test from "node:test";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { recentDialogue } from "../../src/interaction/recent-dialogue.ts";
import { packet } from "../../src/interaction/work.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, interactionView } from "../../src/interaction/state.ts";
import type { Turn } from "../../src/interaction/types.ts";
import { townInteractionMock } from "../../src/model/town-mock.ts";
import { ContextInsufficient, fitRequest, mockSettings } from "../../src/model/tasks.ts";
import type { TaskRequest } from "../../src/model/tasks.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";
import { providerCapacity, providerPayload, providerPresets } from "../../src/adapters/provider-api.ts";
import { compactHistoryEncoding,historyMessages } from "../../src/model/history-messages.ts";

import type {ModelInput} from "../../src/model/language.ts";

async function transport(input:ModelInput){
  const before=structuredClone(input);
  const full=fitRequest({defaults:{...mockSettings,inputBudget:64_000}},input);
  assert.deepEqual([full.historyFit?.retained,full.historyFit?.cut],[100,null]);
  const standard=fitRequest({defaults:mockSettings,historyRoute:{
    capacity:{source:"deepseek_models",contextTokens:1_048_576,maxOutputTokens:393_216},transportLimitBytes:4000,
    measure(system,prompt,history,output){
      const wire=providerPayload(providerPresets.deepseek,"deepseek-flash",system,prompt,output,history);
      return {bytes:Buffer.byteLength(JSON.stringify(wire.body)),outputTokens:wire.outputTokens};
    }}},input).historyFit!;
  assert.deepEqual([standard.cut,standard.target,standard.route?.outputTokensReserved],["transport_budget",100,4096]);
  assert.ok(standard.retained<100&&(standard.route?.bodyBytes??Infinity)<=4000);
  const capacity=await providerCapacity(providerPresets.openai,"gpt-6.2-sol","fixture",undefined,async()=>assert.fail("不为固定规格联网"));
  const compact=fitRequest({defaults:mockSettings,historyRoute:{capacity,encoding:compactHistoryEncoding,
    transportLimitBytes:64*1024,measure(system,prompt,history,output){
      const wire=providerPayload(providerPresets.openai,"gpt-6.2-sol",system,prompt,output,history);
      return {bytes:Buffer.byteLength(JSON.stringify(wire.body)),outputTokens:wire.outputTokens};
    }}},input);
  assert.deepEqual([compact.historyFit?.retained,compact.historyFit?.encoding,compact.historyFit?.route?.inputLimitUnits],
    [100,"compact-v2",922_000]);
  const size=(x:unknown)=>Buffer.byteLength(JSON.stringify(x));
  assert.ok(size(compact.history)<.75*size(full.history));
  assert.deepEqual(input,before);
  return compact.history!;
}

test("跨两次日界读写一百轮，出站长度与来源由窗口、预算、线路三层分别控制",async()=>{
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
  for(const [first,last] of [[1,33],[34,66],[67,101]] as const){
    if(first!==1){
      engine.advanceVirtual(DAY_MS);
      const file=writeManualSave(engine.snapshot());
      engine=town.restore(readManualSave(file));
      assert.equal(writeManualSave(engine.snapshot()),file);
    }
    const session=bind();
    try{
      for(let n:number=first;n<=last;n++){
        const line=n===101?"我又回来了。":input(n);
        await session.say(line);
        const now=interactionView(engine);
        const turn=Object.values(now.turns).find(t=>t.input===line)!;
        assert.equal(now.jobs["v-"+turn.id]?.status,"done","未完成第"+n+"轮");
        assert.equal(turn.reply?.text,long(n)?longReply:shortReply);
      }
    }finally{session.close();}
  }
  const state=interactionView(engine);
  const turns=Object.values(state.turns).filter(t=>t.actor==="lead"&&t.input!==null);
  assert.equal(turns.length,101);
  const current=turns[100]!;
  const history=Object.values(state.turns).filter(t=>t.actor==="lead"&&t.id!==current.id&&(t.reply||t.silence));
  const loaded=interactionView(town.restore(readManualSave(writeManualSave(engine.snapshot()))));
  for(const n of [10,30,50,100]){
    const view=recentDialogue(state,current.id,engine.nowMs,n);
    assert.deepEqual(recentDialogue(loaded,current.id,engine.nowMs,n),view);
    assert.equal(view.current?.text,current.input);
    const expected=history.slice(-n);
    assert.equal(view.exchanges.length,n);
    assert.deepEqual(view.exchanges.map(item=>item.turnId),expected.map(turn=>turn.id));
    for(const anchor of [...choose,100]){
      const original=turns[anchor-1]!;
      assert.equal(original.input,input(anchor));
      const pair=view.exchanges.find(item=>item.turnId===original.id);
      assert.equal(pair?.incoming?.text,expected.includes(original)?input(anchor):undefined);
      if(pair)assert.equal(pair.outgoing?.text,longReply);
    }
  }
  assert.equal(recentDialogue(state,current.id,engine.nowMs).exchanges.length,30);
  const trace=sent.find(r=>r.data.input===current.input)!.historyFit!;
  assert.deepEqual([trace.target,trace.cut],[100,"context_budget"]);
  const messages=await transport(packet(state,town.options,state.jobs["v-"+current.id]!,engine));
  const position=messages.findIndex(m=>m.role==="user"&&JSON.parse(m.content)[5]?.[4]===input(80));
  assert.ok(position>=0);
  assert.deepEqual(JSON.parse(messages[position]!.content)[5].slice(0,2),["external-voice","lead"]);
  assert.equal(JSON.parse(messages[position+1]!.content)[5],longReply);
});

test("当前请求放不下时保留失败证据，表达没有外发",async t=>{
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
  t.after(()=>runner.close());
  const id="budget-no-fit";
  command(engine,BEGIN,{id,actor:"lead",input:"𠮷写在最里面，我说的是别扔掉。",choice:null});
  await runner.run();
  const loaded=town.restore(readManualSave(writeManualSave(engine.snapshot()))),state=interactionView(loaded);
  assert.deepEqual([expressionCalls,state.turns[id]?.reply,state.jobs["v-"+id]?.error],[0,null,"context_insufficient"]);
  const fit=loaded.historyTail(80).find(h=>h.id==="r-series.history-fit");
  assert.match(JSON.stringify(fit?.payload),/"retained":0.*"cut":"context_insufficient"/u);
});

test("主动、沉默、历史与当前实听范围按消息来源逐行编码",()=>{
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
  const context=recentDialogue({turns},"current",at);
  assert.deepEqual(context.exchanges.map(e=>e.turnId),["personal","initiative","silence"]);
  const [one,two,three]=context.exchanges;
  const line="先聊这个。\n以前那句话呢？";
  assert.deepEqual([one!.incoming?.text,context.current?.text],[line,line]);
  assert.equal(one!.outgoing?.source,"example");
  assert.deepEqual([two!.initiator,two!.incoming],["lead",null]);
  assert.deepEqual([three!.result,three!.outgoing],["intentional_silence",null]);
  const data=historyMessages(context.exchanges,compactHistoryEncoding);
  assert.deepEqual(data.map(m=>m.role),["user","assistant","user","assistant","user"]);
  const rows=data.map(m=>JSON.parse(m.content)),heard=["external-voice","lead",at,"heard_player",line];
  assert.deepEqual(rows[0],[1,"external-voice","lead",at,"spoken",heard]);
  assert.deepEqual(rows[1],[1,"lead","external-voice",at,"example","我先去吃饭。"]);
  assert.deepEqual(rows[2],[2,"lead","lead",at,"spoken",null]);
  assert.deepEqual(rows[4],[3,"external-voice","lead",at,"intentional_silence",heard]);
  assert.doesNotMatch(JSON.stringify(rows),/写邮件/);
  assert.throws(()=>recentDialogue({turns},"current",at,101),/10 到 100/);
});

test("实发前的本人口径与原话分开保存；超预算只能删整轮，不删半句话",async t=>{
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
  t.after(()=>session.close());
  const next="记号后来还在吗？";
  for(const line of [heard+outside,next,outside])await session.say(line);
  const actor=sent[1]!,restricted=sent[2]!,past=actor.history!;
  assert.deepEqual(past.map(m=>m.role),["user","assistant"]);
  assert.deepEqual([JSON.parse(past[0]!.content).incoming.text,JSON.parse(past[1]!.content).text],[heard,delivered]);
  assert.equal(JSON.parse(actor.prompt).input,next);
  assert.ok(!actor.prompt.includes(heard));
  assert.equal(JSON.parse(restricted.prompt).input,null);
  for(const {prompt,history} of sent)assert.ok(!JSON.stringify({prompt,history}).includes(outside));
  const file=writeManualSave(engine.snapshot()),loaded=town.restore(readManualSave(file));
  assert.deepEqual(loaded.snapshot(),engine.snapshot());
  assert.throws(()=>officialTown().restore(engine.snapshot()));
  assert.throws(()=>town.restore(officialTown().start(19).snapshot()));
  const saved=interactionView(loaded),player=Object.values(saved.turns).filter(turn=>turn.input!==null);
  assert.equal(player[0]!.input,heard+outside);
  assert.ok(loaded.historyTail(80).some(h=>h.id==="r-series.history-fit"));
  const input=packet(saved,town.options,saved.jobs["v-"+player[1]!.id]!,loaded);
  const bare={...input,data:{...input.data,evidence:[]}};
  const full=fitRequest({defaults:mockSettings},bare);
  const two="我也爱放书签。\n昨天你还拿着它吗？";
  const mixed=fitRequest({defaults:mockSettings},{...bare,data:{...bare.data,input:two,personalRemainder:"我也爱放书签。"}});
  const prompt=JSON.parse(mixed.prompt);
  assert.deepEqual([prompt.input,prompt.unconfirmedMixedPast],[two,true]);
  const reduced=fitRequest({defaults:{...mockSettings,inputBudget:full.historyFit!.estimatedInputUnits-1}},bare);
  assert.deepEqual([reduced.historyFit?.cut,reduced.historyFit?.retained,JSON.parse(reduced.prompt).input],["context_budget",0,next]);
  assert.throws(()=>fitRequest({defaults:{...mockSettings,inputBudget:256}},input),error=>
    error instanceof ContextInsufficient&&error.fit?.target===30&&error.fit.available===1&&
    error.fit.retained===0&&error.fit.cut==="context_insufficient");
});
