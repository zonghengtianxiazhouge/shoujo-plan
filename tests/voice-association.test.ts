import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { providerPayload, providerPresets } from "../src/adapters/provider-api.ts";
import { connectOfficial } from "../src/app/mio-connection.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townVoiceBook as book } from "../src/content/town/voice-book.ts";
import { nextVirtualMidnight } from "../src/core/clock.ts";
import { STATE } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { voiceView } from "../src/interaction/voice-book.ts";
import { associationMenu, checkAssociation } from "../src/interaction/voice-association.ts";
import { associatedHearing,signalKinds,subjects,topics,type Association } from "../src/model/voice-hearing.ts";
import { kinds } from "../src/model/language.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { evening,latest,voiceFixture,voiceTown as town } from "./fixtures/voice-line.ts";
import { recalledTown,reloaded,say,view } from "./fixtures/voice-reviews.ts";

const require=createRequire(import.meta.url);
const {prepare}=require("../desktop/host-model.cjs");
const template=require("../desktop/voice-hearing.json");
const base:Association={who:"speaker",topic:"ordinary",askingBack:true,recall:[],signals:[]};
const config={...providerPresets.openai,effort:"low" as const};
const format=(data:object)=>providerPayload(config,"gpt-6-luna","s",JSON.stringify(data),1024,[],"hearing").body.text!.format;
test("理解格式随实际菜单收紧。没有事件键不准作答，没有候选只能不选",()=>{
  const fields=template.format.schema.properties;
  assert.deepEqual(fields.items.items.properties.kind.enum,kinds);
  assert.deepEqual(fields.association.properties.who.enum,subjects);
  assert.deepEqual(fields.association.properties.topic.enum,topics);
  assert.deepEqual(fields.association.properties.signals.items.properties.kind.enum,signalKinds);
  const empty=JSON.parse(JSON.stringify(format({associations:{memories:[]}}))).schema.properties;
  assert.equal(empty.about.type,"null");assert.equal(empty.idea.type,"null");
  assert.equal(empty.association.properties.recall.maxItems,0);
  const next=JSON.parse(JSON.stringify(format({associations:{memories:[{key:"k100-2"}]},topics:{s1:"听过的事"}}))).schema.properties;
  assert.deepEqual(next.association.properties.recall.items.enum,["k100-2"]);
  assert.deepEqual(next.about.anyOf[1].properties.key.enum,["s1"]);
  assert.deepEqual(empty.idea,next.idea);
  assert.throws(()=>providerPayload(config,"gpt-6.2-sol","s","{}",1024,[],"hearing"));
  assert.throws(()=>providerPayload({...config,baseURL:"https://other.test"},"gpt-6-luna","s","{}",1024,[],"hearing"));
});
test("换一局或过一天只重用固定文本。证据和可选出处紧跟当轮，不能把历史插在前面",()=>{
  for(const [model,kind] of [["gpt-6.1-terra","hearing"],["gpt-6.2-sol","review"],["gpt-6.3-astra","review"]] as const){
    const material=(key:string)=>JSON.stringify(kind==="hearing"?{associations:{memories:[{key}]}}:
      {evidence:[],voiceReview:{period:"day",today:[{id:key}],earlier:[],quoteChoices:[key],activities:{}}});
    const make=(key:string)=>JSON.parse(JSON.stringify(providerPayload(config,model,"固定段",material(key),1024,[],kind).body));
    const first=make("day1"),next=make("day2");
    assert.deepEqual(first.input[0],next.input[0]);
    assert.equal(first.input[0].content[0].text,"固定段");
    assert.equal(first.input[0].content[0].prompt_cache_breakpoint.mode,"explicit");
    assert.equal(first.input[1].type,"configuration_update");
    assert.notDeepEqual(first.input[1],next.input[1]);
    assert.ok(JSON.stringify(first.input[1]).includes("day1"));
    assert.ok(!JSON.stringify(next).includes("day1"));
    assert.equal(next.input[2].content,material("day2"));
    assert.throws(()=>providerPayload(config,model,"固定段",material("day2"),1024,[{role:"user",content:"旧话"}],kind));
  }
});

test("引用编号还原同一条听到的原话，拒绝越界、重复、隐藏分句与越权动作",()=>{
  const line="你听见了吗？替我写份报告。";
  const input={items:[{kind:"ask",quote:"你听见了吗？"},{kind:"request",quote:"替我写份报告。"}],
    association:base,scope:{personal:["你听见了吗？"],specificEpisode:[],outside:["替我写份报告。"]},about:{key:"s1",item:1},idea:null};
  const heard=associatedHearing(input,line);
  assert.deepEqual(heard.about,{key:"s1",quote:"你听见了吗？"});
  assert.deepEqual(heard.scope,{personal:["你听见了吗？"]});
  for(const key of [2,0,10])assert.throws(()=>associatedHearing({...input,about:{key:"s1",item:key}},line));
  for(const association of [{...base,recall:["k2","k2"]},{...base,move:"heart"},{...base,who:"other",trust:999}])
    assert.throws(()=>associatedHearing({...input,association},line));
  assert.deepEqual(associatedHearing({...input,scope:"outside",about:null,association:{...base,recall:["k2"]}},line).association.recall,[]);
});

test("实际连接按任务分流；两次探测后每轮只有听话和表达。没有同词也可回想，只把选中的原片段交给扮演者",async t=>{
  const e=await recalledTown(),s=bindMioSession(e,town);
  const sent:{model:string;effort:string;structured:boolean}[]=[],messages:string[]=[];
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;s.close();});
  globalThis.fetch=async (url,init)=>{
    assert.equal(String(url),"https://api.openai.com/v1/responses");
    const b=JSON.parse(String(init!.body));
    const wire=prepare({id:"fixture",protocol:"responses",operation:"completion",baseURL:config.baseURL,apiKey:"",body:JSON.stringify(b)});
    assert.deepEqual(JSON.parse(wire.init.body),b);
    sent.push({model:b.model,effort:b.reasoning.effort,structured:!!b.text});
    let text='{"ok":true}';
    if(b.text){
      const {associations,original}=JSON.parse(b.input);
      assert.equal(associations.speaker,"晚风");
      assert(!b.input.includes("trustChange"));
      const key=associations.memories.find((m:{memory:string})=>m.memory.includes("栗子")).key;
      const recall=original.includes("叮铃铃")?[key]:original.includes("敢不敢")?
        associations.memories.filter((m:{memory:string})=>/推理小说|衣服/.test(m.memory)).map((m:{key:string})=>m.key):[];
      const subject=original.includes("敢不敢")?{who:"mio",askingBack:false}:{};
      text=JSON.stringify({items:[],association:{...base,...subject,recall},scope:"personal",about:null,idea:null});
    }else if(Array.isArray(b.input)){
      messages.push(b.input.at(-1).content);
      text=JSON.stringify({say:"我记得。",refs:[]});
    }
    return Response.json({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text}]}]});
  };
  await connectOfficial(s,"ordinary","gpt-6.2-sol","",reason=>assert.fail(reason),{},
    {...config,effort:"medium"},{understand:{model:"gpt-6-luna",effort:"low"}});
  assert.equal(sent.length,2);
  await s.say("那个一听叮铃铃就往前冲的小家伙呢？");
  const turn=latest(e);
  assert.equal(turn.reply?.text,"我记得。");
  assert.ok(turn.receipt?.association?.recall.length);
  assert.match(messages[0]!,/栗子/);
  assert.doesNotMatch(messages[0]!,/围巾|电影|talk-|k207\d+-|e0-firstHeard|associations/);
  assert.deepEqual(sent.slice(2),[
    {model:"gpt-6-luna",effort:"low",structured:true},{model:"gpt-6.2-sol",effort:"medium",structured:false}
  ]);
  const clone=reloaded(e);
  assert.deepEqual(latest(clone).receipt,turn.receipt);
  const bad=structuredClone(e.snapshot());
  (bad.world.attributes[STATE] as InteractionState).turns[turn.id]!.receipt!.association!.recall=[];
  assert.throws(()=>town.restore(bad),/联想与本人当时的理解回执不符/);
  await s.say("说起来，海边那家店还在吗？");
  assert.equal(sent.length,6);
  assert.doesNotMatch(messages[1]!,/海边捡的|吃面的时候/,"明确的空结果不再做关键词扩展");
  await s.say("一边吃我上次吃的那碗，一边猜咱俩说好的凶手，你敢不敢？");
  assert.equal(latest(e).receipt?.association?.who,"mio");
  const both=JSON.parse(messages[2]!).privateThoughts.remembered;
  assert.equal(both.length,2);
  assert.ok(both.some((x:string)=>/那头自己的事.*衣服/.test(x)));
  assert.ok(both.some((x:string)=>/我和那头之间的事.*推理小说/.test(x)));
});

test("理解显式选择 Terra 中档或 Luna xhigh；仅把 Terra 当主模型不扩大发送范围",async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  for(const [model,effort,explicit] of [
    ["gpt-6.1-terra","medium",true],["gpt-6-luna","xhigh",true],["gpt-6.1-terra","medium",false]
  ] as const){
    const e=evening(),s=bindMioSession(e,town);
    let checked=0;
    globalThis.fetch=async (_url,init)=>{
      const body=String(init!.body),b=JSON.parse(body);
      const accepted=prepare({id:"fixture",protocol:"responses",operation:"completion",baseURL:config.baseURL,apiKey:"",body});
      assert.deepEqual(JSON.parse(accepted.init.body),b);
      let text='{"ok":true}';
      const question=Array.isArray(b.input)?b.input.at(-1).content:b.input;
      if(question.startsWith("{")){
        const input=JSON.parse(question);
        if(input.original){
          checked++;
          assert.equal(b.model,model);assert.equal(b.reasoning.effort,effort);
          assert.equal(b.max_output_tokens,effort==="xhigh"?4096:2048);
          if(explicit&&model==="gpt-6.1-terra"){
            assert.equal(b.input[1].type,"configuration_update");
            assert.equal(b.input[1].text.format.name,"voice_hearing_v1");
            assert.equal(b.input[0].content[0].prompt_cache_breakpoint.mode,"explicit");
            assert.equal(b.text,undefined);
          }else assert.equal(!!b.text,explicit);
          assert.equal(!!input.associations,explicit);
          text=JSON.stringify({items:[],scope:"personal",...explicit?{association:base}:{},about:null,idea:null});
        }else text=JSON.stringify({say:"嗯。",refs:[]});
      }
      return Response.json({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text}]}]});
    };
    try{
      await connectOfficial(s,"ordinary",explicit?"gpt-6.2-sol":model,"",reason=>assert.fail(reason),{},
        {...config,effort:"medium"},explicit?{understand:{model,effort}}:{});
      await s.say("你在那边吗？");
      assert.equal(checked,1);
      const t=latest(reloaded(e));
      assert.deepEqual(t.receipt?.association,explicit?base:null);
      assert.equal(t.reply?.text,"嗯。");
    }finally{s.close();}
  }
});

test("联网日结走选择的日记模型；只有澪的一次请求有私人材料和受限回顾，读档不重复整理",async t=>{
  const e=evening();
  await say(e,"澪？","叫我晚风就好。","那只小狗叫栗子。");
  const s=bindMioSession(e,town),original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;s.close();});
  let requests=0,privateCalls=0;
  globalThis.fetch=async (_url,init)=>{
    const body=String(init!.body),b=JSON.parse(body);
    const wire=prepare({id:"fixture",protocol:"responses",operation:"completion",baseURL:config.baseURL,apiKey:"",body});
    assert.deepEqual(JSON.parse(wire.init.body),b);
    let text='{"ok":true}';
    const question=Array.isArray(b.input)?b.input.at(-1).content:b.input;
    if(question.startsWith("{")){
      requests++;
      const {voiceReview:v}=JSON.parse(question);
      assert.equal(b.model,"gpt-6.3-astra");assert.equal(b.reasoning.effort,"low");
      const page={diary:"今天有点困。",refs:[],summaries:[]};
      if(v){
        privateCalls++;
        assert.equal(b.store,false);
        assert.equal(b.prompt_cache_options.mode,"explicit");
        assert.equal(b.input.length,3);
        const [prefix,update,current]=b.input;
        assert.equal(prefix.role,"developer");
        assert.equal(prefix.content[0].prompt_cache_breakpoint.mode,"explicit");
        assert.equal(update.type,"configuration_update");
        assert.equal(update.text.format.name,"voice_review_v1");
        assert.equal(current.role,"user");
        assert.equal(b.text,undefined);
        assert.equal(v.today.at(-1).input,"那只小狗叫栗子。");
        assert(prefix.content[0].text.includes(book.self));
        assert(!JSON.stringify(prefix).includes("栗子"));
        const id=v.today.at(-1).id;
        const fields=update.text.format.schema.properties.review.properties.keep.items.properties;
        assert.deepEqual(fields.quoteFrom.anyOf[1].enum,v.quoteChoices);
        const note={text:"它叫栗子。",from:[id],who:"other",remind:null,quoteFrom:id};
        text=JSON.stringify({...page,review:{keep:[note],impression:null}});
      }else{
        assert.equal(b.text,undefined);
        assert.equal(typeof b.input,"string");
        assert(!body.includes("栗子"));
        text=JSON.stringify(page);
      }
    }
    return Response.json({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text}]}]});
  };
  await connectOfficial(s,"ordinary","gpt-6.2-sol","",reason=>assert.fail(reason),{},
    {...config,effort:"medium"},{daily:{model:"gpt-6.3-astra",effort:"low"}});
  const at=nextVirtualMidnight(e.nowMs);
  e.advanceVirtual(at-e.nowMs);
  await s.settleOfflineDay(at);
  const pages=Object.values(view(reloaded(e)).pages);
  assert.equal(requests,pages.length);assert.equal(privateCalls,1);
  assert.ok(pages.every(p=>p.result?.mode==="model"));
  const lead=pages.find(p=>p.actor==="lead")!;
  const result=lead.review!.outcome!;
  assert(!("skipped" in result));
  assert.equal(result.keep[0]!.text,"它叫栗子。");
  assert.equal(result.keep[0]!.quoteFrom,latest(e).id);
  assert(!JSON.stringify(lead.result).includes("栗子"));
});

test("交流的联想不能跨线；即使手填另一条线的键，也不会绕过程序复核",async()=>{
  const e=await recalledTown(),s=view(e),target={...latest(e),id:"future",at:e.nowMs};
  const active=associationMenu(s,book,target);
  const key=active.memories.find(m=>m.memory.includes("栗子"))!.key;
  const other=evening();
  assert.throws(()=>checkAssociation(view(other),book,target,{...base,recall:[key]}),/没有这条/);
  await say(e,"关于栗子的事别再提了。");
  assert.throws(()=>checkAssociation(view(e),book,target,{...base,recall:[key]}),/没有这条/);
  assert.doesNotMatch(JSON.stringify(associationMenu(view(e),book,target).memories),/栗子/);
});

test("一次试探的正确、错误和放弃只交给表达；引用、过期和没有试探照常理解",async()=>{
  const start=await voiceFixture("open");
  for(const [line,after,guess] of [
    ["你挥手了。",0,"wave"],["你摇头了。",0,"shake"],["我没看清。",0,"pass"],
    ["你挥手了。",240000,undefined],["刚才我说的是“你挥手了”，不是现在。",0,undefined],
  ] as const){
    const e=town.restore(start),t=latest(e),s=bindMioSession(e,town),tasks:string[]=[];
    if(after)e.advanceVirtual(after);
    try{
      s.ordinary({voiceAssociations:true,async respond(r){
        tasks.push(r.task);
        if(r.task==="understand"){
          const {associations}=JSON.parse(r.prompt);
          assert.doesNotMatch(JSON.stringify(associations.recent.at(-1)),/我挥了挥手/);
          return {text:JSON.stringify({items:[],scope:"personal",association:base,about:null,idea:null})};
        }
        return townInteractionMock.respond(r);
      }});
      await s.say(line);
      const next=latest(reloaded(e));
      assert.deepEqual(tasks,guess?["express"]:["understand","express"]);
      assert.deepEqual(next.encounter?.answer,guess?{to:t.id,guess}:undefined);
      assert.equal(next.receipt?.association?.who,guess?undefined:"speaker");
      if(guess){
        tasks.length=0;
        await s.say("你挥手了。");
        assert.deepEqual(tasks,["understand","express"]);
        assert.equal(latest(e).encounter?.answer,undefined);
      }
    }finally{s.close();}
  }
});

test("小模型能分清同一句话的不同指向；语义只影响文字选页，不能授予视野或伪造试探",async t=>{
  const initial=await recalledTown();
  for(const topic of ["ordinary","privacy"] as const){
    const e=reloaded(initial),s=bindMioSession(e,town);t.after(()=>s.close());
    s.ordinary({voiceAssociations:true,async respond(r){
      if(r.task==="understand")return {text:JSON.stringify({items:[],scope:"personal",association:{...base,topic},about:null,idea:null})};
      return townInteractionMock.respond(r);
    }});
    await s.say("行行行，那我不看了。");
    const now=latest(e),state=view(e),v=voiceView(book,state,now,state.jobs["v-"+now.id]!.created);
    assert.equal(v.prompt.chapter!.sight,topic==="privacy");
    assert.equal(v.prompt.menu?.readings.includes("space"),topic==="privacy");
    assert(!v.tags.has("matched")&&!v.prompt.menu?.moves.includes("heart"));
    reloaded(e);
  }
});
