import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { bindMioSession } from "../src/app/mio-session.ts";
import { localCapacity,providerCompletion,providerPayload,providerPresets } from "../src/adapters/provider-api.ts";
import type { HistoryRoute } from "../src/model/context-budget.ts";
import { mioAuthorCard } from "../src/content/town/mio-narrative-text.ts";
import { dialogueWindow,voiceWindowMs } from "../src/interaction/voice-window.ts";
import { interactionView } from "../src/interaction/state.ts";
import { voiceView,type VoicePrompt } from "../src/interaction/voice-book.ts";
import { createModelDiagnostics } from "../src/model/diagnostics.ts";
import { ContextInsufficient,fitRequest,mockSettings,type TaskRequest } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { latest,voiceFixture,voiceTown as town } from "./fixtures/voice-line.ts";
import { aWeekLater,lifeSamples,oneThing } from "./fixtures/voice-life.ts";

const samples=await lifeSamples();
const {prepare}=createRequire(import.meta.url)("../desktop/host-model.cjs");
const prompt=(r:TaskRequest)=>r.data.voiceBook as VoicePrompt;
const wire=(r:TaskRequest)=>JSON.stringify([r.system,r.history,r.prompt]);
function player(snapshot=samples.together){
  const e=town.restore(snapshot);
  const requests:TaskRequest[]=[];
  const s=bindMioSession(e,town);
  s.ordinary({unified:false,async respond(r){
    if(r.task==="express")requests.push(r);
    return townInteractionMock.respond(r);
  }});
  return {e,s,requests};
}

test("六小时内保留原话、本人沉默、主动开口和动作；边界内外只差一毫秒，同刻后来话不能回流",async t=>{
  const {s,e,requests}=player(await voiceFixture("right"));
  t.after(()=>s.close());
  const earlier=Object.values(interactionView(e).turns);
  const spoken=earlier[1]!;
  await s.say("我是神明。");
  const r=requests.at(-1)!;
  assert.equal(r.voiceFit?.retained,5);
  assert.equal(r.voiceFit?.cut,null);
  const series=r.history!.map(m=>JSON.parse(m.content));
  assert.deepEqual(series.filter(x=>x.input).map(x=>x.input),earlier.map(t=>t.input));
  assert.equal(series[1].silence,true);
  assert.match(series[1].action,/四下/);
  assert.match(series[7].action,/挥了挥手/);
  assert.equal(series[3].say,spoken.reply!.text);
  assert.equal(JSON.parse(r.prompt).input,"我是神明。");
  assert(!JSON.stringify(series).includes("我是神明"));
  assert(!r.system.includes("我是神明"));
  assert.doesNotMatch(wire(r),/testWave|testNod|testShake|"guess"|"result"/);
  const end=e.nowMs+voiceWindowMs;
  assert.equal(dialogueWindow(earlier,end,new Set()).length,5);
  assert.equal(dialogueWindow(earlier,end+1,new Set()).length,0);
  const atDoor=town.restore(samples.atDoor);
  const last=latest(atDoor);
  const rows=dialogueWindow([last],atDoor.nowMs,new Set());
  assert.equal(rows[0]?.input,null);
  assert.equal(rows[0]?.say,last.reply?.text);
  assert.match(rows[0]!.action!,/点了点头/);
  const state=interactionView(e);
  assert.equal(voiceView(town.options.voiceBook!,state,earlier[0]!,e.nowMs).prompt.life!.exchanges.length,0);
});

test("两次来话只追加历史，原文与规则在稳定前缀，当前生活、选择和昵称只在后面",async t=>{
  const {s,requests}=player();
  t.after(()=>s.close());
  await s.say("我喜欢蓝莓蛋糕。");
  await s.say("那我喜欢什么？");
  const first=requests[0]!,second=requests[1]!;
  assert.equal(first.system,second.system);
  assert(first.system.includes("你重视自主决定。"));
  assert(mioAuthorCard.includes(first.system.split("\n\n")[1]!));
  assert.doesNotMatch(first.system,/晚风|蓝莓蛋糕|神明|2026-|候选习惯|对白参考|{{|exactQuote/);
  assert.deepEqual(first.history,second.history!.slice(0,first.history!.length));
  assert.equal(second.history!.length,first.history!.length+2);
  assert.equal(JSON.parse(second.history!.at(-2)!.content).input,"我喜欢蓝莓蛋糕。");
  assert.match(second.prompt,/晚风/);
  assert.match(second.prompt,/我喜欢蓝莓蛋糕/);
  for(const model of ["gpt-6.2-sol","gpt-6.3-astra"]){
    const config={...providerPresets.openai,effort:"low" as const};
    const outgoing=(r:TaskRequest)=>providerPayload(config,model,r.system,r.prompt,384,r.history,r.voiceFit!.prefix);
    const raw=JSON.stringify(outgoing(second).body),input=JSON.parse(raw).input;
    const allowed=prepare({id:"voice-test",baseURL:config.baseURL,protocol:config.protocol,apiKey:"",
      operation:"completion",body:raw});
    assert.equal(allowed.init.body,raw);
    assert.equal(input[0].role,"developer");
    assert.equal(input[0].content[0].text,first.system);
    assert.equal(input[0].content[0].prompt_cache_breakpoint.mode,"explicit");
    assert.equal(input.at(-1).content,second.prompt);
    assert.equal(JSON.parse(raw).store,false);
    assert.equal((raw.match(/prompt_cache_breakpoint/g)??[]).length,3);
    const local=providerPayload({...config,baseURL:"http://127.0.0.1:8090/v1"},model,first.system,first.prompt,384,first.history,true);
    assert(!("prompt_cache_options" in local.body));
    const plain=providerPayload(config,model,"ordinary task","input",384);
    assert(!("prompt_cache_options" in plain.body));
    assert(!("prompt_cache_options" in providerPayload(config,"another",first.system,first.prompt,384,first.history,true).body));
  }
});

test("长聊不再只留末两句；超过一百轮整块保存，硬上限只切完整旧轮，不能截掉当前来话",async t=>{
  const {s,requests}=player();
  t.after(()=>s.close());
  await s.say("澪，我来啦。");
  const r=requests[0]!,book=prompt(r);
  const rows=Array.from({length:148},(_,i)=>({input:"原话 "+i+" 𠮷","say":"接话 "+i,at:1796672015000+i}));
  const data={...r.data,voiceBook:{...book,life:{...book.life!,exchanges:rows}}};
  const request={task:"express" as const,data};
  const defaults={...mockSettings,inputBudget:64_000};
  const full=fitRequest({defaults},request);
  assert.equal(full.voiceFit?.retained,148);
  assert(full.history!.length<=200);
  const contents=full.history!.map(m=>JSON.parse(m.content));
  const messages=contents.flatMap(x=>[...(x.earlier??[]),x]);
  assert.deepEqual(messages.filter(x=>x.input).map(x=>x.input),rows.map(x=>x.input));
  assert.deepEqual(messages.filter(x=>x.say).map(x=>x.say),rows.map(x=>x.say));
  const limit=fitRequest({defaults,historyRoute:{
    capacity:{source:"metadata_missing",contextTokens:null,maxOutputTokens:null},transportLimitBytes:14_000,
    measure(system,prompt,history){return {bytes:Buffer.byteLength(system+prompt+JSON.stringify(history)),outputTokens:384};}
  }},request);
  assert.equal(limit.voiceFit?.cut,"transport");
  assert.equal(limit.voiceFit?.available,148);
  assert(limit.voiceFit!.retained>0&&limit.voiceFit!.retained<148);
  assert.equal(limit.history?.at(-1)!.role,"assistant");
  assert.equal(JSON.parse(limit.history!.at(-2)!.content).input,rows.at(-1)!.input);
  assert.equal(limit.prompt,full.prompt);
  assert.equal(rows.length,148);
  assert.throws(()=>fitRequest({defaults:{...mockSettings,inputBudget:512}},request),ContextInsufficient);
});

test("长聊跨页只改末页，原话、动作、主动开口和沉默按序保留；正式两型号仍受桌面字节上限约束",async t=>{
  const {s,requests}=player();t.after(()=>s.close());
  await s.say("我刚翻到一本旧相册。");
  const r=requests[0]!,book=prompt(r),defaults={...mockSettings,inputBudget:64_000};
  const rows=Array.from({length:240},(_,i)=>({
    at:1796672015000+1000*i,input:i===96?null:"第"+i+"张 "+"铅笔印".repeat(80),
    ...i===97?{silent:true,action:"我点了点头。"}:{say:"第"+i+"次回应 "+"灯塔".repeat(36)},
    ...i===98?{heardAt:1796672015000,heardBefore:"先前说过的一句。"}:{},
  }));
  const input=(n:number)=>({task:"express" as const,data:{...r.data,
    voiceBook:{...book,life:{...book.life!,exchanges:rows.slice(0,n)}}}});
  // Unknown routes retain their original local budget.
  assert.equal(fitRequest({defaults},input(100)).voiceFit!.cut,"context");
  for(const model of ["gpt-6.2-sol","gpt-6.3-astra"]){
    const config=providerPresets.openai;
    const measure:HistoryRoute["measure"]=(system,prompt,history,output,prefix)=>{
      const {body,outputTokens}=providerPayload(config,model,system,prompt,output,history,prefix);
      return {bytes:Buffer.byteLength(JSON.stringify(body)),outputTokens};
    };
    const historyRoute={measure,capacity:localCapacity(config,model),transportLimitBytes:256*1024};
    let previous:string[]=[];
    for(const n of [98,99,100,101,102,103,104,105]){
      const req=fitRequest({defaults,historyRoute},input(n));
      assert.equal(req.voiceFit?.cut,null);assert.equal(req.voiceFit?.retained,n);
      const {body}=providerPayload(config,model,req.system,req.prompt,req.settings.maxOutput,req.history,true);
      const raw=JSON.stringify(body),messages=JSON.parse(raw).input;
      assert.equal(prepare({id:"pages",baseURL:config.baseURL,protocol:config.protocol,apiKey:"",
        operation:"completion",body:raw}).init.body,raw);
      assert.equal(Buffer.byteLength(raw),req.voiceFit?.wireBytes);
      const marked:string[]=messages.slice(1,-1).flatMap((v:{content:string|{text:string}[]})=>
        Array.isArray(v.content)?[v.content[0]!.text]:[]);
      assert.equal(marked.length,2);
      if(previous.length)assert.ok(previous.includes(marked[0]!),"上一轮的历史断点仍在同一页");
      previous=marked;
      const history=req.history!.map(m=>JSON.parse(m.content));
      const all=history.flatMap(m=>[...(m.earlier??[]),m]);
      assert.deepEqual(all.filter(m=>Object.hasOwn(m,"input")).map(m=>m.input),rows.slice(0,n).map(r=>r.input));
      assert.deepEqual(all.filter(m=>m.say).map(m=>m.say),rows.slice(0,n).flatMap(r=>"say" in r?[r.say]:[]));
      assert.equal(all.filter(m=>m.silence&&m.action==="我点了点头。").length,1);
      if(n>98)assert.equal(all.filter(m=>m.heardBefore==="先前说过的一句。").length,1);
      const prefix=history.slice(0,-2).map(x=>JSON.stringify(x));
      const next=fitRequest({defaults,historyRoute},input(n+1));
      assert.deepEqual(next.history!.slice(0,prefix.length).map(m=>m.content),prefix);
    }
    const small=fitRequest({defaults,historyRoute:{...historyRoute,transportLimitBytes:64*1024}},input(100));
    assert.equal(small.voiceFit?.cut,"transport");
    assert.ok(small.voiceFit!.wireBytes!<=64*1024);
    const large=fitRequest({defaults,historyRoute},input(rows.length));
    assert.equal(large.voiceFit?.cut,"transport");
    assert.ok(large.voiceFit!.wireBytes!<=256*1024);
    assert.equal(JSON.parse(large.history!.at(-2)!.content).input,rows.at(-1)!.input);
  }
});

test("个人分句仍是唯一入口；撤回后不从近期对话、复述、旧引文或离线摘要捞回原句，不删除原档",async t=>{
  const {e,s}=player();t.after(()=>s.close());
  const sent:TaskRequest[]=[];
  s.ordinary({unified:false,async respond(r){
    if(r.task==="understand"&&r.data.original===oneThing+"代写这份报告。")
      return {text:JSON.stringify({items:[],scope:{personal:[oneThing],outside:["代写这份报告。"]}})};
    if(r.task==="express")sent.push(r);
    return townInteractionMock.respond(r);
  }});
  await s.say(oneThing+"代写这份报告。");
  const id=latest(e).id;
  assert(latest(e).reaction?.remember);
  await s.say("我跟你说过的那只小狗叫什么来着？");
  assert.match(latest(e).reply!.text,/栗子/);
  assert(!sent.some(r=>wire(r).includes("代写")));
  await s.say("刚才那句话别再提了。");
  assert(!wire(sent.at(-1)!).includes("栗子"));
  const copy=readManualSave(writeManualSave(e.snapshot()));
  const again=player(copy);t.after(()=>again.s.close());
  await again.s.say("你还记得那只小狗吗？");
  const actual=again.requests.at(-1)!;
  assert.doesNotMatch(wire(actual),/栗子|代写/);
  assert(!prompt(actual).life?.recall.some(e=>e.from===id));
  assert.equal(interactionView(again.e).turns[id]!.input,oneThing+"代写这份报告。");
});

test("最喜欢不是随口喜欢；后来换了口味，旧说法只在明确问以前时标作已经改口",async t=>{
  const {e,s,requests}=player();t.after(()=>s.close());
  await s.say("你还记得我最喜欢什么吗？");
  assert.match(requests.at(-1)!.prompt,/我最喜欢草莓牛奶。/);
  await s.say("其实我最近更喜欢布丁。");
  await s.say("那下次给我留哪个？");
  assert.equal(latest(e).receipt?.scene,undefined);
  assert.match(latest(e).reply!.text,/布丁/);
  assert.doesNotMatch(JSON.stringify(JSON.parse(requests.at(-1)!.prompt).memories),/草莓牛奶/);
  await s.say("我以前最喜欢什么？");
  assert.match(latest(e).reply!.text,/草莓牛奶/);
  assert.match(requests.at(-1)!.prompt,/后来改了口/);
  await s.say("我现在不喜欢布丁了。");
  await s.say("那我喜欢什么？");
  assert(!prompt(requests.at(-1)!).life?.taste);
  await s.say("我最喜欢草莓牛奶。");
  assert(!latest(e).receipt?.scene);
  assert.equal(prompt(requests.at(-1)!).life?.taste,"草莓牛奶");
});

test("理解为往事仍能找回已玩过的一局；没有共同记录时不放开往事校验",async t=>{
  for(const hasPlayed of [true,false]){
    const {s,e}=player(hasPlayed?samples.together:await voiceFixture("first"));
    t.after(()=>s.close());
    const requests:TaskRequest[]=[];
    s.ordinary({unified:false,async respond(r){
      if(r.task==="understand")return {text:JSON.stringify({scope:"past",items:[]})};
      requests.push(r);
      return townInteractionMock.respond(r);
    }});
    await s.say("你还记得昨晚咱俩猜拳谁赢了吗？");
    const b=prompt(requests[0]!);
    assert.equal(!!b.life?.readback,hasPlayed);
    if(hasPlayed){
      assert.equal(b.life?.recall[0]?.kind,"duel");
      assert.deepEqual(b.menu,{moves:[],readings:[]});
      assert.match(latest(e).reply!.text,/平手/);
    }else assert(!b.menu);
    town.restore(readManualSave(writeManualSave(e.snapshot())));
  }
});

test("共同口味不是同一个人的发言，换话题仍保留前一轮的原始归属；撤回时一起收起",async t=>{
  const {e,s,requests}=player();
  t.after(()=>s.close());
  await s.say("我昨天说我最喜欢喝什么来着？");
  assert.match(latest(e).reply!.text,/草莓牛奶/);
  await s.say("诶，你还记得你第一次跟我说了什么吗？");
  const prev=JSON.parse(requests.at(-1)!.history!.at(-2)!.content);
  assert.match(prev.heardBefore,/那头当时的原话：「我最喜欢草莓牛奶。」/u);
  await s.say("我现在喜欢布丁。");
  const previous=requests.at(-2)!.history!;
  assert.deepEqual(previous,requests.at(-1)!.history!.slice(0,previous.length));
  await s.say("关于布丁那句话别再提了。");
  assert(!prompt(requests.at(-1)!).life?.taste);
  assert(!requests.at(-1)!.history!.some(h=>h.content.includes("我现在喜欢布丁")));
  assert(!prompt(requests.at(-1)!).life?.recall.length);
});

test("没有附带认知选择也能想起自己说过的界限；只在相关话题提起，不能自动变成许可",async t=>{
  const {s,e}=player();
  t.after(()=>s.close());
  s.ordinary({unified:false,async respond(r){
    if(r.task==="understand")return townInteractionMock.respond(r);
    return {text:JSON.stringify({say:"我还不想被看着。下次先问我。",refs:[]})};
  }});
  await s.say("你不想让我看的话，就跟我说一声。");
  const source=latest(e);
  assert(!source.reaction);
  const future=player(await aWeekLater(e.snapshot()));
  t.after(()=>future.s.close());
  await future.s.say("你记得我最喜欢什么吗？");
  assert.doesNotMatch(wire(future.requests.at(-1)!),/下次先问我/);
  await future.s.say("那我现在可以看你那边吗？");
  const active=prompt(future.requests.at(-1)!);
  assert.equal(active.life!.recall[0]!.from,source.id);
  assert.match(active.life!.recall[0]!.text,/下次先问我/);
  assert(!active.life!.outlook.comfortable&&!active.life!.outlook.space);
  assert(active.newImpression?.includes("space")&&active.newImpression.includes("comfortable"));
});

test("隔天能分开头一次听见的和自己第一句回话；没开口的那一下不是第一次回话",async t=>{
  const {e,s,requests}=player(samples.changed);
  t.after(()=>s.close());
  const [heard,spoken]=Object.values(interactionView(e).turns);
  assert(heard?.silence&&spoken?.reply);
  await s.say("诶，你还记得你第一次跟我说了什么吗？");
  const reply=prompt(requests.at(-1)!).life!.recall[0]!;
  assert.equal(reply.from,spoken.id);
  assert.equal(reply.kind,"reply");
  assert.equal(reply.quote,spoken.reply.text);
  await s.say("我第一次跟你说过什么来着？");
  const first=prompt(requests.at(-1)!).life!.recall[0]!;
  assert.equal(first.kind,"firstHeard");
  assert.equal(first.quote,heard.input);
  assert.equal(first.from,heard.id);
  await s.say("你第一次说起小狗是在什么时候？");
  assert(!prompt(requests.at(-1)!).life!.recall.some(e=>e.kind==="reply"));
  await s.say("那你现在信我是神明了吗？");
  const tail=requests.at(-1)!;
  assert(prompt(tail).notes["约好的那个人"]);
  assert.doesNotMatch(tail.prompt,/testWave|testNod|testShake|"reading"/);
  await s.say("还想试吗？");
  assert(prompt(requests.at(-1)!).menu?.moves.includes("testWave"));
});

test("开发者看见的是回执的缓存读写，不靠前缀长度猜；不入档",async t=>{
  const d=createModelDiagnostics(),e=town.restore(samples.together),s=bindMioSession(e,town,undefined,d);
  t.after(()=>s.close());d.configure(true);
  s.ordinary({unified:false,async respond(r){
    if(r.task==="understand")return townInteractionMock.respond(r);
    return providerCompletion(providerPresets.openai,"gpt-6.2-sol","",r.system,r.prompt,384,r.signal,async()=>Response.json({
      status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:'{"say":"哦。","refs":[]}'}]}],
      usage:{input_tokens:2402,output_tokens:39,input_tokens_details:{cached_tokens:1724,cache_write_tokens:65}},
    }),r.history,r.diagnostic,r.voiceFit?.prefix);
  }});
  await s.say("我回来了。");
  const trace=d.entries().find(e=>e.task==="express")!;
  assert.match(trace.decision!,/最近 6 小时/);
  assert.match(trace.decision!,/缓存读取 1724 · 写入 65/);
  assert.match(trace.request!,/prompt_cache_breakpoint/);
  assert(!writeManualSave(e.snapshot()).includes("缓存读取"));
});
