import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { command } from "../src/interaction/runtime.ts";
import { STATE, WORK } from "../src/interaction/state.ts";
import { confideTopic, shareTopic } from "../src/interaction/relationship.ts";
import { historyOfVoice } from "../src/interaction/voice-chapters.ts";
import { voiceView } from "../src/interaction/voice-book.ts";
import { contactReady, packet } from "../src/interaction/work.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { MINUTE } from "../src/life/types.ts";
import { fitRequest, flashSettings } from "../src/model/tasks.ts";
import { evening, latest, voiceTown as town } from "./fixtures/voice-line.ts";
import { night, reloaded, view, type TownEngine } from "./fixtures/voice-reviews.ts";

const book=town.options.voiceBook!;
function request(e:TownEngine,id:string){
  const s=view(e), job=s.jobs[id]!;
  return fitRequest({defaults:{...flashSettings,inputBudget:64000}},packet(s,town.options,job,e));
}

// Controlled receipts only: check what is sent, not how a provider writes.
async function receive(e:TownEngine,word:string,reply:string|null){
  const session=bindMioSession(e,town);
  try{
    session.ordinary({async respond(r){
      if(r.task==="understand")return {text:JSON.stringify({scope:"personal",items:[],about:null,idea:null})};
      assert.equal(r.task,"express");
      return {text:JSON.stringify(reply===null?{silence:true}:{say:reply,refs:[]})};
    }});
    await session.say(word);
    const t=latest(e);
    assert.equal(t.input,word);
    assert.ok(reply===null?t.silence:t.reply?.text===reply);
  }finally{session.close();}
}

test("普通学校局：玩家没说过话，日记与主动分享里都没有一位隐形听众",async()=>{
  const e=town.start(20261206,"school");
  await night(e);
  const diaries=Object.values(view(e).jobs).filter(j=>j.task==="daily");
  assert.equal(diaries.length,4);
  for(const job of diaries){
    const body=JSON.parse(request(e,job.id).prompt);
    assert.equal(body.profile[8],"",job.id);
    assert.equal(body.voiceReview,undefined);
  }
  e.advanceVirtual(town.options.initiativeMinute*MINUTE);
  const copy=reloaded(e),s=view(copy);
  assert.deepEqual(Object.keys(s.intents),[]);
  assert.equal(historyOfVoice(Object.values(s.turns),undefined,copy.nowMs).phase,"M0");
  assert.equal(contactReady(s,town.options,"lead",copy.nowMs),false);
});

test("旧档里没人听过的分享和倾诉，不能靠读档或之后的初遇补出收件人",async()=>{
  const e=town.start(20261206,true);
  await night(e);
  e.advanceVirtual(town.options.initiativeMinute*MINUTE);
  for(const topic of [shareTopic,confideTopic]){
    const snap=e.snapshot(),s=snap.world.attributes[STATE] as InteractionState;
    s.intents.lead={at:e.nowMs,topic};
    const copy=town.restore(snap);
    assert.equal(contactReady(view(copy),town.options,"lead",copy.nowMs),false);
    command(copy,WORK,{op:"contact",actor:"lead",timeline:s.timeline});
    assert.equal(Object.keys(view(copy).turns).length,0);
    const later=town.restore(e.snapshot());
    later.advanceVirtual(50*MINUTE);
    await receive(later,"喂？","嗯？");
    await receive(later,"听得见吗？","听得见。");
    const state=view(later);
    state.intents.lead={at:e.nowMs,topic};
    assert.equal(contactReady(state,town.options,"lead",later.nowMs+30*MINUTE),false);
  }
});

test("只听见过一次但没有搭腔，还谈不上日常分享；初遇不继承旁观者的熟悉",async()=>{
  const e=evening();
  await receive(e,"澪？",null);
  const first=latest(e);
  assert.ok(first.silence);
  const body=JSON.parse(request(e,"v-"+first.id).prompt);
  assert.match(body.profile[8],/陌生的声音/);
  assert.match(body.voiceBook,/头一回/);
  assert.doesNotMatch(body.together,/独自在家久了|好朋友|恩典/);
  await night(e);
  e.advanceVirtual(town.options.initiativeMinute*MINUTE);
  assert.equal(view(e).intents.lead,undefined);
  await receive(e,"听得见吗？","谁啊？");
  const contact=voiceView(book,view(e),latest(e),e.nowMs);
  assert.equal(contact.prompt.chapter?.phase,"M1");
  assert.ok(contact.prompt.notes["还没搭话"]);
  assert.equal(contact.prompt.notes["头一声"],undefined);
});

test("未送达、超出本人可听范围和他人的听闻，都不能建立联系",async()=>{
  const e=evening();
  await receive(e,"喂？","嗯？");
  await receive(e,"听得见吗？","听得见。");
  const s=view(e);
  s.intents.lead={at:e.nowMs,topic:shareTopic};
  const ready=()=>contactReady(s,town.options,"lead",e.nowMs+60*MINUTE);
  assert.ok(ready());
  const [first,second]=Object.values(s.turns);
  const receipt=second!.receipt!;
  second!.receipt=null;
  assert.equal(ready(),false);
  second!.receipt={...receipt,scope:"outside"};
  assert.equal(ready(),false);
  second!.receipt={...receipt,at:e.nowMs+MINUTE};
  assert.equal(ready(),false);
  second!.receipt=receipt;
  first!.actor="chinatsu";
  assert.equal(ready(),false);
});

test("昨日没听过，今天聊过书：昨天的日记不倒灌，今天的来往也不变成朋友身份",async()=>{
  const e=evening();
  const previous=await night(e);
  e.advanceVirtual(18*60*MINUTE);
  await receive(e,"听得见吗？","谁呀？");
  await receive(e,"你看推理小说会先翻到最后吗？","那还有什么意思。");
  const copy=reloaded(e),t=latest(copy),s=view(copy);
  const frame=voiceView(book,s,t,copy.nowMs);
  assert.equal(frame.prompt.chapter?.phase,"M2");
  assert.ok(!frame.tags.has("friend"));
  const message=request(copy,"v-"+t.id);
  assert.match(JSON.stringify(message.history),/听得见吗/);
  assert.doesNotMatch(JSON.parse(message.prompt).voiceBook,/当朋友/);
  assert.equal(JSON.parse(request(copy,"d-lead-"+previous.day).prompt).profile[8],"");
  assert.ok(contactReady({...s,intents:{lead:{at:copy.nowMs,topic:shareTopic}}},town.options,"lead",copy.nowMs+60*MINUTE));
});
