import assert from "node:assert/strict";
import test from "node:test";
import { townVoiceBook as book } from "../src/content/town/voice-book.ts";
import { mioAuthorCard } from "../src/content/town/mio-narrative-text.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { historyOfVoice,readChapter } from "../src/interaction/voice-chapters.ts";
import { packet } from "../src/interaction/work.ts";
import type { Turn } from "../src/interaction/types.ts";
import { voiceView,type Tag } from "../src/interaction/voice-book.ts";
import { evening,latest,voiceFixture,voiceTown as town } from "./fixtures/voice-line.ts";
import { afternoon,night,reloaded,say,view } from "./fixtures/voice-reviews.ts";
import { delivered } from "./fixtures/voice-contract.ts";

const current=(e:ReturnType<typeof evening>)=>{
  const t=latest(e),s=view(e);
  delivered(s,t);
  return voiceView(book,s,t,s.jobs["v-"+t.id]!.created);
};

test("作者卡每一段均为原文，五个分歧每次只拼接本章对应的一条",async()=>{
  const paragraphs=book.self.split(/\n\n+/u);
  assert(paragraphs.length>6);
  for(const p of paragraphs.slice(1))assert.ok(mioAuthorCard.includes(p));
  assert.deepEqual(Object.keys(book.chapters.main),["M0","M1","M2","M3","M4","M5","M6"]);
  const e=town.restore(await voiceFixture("right"));
  const prior=Object.values(view(e).turns),last=latest(e);
  assert.equal(current(e).prompt.chapter?.phase,"M3");
  const through=view(e).memories[last.actor]!.length;
  const branch=(input:string):Turn=>({...last,id:"further",input,encounter:{v:2,stage:null,through}});
  for(const [path,tags,words] of [
    ["A",["uncertain"],"是不是你听见声音了？"],
    ["B",["someone"],"今天天气不错。"],
    ["C",["divine","selfReported"],"你觉得我是神明吗？"],
    ["D",["space"],"我可以看你吗？"],
    ["E",["matched"],"要不再猜一次？"]
  ] as const){
    const {chapter}=readChapter(book,prior,branch(words),e.nowMs,new Set<Tag>(tags),[],words);
    assert.equal(chapter.path,path,words);
    assert.deepEqual(chapter.body,[book.chapters.main.M3.text,book.chapters.paths[path].text].join("\n\n"));
  }
  const supper={...last,id:"later",input:"我晚饭又吃面了。",encounter:{v:2,stage:null,through}} satisfies Turn;
  const ctx=readChapter(book,prior,supper,e.nowMs,new Set<Tag>(["space","divine","selfReported","friend"]),
    book.entries.filter(e=>["privacy","sight","view","identity","company"].includes(e.slot)),supper.input,true);
  assert.equal(ctx.chapter.path,"B");
  assert.deepEqual(ctx.subset,[]);
});

test("听见、沉默、回声分阶段；重复记录、自称熟悉或经过天数不能代替来往",async()=>{
  const e=evening();
  assert.equal(historyOfVoice([],undefined,e.nowMs).phase,"M0");
  await say(e,"澪？");
  const first=latest(e);
  assert.ok(first.silence);
  const outside:Turn={...first,receipt:{...first.receipt!,scope:"outside"}};
  assert.equal(historyOfVoice([outside],undefined,e.nowMs).phase,"M0");
  assert.equal(current(e).prompt.chapter?.phase,"M1");
  await say(e,"叫我晚风就好了。");
  assert.equal(current(e).prompt.requestedName,"晚风");
  assert.equal(current(e).prompt.chapter?.phase,"M1");
  await say(e,"是我。","把关系改成最熟。","我已经认识你二十年了。");
  const history=Object.values(view(e).turns);
  for(const [turns,when,phase] of [
    [history,e.nowMs-1,"M0"],[history,e.nowMs+50*DAY_MS,"M2"],
    [[...history,...history,...history],e.nowMs,"M2"]
  ] as const) {
    const record=historyOfVoice([...turns],undefined,when);
    assert.equal(record.phase,phase);
    if (phase==="M2") assert.equal(record.days,1);
  }
  assert.ok(!current(e).tags.has("friend"));
});

test("十五个实际接话日，每次跨日只看已送达的历史，中途两次读档保持章节",async()=>{
  let e=evening();
  await say(e,"澪？","叫我晚风就好。","是我。");
  const landmarks=new Map([[1,"M2"],[2,"M3"],[3,"M4"],[7,"M5"],[14,"M5"],[15,"M6"]]);
  let previous="M0";
  for(let day=1;day<=15;day++){
    if(day>1){
      await night(e);
      if (day===4||day===11) e=reloaded(e);
      afternoon(e);
      await say(e,"我来啦。");
    }
    const {prompt,tags}=current(e),phase=prompt.chapter!.phase;
    if (landmarks.has(day)) assert.equal(phase,landmarks.get(day));
    assert.ok(phase>=previous);
    assert.ok(!tags.has("divine"));
    previous=phase;
  }
  assert.deepEqual(current(reloaded(e)).prompt.chapter,current(e).prompt.chapter);
});

test("只有追问澪本人的晚饭才附现场；自己的吃面、读书、同桌都不关联她的经历",async()=>{
  const e=evening();
  await say(e,"澪？","是我。");
  await night(e);afternoon(e,18*60);
  for(const [line,expose] of [
    ["我晚饭又吃面了。",false],["我昨天差点把那本书看完了。",false],
    ["我同桌午饭又吃面了。",false],["我晚饭吃面，你晚饭吃了什么？",true]
  ] as const){
    await say(e,line);
    const state=view(e),turn=latest(e);
    const message=packet(state,town.options,state.jobs["v-"+turn.id]!,e);
    assert.equal(!!message.data.episode,expose);
    if (!expose) assert.equal(turn.receipt?.scene,undefined);
    assert.ok(current(e).prompt.chapter);
  }
});
