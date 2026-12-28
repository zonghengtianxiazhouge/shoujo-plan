import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { canReachVoice } from "../src/interaction/daily.ts";
import { command } from "../src/interaction/runtime.ts";
import { STATE, WORK } from "../src/interaction/state.ts";
import { confideTopic, shareTopic } from "../src/interaction/relationship.ts";
import { historyOfVoice } from "../src/interaction/voice-chapters.ts";
import { voiceView } from "../src/interaction/voice-book.ts";
import { contactReady, packet } from "../src/interaction/work.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { MINUTE } from "../src/life/types.ts";
import { fitRequest, flashSettings } from "../src/model/tasks.ts";
import { storyView } from "../src/story/runtime.ts";
import { milkReport } from "./fixtures/aftertalk.ts";
import { at, errands } from "./fixtures/lived-stories.ts";
import { evening, latest, voiceTown as town } from "./fixtures/voice-line.ts";
import { night, reloaded, view, type TownEngine } from "./fixtures/voice-reviews.ts";
import { delivered,exchange } from "./fixtures/voice-contract.ts";
import { forkSave } from "./fixtures/world-contract.ts";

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
    delivered(view(e),t);
    return t;
  }finally{session.close();}
}

function noListener(e:TownEngine) {
  const state=view(e);
  assert.equal(historyOfVoice(Object.values(state.turns),undefined,e.nowMs).phase,"M0");
  assert.deepEqual(Object.keys(state.intents),[]);
  assert.equal(contactReady(state,town.options,"lead",e.nowMs),false);
  assert.deepEqual(Object.keys(state.turns),[]);
  assert.ok(!Object.values(state.jobs).some(j=>j.task==="express"));
}

test("首次日结和主动时间点都没有默认听众，四个人的日记都不含声音回顾",async()=>{
  const e=town.start(20261206,"aoniwa");
  await night(e);
  const diaries=Object.values(view(e).jobs).filter(j=>j.task==="daily");
  assert.equal(diaries.length,4);
  for(const job of diaries) {
    const {profile,voiceReview}=JSON.parse(request(e,job.id).prompt);
    assert.equal(profile[8],"",job.id);
    assert.equal(voiceReview,undefined);
  }
  e.advanceVirtual(town.options.initiativeMinute*MINUTE);
  noListener(reloaded(e));
});

test("三日无人来话，照常生活，每天四份日记而不是给玩家的表达任务",async t=>{
  const e=town.start(20261206,"aoniwa"),session=bindMioSession(e,town);
  t.after(()=>session.close());
  for (const day of [7,8,9]) {
    await session.advance(at(day,18)-e.nowMs);
    noListener(e);
    assert.equal(Object.values(view(e).pages).filter(p=>p.result).length,4*(day-6));
  }
  const saved=reloaded(e),story=storyView(saved);
  noListener(saved);
  assert.ok(story.facts.some(f=>f.tag==="study-outline"));
  assert.ok(experiences(story,saved.nowMs).some(r=>r.action==="pantry"&&r.phase==="tried"));
});

test("第一句话订阅下一次实付，只有新成交才能开口；不是日常分享授权",async t=>{
  const e=errands.start(20261206),session=bindMioSession(e,errands);
  t.after(()=>session.close());
  const milk=(v:TownEngine)=>experiences(storyView(v),v.nowMs).filter(r=>r.action==="milk");
  await session.advance(at(8,18,14)-e.nowMs);
  assert.deepEqual(Object.keys(view(e).turns),[]);
  const firstTurn=await exchange(session,milkReport,milk(e)[0]!.fact.id);
  assert.equal(firstTurn.reply.takeIdea,true);
  const copy=forkSave(e,errands.restore),resume=bindMioSession(copy,errands);
  t.after(()=>resume.close());
  for (const day of [9,10,11]) {
    await resume.advance(at(day,17,10)-copy.nowMs);
    assert.deepEqual(Object.keys(view(copy).turns),[firstTurn.id]);
  }
  const promise=milk(copy)[0]!.waiting;
  assert.ok(promise);
  await resume.advance(at(12,18,20)-copy.nowMs);
  const [first,next]=milk(copy),s=view(copy),out=latest(copy);
  delivered(s,out);
  assert.equal(next!.promised,promise);
  assert.equal(out.opening,next!.fact.id);
  assert.equal(out.input,null);
  assert.ok(out.reply&&out.reply.at>=next!.fact.at);
  assert.equal(Object.keys(s.turns).length,2);
  for(const opening of [undefined,first!.fact.id])
    assert.equal(canReachVoice(errands.options,s,"lead",shareTopic,copy.nowMs,opening,copy.attribute.bind(copy)),false);
  assert.equal(latest(forkSave(copy,errands.restore)).id,out.id);
});

test("早于初遇的分享或倾诉不能在读档或后续谈话里补出收件人",async()=>{
  const e=town.start(20261206,"aoniwa");
  await night(e);
  e.advanceVirtual(town.options.initiativeMinute*MINUTE);
  const later=reloaded(e);
  later.advanceVirtual(50*MINUTE);
  await receive(later,"喂？","嗯？");
  await receive(later,"听得见吗？","听得见。");
  for(const topic of [shareTopic,confideTopic]){
    const snap=e.snapshot(),s=snap.world.attributes[STATE] as InteractionState;
    s.intents.lead={at:e.nowMs,topic};
    const copy=town.restore(snap);
    assert.equal(contactReady(view(copy),town.options,"lead",copy.nowMs),false);
    command(copy,WORK,{op:"contact",actor:"lead",timeline:s.timeline});
    assert.equal(Object.keys(view(copy).turns).length,0);
    const state=view(later);
    state.intents.lead={at:e.nowMs,topic};
    assert.equal(contactReady(state,town.options,"lead",later.nowMs+30*MINUTE),false);
  }
});

test("初次听见但沉默：隔天再搭话仍是陌生人，不能触发主动分享",async()=>{
  const e=evening();
  const first=await receive(e,"澪？",null);
  assert.ok(first.silence);
  const body=JSON.parse(request(e,"v-"+first.id).prompt);
  assert.match(body.profile[8],/陌生的声音/);
  assert.match(body.voiceBook,/头一回/);
  assert.doesNotMatch(body.together,/独自在家久了|好朋友|恩典/);
  const copy=reloaded(e);
  await night(copy);
  copy.advanceVirtual(town.options.initiativeMinute*MINUTE);
  assert.equal(view(copy).intents.lead,undefined);
  const spoken=await receive(copy,"听得见吗？","谁啊？");
  const contact=voiceView(book,view(copy),spoken,copy.nowMs);
  assert.equal(contact.prompt.chapter?.phase,"M1");
  assert.ok(contact.prompt.notes["还没搭话"]);
  assert.equal(contact.prompt.notes["头一声"],undefined);
});

test("两句真实来往才可分享；未交付、越域、未来或他人回执均不授权",async()=>{
  const e=evening();
  const first=await receive(e,"喂？","嗯？"),second=await receive(e,"听得见吗？","听得见。");
  const state=view(e);
  state.intents.lead={at:e.nowMs,topic:shareTopic};
  const ready=(s:InteractionState)=>contactReady(s,town.options,"lead",e.nowMs+60*MINUTE);
  assert.ok(ready(state));
  for(const receipt of [null,{...second.receipt!,scope:"outside" as const},{...second.receipt!,at:e.nowMs+MINUTE}]) {
    const copy=structuredClone(state);
    copy.turns[second.id]!.receipt=receipt;
    assert.equal(ready(copy),false);
  }
  const wrong=structuredClone(state);
  wrong.turns[first.id]!.actor="chinatsu";
  assert.equal(ready(wrong),false);
  assert.ok(ready(state));
});

test("今日认识不倒灌昨日日记：可分享，仍不授予朋友身份",async()=>{
  const e=evening();
  const previous=await night(e);
  const yesterday=JSON.parse(request(e,"d-lead-"+previous.day).prompt).profile[8];
  assert.equal(yesterday,"");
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
  assert.equal(JSON.parse(request(copy,"d-lead-"+previous.day).prompt).profile[8],yesterday);
  assert.ok(contactReady({...s,intents:{lead:{at:copy.nowMs,topic:shareTopic}}},town.options,"lead",copy.nowMs+60*MINUTE));
});
