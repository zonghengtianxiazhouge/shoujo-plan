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

const current=(e:ReturnType<typeof evening>)=>{
  const t=latest(e),s=view(e);
  return voiceView(book,s,t,s.jobs["v-"+t.id]!.created);
};
test("作者人格保持逐段原文；每次只有这一页、至多一条分歧和一次过渡",async()=>{
  const paragraphs=book.self.split(/\n\n+/u);
  assert(paragraphs.length>6);
  for(const p of paragraphs.slice(1))assert.ok(mioAuthorCard.includes(p));
  assert.deepEqual(Object.keys(book.chapters.main),["M0","M1","M2","M3","M4","M5","M6"]);
  const e=town.restore(await voiceFixture("right"));
  const prior=Object.values(view(e).turns),last=latest(e);
  assert.equal(current(e).prompt.chapter?.phase,"M3");
  for(const [path,tags,words] of [
    ["A",["uncertain"],"是不是你听见声音了？"],
    ["B",["someone"],"今天天气不错。"],
    ["C",["divine","selfReported"],"你觉得我是神明吗？"],
    ["D",["space"],"我可以看你吗？"],
    ["E",["matched"],"要不再猜一次？"]
  ] as const){
    const t={...last,id:"further",input:words,encounter:{v:2,stage:null}} satisfies Turn;
    const {chapter}=readChapter(book,prior,t,e.nowMs,new Set<Tag>(tags),[],words);
    assert.equal(chapter.path,path,words);
    assert.equal(chapter.body,book.chapters.main.M3.text+"\n\n"+book.chapters.paths[path].text);
  }
  const supper={...last,id:"later",input:"我晚饭又吃面了。",encounter:{v:2,stage:null}} satisfies Turn;
  const ctx=readChapter(book,prior,supper,e.nowMs,new Set<Tag>(["space","divine","selfReported","friend"]),
    book.entries.filter(e=>["privacy","sight","view","identity","company"].includes(e.slot)),supper.input,true);
  assert.equal(ctx.chapter.path,"B");
  assert.deepEqual(ctx.subset,[]);
});

test("不是听够几句就升级：没听到、沉默、同日连发和长时间离线不建立共同经历",async()=>{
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
  const ctx=historyOfVoice(history,undefined,e.nowMs+50*DAY_MS);
  assert.equal(ctx.phase,"M2");
  assert.equal(ctx.days,1);
  assert.equal(historyOfVoice([...history,...history,...history],undefined,e.nowMs).phase,"M2");
  assert.equal(historyOfVoice(history,undefined,e.nowMs-1).phase,"M0");
  assert(!current(e).tags.has("friend"));
});

test("十五天实走、日结再读档，阶段源自各天的相互接话而非信任或存档字段",async()=>{
  let e=evening();
  await say(e,"澪？","叫我晚风就好。","是我。");
  const phases:string[]=[];
  for(let day=1;day<=15;day++){
    if(day!==1){
      await night(e);
      if(day===4||day===11)e=reloaded(e);
      afternoon(e);
      await say(e,"我来啦。");
    }
    phases.push(current(e).prompt.chapter!.phase);
    assert(!current(e).tags.has("divine"));
  }
  assert.deepEqual([phases[0],phases[1],phases[2],phases[6],phases[13],phases[14]],["M2","M3","M4","M5","M5","M6"]);
  assert.deepEqual(current(reloaded(e)).prompt.chapter,current(e).prompt.chapter);
});

test("谈自己吃面、读完一本书、讲自己的同桌，不把她的饭和同学接进来",async()=>{
  const e=evening();
  await say(e,"澪？","是我。");
  await night(e);afternoon(e,18*60);
  const meal=()=>packet(view(e),town.options,view(e).jobs["v-"+latest(e).id]!,e).data.episode;
  for(const line of ["我晚饭又吃面了。","我昨天差点把那本书看完了。","我同桌午饭又吃面了。"]){
    await say(e,line);
    assert.equal(latest(e).receipt?.scene,undefined);
    assert.equal(meal(),undefined);
    assert.ok(current(e).prompt.chapter);
  }
  await say(e,"我晚饭吃面，你晚饭吃了什么？");
  assert.ok(meal());
})
