import test,{type TestContext} from "node:test";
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
import { delivered,exchange,voiceArchive } from "./fixtures/voice-contract.ts";
import { latest,voiceFixture,voiceTown as town } from "./fixtures/voice-line.ts";
import { aWeekLater,lifeSamples,oneThing } from "./fixtures/voice-life.ts";

const samples=await lifeSamples();
const {prepare}=createRequire(import.meta.url)("../desktop/host-model.cjs");
const prompt=(r:TaskRequest)=>r.data.voiceBook as VoicePrompt;
const wire=(r:TaskRequest)=>JSON.stringify([r.system,r.history,r.prompt]);
const models=["gpt-6.2-sol","gpt-6.3-astra"] as const;
const defaults={...mockSettings,inputBudget:64_000};

function player(t:TestContext,snapshot=samples.together){
  const e=town.restore(snapshot);
  const requests:TaskRequest[]=[];
  const s=bindMioSession(e,town);
  t.after(()=>s.close());
  s.ordinary({async respond(r){
    if(r.task==="express")requests.push(r);
    return townInteractionMock.respond(r);
  }});
  const ask=async(input:string)=>{
    const before=requests.length;
    await s.say(input);
    const turn=latest(e);
    assert.equal(turn.input,input);
    delivered(interactionView(e),turn);
    assert.equal(requests.length,before+1);
    return requests[before]!;
  };
  return {e,s,requests,ask};
}

function checkDesktop(raw:string){
  const {baseURL,protocol}=providerPresets.openai;
  const outgoing=prepare({id:"voice-test",baseURL,protocol,apiKey:"",operation:"completion",body:raw});
  assert.equal(outgoing.init.body,raw);
  return JSON.parse(raw);
}

test("六小时整仍可见，晚一毫秒即退出；同刻后发言不回流到先前视角",async t=>{
  const {e,ask}=player(t,await voiceFixture("right"));
  const earlier=Object.values(interactionView(e).turns);
  const spoken=earlier[1]!;
  const r=await ask("我是神明。");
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
  const state=interactionView(e);
  assert.equal(voiceView(town.options.voiceBook!,state,earlier[0]!,e.nowMs).prompt.life!.exchanges.length,0);
  assert.deepEqual(dialogueWindow(earlier,end-1,new Set()),dialogueWindow(earlier,end,new Set()));
});

test("主动邀约保留动作和原话，不伪造玩家输入",()=>{
  const atDoor=town.restore(samples.atDoor);
  const last=latest(atDoor);
  const rows=dialogueWindow([last],atDoor.nowMs,new Set());
  assert.equal(rows[0]?.input,null);
  assert.equal(rows[0]?.say,last.reply?.text);
  assert.match(rows[0]!.action!,/点了点头/);
  assert.equal(rows.length,1);
});

test("第二次来话只追加历史；角色原文和规则固定，昵称、生活与选择放在动态段",async t=>{
  const {ask}=player(t);
  const first=await ask("我喜欢蓝莓蛋糕。");
  const second=await ask("那我喜欢什么？");
  assert.equal(first.system,second.system);
  assert(first.system.includes("你重视自主决定。"));
  assert(mioAuthorCard.includes(first.system.split("\n\n")[1]!));
  assert.doesNotMatch(first.system,/晚风|蓝莓蛋糕|神明|2026-|候选习惯|对白参考|{{|exactQuote/);
  assert.deepEqual(first.history,second.history!.slice(0,first.history!.length));
  assert.equal(second.history!.length,first.history!.length+2);
  assert.equal(JSON.parse(second.history!.at(-2)!.content).input,"我喜欢蓝莓蛋糕。");
  assert.match(second.prompt,/晚风/);
  assert.match(second.prompt,/我喜欢蓝莓蛋糕/);
  for(const model of models){
    const config={...providerPresets.openai,effort:"low" as const};
    const outgoing=(r:TaskRequest)=>providerPayload(config,model,r.system,r.prompt,384,r.history,r.voiceFit!.prefix);
    const raw=JSON.stringify(outgoing(second).body);
    const {input,store}=checkDesktop(raw);
    assert.equal(store,false);
    assert.equal(input[0].role,"developer");
    assert.equal(input[0].content[0].text,first.system);
    assert.equal(input[0].content[0].prompt_cache_breakpoint.mode,"explicit");
    assert.equal(input.at(-1).content,second.prompt);
    assert.equal((raw.match(/prompt_cache_breakpoint/g)??[]).length,3);
    const local=providerPayload({...config,baseURL:"http://127.0.0.1:8090/v1"},model,first.system,first.prompt,384,first.history,true);
    assert(!("prompt_cache_options" in local.body));
    const plain=providerPayload(config,model,"ordinary task","input",384);
    assert(!("prompt_cache_options" in plain.body));
    assert(!("prompt_cache_options" in providerPayload(config,"another",first.system,first.prompt,384,first.history,true).body));
  }
});

test("148 轮含生僻字的历史按完整轮次裁剪，当前消息不动，预算不足明确失败",async t=>{
  const r=await player(t).ask("澪，我来啦。"),book=prompt(r);
  const rows=Array.from({length:148},(_,i)=>({input:"原话 "+i+" 𠮷","say":"接话 "+i,at:1796672015000+i}));
  const data={...r.data,voiceBook:{...book,life:{...book.life!,exchanges:rows}}};
  const request={task:"express" as const,data};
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
  const retained=limit.history!.flatMap(m=>{
    const part=JSON.parse(m.content);
    return [...(part.earlier??[]),part];
  });
  const suffix=rows.slice(-limit.voiceFit!.retained);
  assert.deepEqual(retained.filter(m=>m.input).map(m=>m.input),suffix.map(m=>m.input));
  assert.deepEqual(retained.filter(m=>m.say).map(m=>m.say),suffix.map(m=>m.say));
  assert.throws(()=>fitRequest({defaults:{...mockSettings,inputBudget:512}},request),ContextInsufficient);
});

function album(r:TaskRequest){
  const book=prompt(r);
  const rows=Array.from({length:240},(_,i)=>({
    at:1796672015000+1000*i,input:i===96?null:"第"+i+"张 "+"铅笔印".repeat(80),
    ...i===97?{silent:true,action:"我点了点头。"}:{say:"第"+i+"次回应 "+"灯塔".repeat(36)},
    ...i===98?{heardAt:1796672015000,heardBefore:"先前说过的一句。"}:{},
  }));
  const input=(n:number)=>({task:"express" as const,data:{...r.data,
    voiceBook:{...book,life:{...book.life!,exchanges:rows.slice(0,n)}}}});
  return {input,rows};
}

for(const model of models){
  test(model+" 跨页不动前缀，桌面核对序列、沉默、主动来话与两种传输上限",async t=>{
    const {input,rows}=album(await player(t).ask("我刚翻到一本旧相册。"));
    assert.equal(fitRequest({defaults},input(100)).voiceFit!.cut,"context");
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
      const raw=JSON.stringify(body),messages=checkDesktop(raw).input;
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
    for(const [n,kib] of [[100,64],[rows.length,256]] as const){
      const bytes=1024*kib;
      const req=fitRequest({defaults,historyRoute:{...historyRoute,transportLimitBytes:bytes}},input(n));
      const fit=req.voiceFit!;
      assert.equal(fit.cut,"transport");
      assert.ok(fit.wireBytes!<=bytes);
      assert.equal(JSON.parse(req.history!.at(-2)!.content).input,rows[n-1]!.input);
      assert.ok(fit.retained>0&&fit.retained<n);
    }
  });
}

test("混合委托只发个人原句；撤回后连旧引用、复述和离线摘要都不再外发，原档保留",async t=>{
  const {e,s}=player(t);
  const sent:TaskRequest[]=[];
  s.ordinary({async respond(r){
    if(r.task==="understand"&&r.data.original===oneThing+"代写这份报告。")
      return {text:JSON.stringify({items:[],scope:{personal:[oneThing],outside:["代写这份报告。"]}})};
    if(r.task==="express")sent.push(r);
    return townInteractionMock.respond(r);
  }});
  const heard=await exchange(s,oneThing+"代写这份报告。");
  assert.deepEqual(heard.receipt.scope,{personal:[oneThing]});
  const id=heard.id;
  assert(latest(e).reaction?.remember);
  await s.say("我跟你说过的那只小狗叫什么来着？");
  assert.match(latest(e).reply!.text,/栗子/);
  assert(!sent.some(r=>wire(r).includes("代写")));
  await s.say("刚才那句话别再提了。");
  assert(!wire(sent.at(-1)!).includes("栗子"));
  const again=player(t,voiceArchive(e));
  const actual=await again.ask("你还记得那只小狗吗？");
  assert.doesNotMatch(wire(actual),/栗子|代写/);
  assert(!prompt(actual).life?.recall.some(e=>e.from===id));
  assert.equal(interactionView(again.e).turns[id]!.input,oneThing+"代写这份报告。");
});

test("改口后只有问过去才带旧口味；明确否定和再次声明分别更新偏好",async t=>{
  const {e,ask}=player(t);
  assert.match((await ask("你还记得我最喜欢什么吗？")).prompt,/我最喜欢草莓牛奶。/);
  await ask("其实我最近更喜欢布丁。");
  const current=await ask("那下次给我留哪个？");
  assert.equal(latest(e).receipt?.scene,undefined);
  assert.match(latest(e).reply!.text,/布丁/);
  assert.doesNotMatch(JSON.stringify(JSON.parse(current.prompt).memories),/草莓牛奶/);
  const older=await ask("我以前最喜欢什么？");
  assert.match(latest(e).reply!.text,/草莓牛奶/);
  assert.match(older.prompt,/后来改了口/);
  await ask("我现在不喜欢布丁了。");
  assert(!prompt(await ask("那我喜欢什么？")).life?.taste);
  assert.equal(prompt(await ask("我最喜欢草莓牛奶。")).life?.taste,"草莓牛奶");
  assert(!latest(e).receipt?.scene);
});

test("同一个追问只有玩过才能回看；没有共同经历不开放菜单",async t=>{
  for(const hasPlayed of [true,false]){
    const {s,e}=player(t,hasPlayed?samples.together:await voiceFixture("first"));
    const requests:TaskRequest[]=[];
    s.ordinary({async respond(r){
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
    assert.deepEqual(latest(town.restore(voiceArchive(e))),latest(e));
  }
});

test("共同偏好必须保留原来的说话人，撤回不能残留在旧引文",async t=>{
  const {e,ask}=player(t);
  await ask("我昨天说我最喜欢喝什么来着？");
  assert.match(latest(e).reply!.text,/草莓牛奶/);
  const reply=await ask("诶，你还记得你第一次跟我说了什么吗？");
  const prev=JSON.parse(reply.history!.at(-2)!.content);
  assert.match(prev.heardBefore,/那头当时的原话：「我最喜欢草莓牛奶。」/u);
  const current=await ask("我现在喜欢布丁。");
  assert.deepEqual(reply.history,current.history!.slice(0,reply.history!.length));
  const withdrawn=await ask("关于布丁那句话别再提了。");
  assert(!prompt(withdrawn).life?.taste);
  assert(!withdrawn.history!.some(h=>h.content.includes("我现在喜欢布丁")));
  assert(!prompt(withdrawn).life?.recall.length);
});

test("一周后只在相关话题提醒曾说过的界限，界限不能自动变成许可",async t=>{
  const {s,e}=player(t);
  s.ordinary({async respond(r){
    if(r.task==="understand")return townInteractionMock.respond(r);
    return {text:JSON.stringify({say:"我还不想被看着。下次先问我。",refs:[]})};
  }});
  const source=await exchange(s,"你不想让我看的话，就跟我说一声。");
  assert(!source.reaction);
  const future=player(t,await aWeekLater(voiceArchive(e)));
  assert.doesNotMatch(wire(await future.ask("你记得我最喜欢什么吗？")),/下次先问我/);
  const active=prompt(await future.ask("那我现在可以看你那边吗？"));
  assert.equal(active.life!.recall[0]!.from,source.id);
  assert.match(active.life!.recall[0]!.text,/下次先问我/);
  assert(!active.life!.outlook.comfortable&&!active.life!.outlook.space);
  assert(active.newImpression?.includes("space")&&active.newImpression.includes("comfortable"));
});

test("首句听见与首句回话分别查来源，沉默不是回答，追问神明不能泄漏试探",async t=>{
  const {e,ask}=player(t,samples.changed);
  const [heard,spoken]=Object.values(interactionView(e).turns);
  assert(heard?.silence&&spoken?.reply);
  const reply=prompt(await ask("诶，你还记得你第一次跟我说了什么吗？")).life!.recall[0]!;
  assert.equal(reply.from,spoken.id);
  assert.equal(reply.kind,"reply");
  assert.equal(reply.quote,spoken.reply.text);
  const first=prompt(await ask("我第一次跟你说过什么来着？")).life!.recall[0]!;
  assert.equal(first.kind,"firstHeard");
  assert.equal(first.quote,heard.input);
  assert.equal(first.from,heard.id);
  assert(!prompt(await ask("你第一次说起小狗是在什么时候？")).life!.recall.some(e=>e.kind==="reply"));
  const tail=await ask("那你现在信我是神明了吗？");
  assert(prompt(tail).notes["约好的那个人"]);
  assert.doesNotMatch(tail.prompt,/testWave|testNod|testShake|"reading"/);
  assert(prompt(await ask("还想试吗？")).menu?.moves.includes("testWave"));
});

test("缓存诊断读写量只取服务回执，保存后对话仍在、诊断不在",async t=>{
  const d=createModelDiagnostics(),e=town.restore(samples.together),s=bindMioSession(e,town,undefined,d);
  t.after(()=>s.close());d.configure(true);
  s.ordinary({async respond(r){
    if(r.task==="understand")return townInteractionMock.respond(r);
    return providerCompletion(providerPresets.openai,"gpt-6.2-sol","",r.system,r.prompt,384,r.signal,async()=>Response.json({
      status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:'{"say":"哦。","refs":[]}'}]}],
      usage:{input_tokens:2402,output_tokens:39,input_tokens_details:{cached_tokens:1724,cache_write_tokens:65}},
    }),r.history,r.diagnostic,r.voiceFit?.prefix);
  }});
  const turn=await exchange(s,"我回来了。");
  assert.equal(turn.reply.text,"哦。");
  const trace=d.entries().find(e=>e.task==="express")!;
  assert.match(trace.decision!,/最近 6 小时/);
  assert.match(trace.decision!,/缓存读取 1724 · 写入 65/);
  assert.match(trace.request!,/prompt_cache_breakpoint/);
  const saved=voiceArchive(e);
  assert.doesNotMatch(JSON.stringify(saved),/缓存读取|prompt_cache_breakpoint/);
  assert.equal(latest(town.restore(saved)).id,turn.id);
});
