import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { providerPayload, providerPresets } from "../src/adapters/provider-api.ts";
import { officialTown } from "../src/app/town-session.ts";
import { connectOfficial } from "../src/app/mio-connection.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townVoiceBook as book } from "../src/content/town/voice-book.ts";
import { nextVirtualMidnight } from "../src/core/clock.ts";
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

test("正式连接合并来话，按当晚授权只发送澪的日结；不再单独请求旧的听话和回顾",async t=>{
  const current=officialTown(),e=current.start(8,"aoniwa-opening"),s=bindMioSession(e,current);
  const sent:{model:string;effort:string;input:string}[]=[];
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;s.close();});
  globalThis.fetch=async (_url,init)=>{
    const body=String(init!.body),b=JSON.parse(body);
    const wire=prepare({id:"fixture",protocol:"responses",operation:"completion",baseURL:config.baseURL,apiKey:"",body});
    assert.deepEqual(JSON.parse(wire.init.body),b);
    const input=Array.isArray(b.input)?b.input.at(-1).content:b.input;
    let text='{"ok":true}';
    if(input.startsWith("{")){
      sent.push({model:b.model,effort:b.reasoning.effort,input});
      text=JSON.stringify(JSON.parse(input).new_evidence_ids?{changes:[]}:JSON.parse(input).today?
        {diary:"有点困了。",memory_cards:[],friend_updates:[],mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[]}:
        {say:"听见了。",mind:"",do:{beat:"drop",action:null},mood:null});
    }
    return Response.json({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text}]}]});
  };
  await connectOfficial(s,"ordinary","gpt-6.2-sol","",reason=>assert.fail(reason),{},
    {...config,effort:"medium"},{daily:{model:"gpt-6.3-astra",effort:"low"}});
  await s.say("听得见吗？");
  assert.equal(sent.length,1);
  assert.deepEqual(JSON.parse(sent[0]!.input).incoming_messages,["听得见吗？"]);
  assert.doesNotMatch(sent[0]!.input,/associations|voiceReview|trustChange/);
  const midnight=nextVirtualMidnight(e.nowMs);
  e.advanceVirtual(midnight-e.nowMs);
  await s.settleOfflineDay(midnight);
  assert.deepEqual(sent.map(x=>[x.model,x.effort]),[["gpt-6.2-sol","medium"],["gpt-6.3-astra","low"],["gpt-6.2-sol","medium"]]);
  assert.ok(Array.isArray(JSON.parse(sent[2]!.input).new_evidence_ids));
  const night=JSON.parse(sent[1]!.input);
  assert.equal(night.actor,"lead");
  assert.equal(night.date,"2026-12-06");
  const pages=Object.values(view(current.restore(e.snapshot())).pages);
  assert.ok(pages.every(p=>p.actor==="lead"||p.result?.mode!=="model"));
  assert.equal(pages.find(p=>p.actor==="lead")?.result?.diary,"有点困了。");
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
