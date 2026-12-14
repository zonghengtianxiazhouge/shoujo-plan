import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { supportActions, supportIdea } from "../src/content/town/interventions.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { storyView } from "../src/story/runtime.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { promises, scrapbookReader } from "../src/player/scrapbook.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { at, town } from "./fixtures/lived-stories.ts";

const phone="能不能让澪有机会跟家里打个电话，聊聊伙食费？";
test("离线神谕允许换个说法，不抹掉限制、否定、第二个动作或强制结果",()=>{
  for(const [key,entry] of Object.entries(supportActions))assert.equal(supportIdea(entry.label),key);
  for(const [text,key] of [
    [phone,"family"],["让她跟班主任有机会单独谈谈分组。","teacher"],
    ["给澪一次找老师补课的机会","lesson"],["给她一个算算下周饭钱的机会吧","budget"],
    ["让澪有机会和诗织交换读书笔记","reading"],["希望让澪和千夏有机会好好聊聊。","friend"],
  ])assert.equal(supportIdea(text!),key);
  for(const text of ["别给她一个和家里商量伙食费的机会","让澪有机会跟家里聊聊伙食费，今晚必须打完",
    "给她一个明天和家里商量伙食费的机会","让她有机会跟家里聊聊伙食费并转给她五百元",
    "让千夏有机会跟家里聊聊伙食费","要不给家里打个电话？","给澪一次让家里转钱的机会"])
    assert.equal(supportIdea(text),undefined,text);
});

function load(save:string){
  const e=town.restore(readManualSave(save));
  return {e,p:mioPlayer(e,town),read:scrapbookReader(e)};
}
const call=(read:ReturnType<typeof scrapbookReader>)=>read.opportunities().find(o=>o.title==="给家里打电话");

async function saturday(seed:number){
  const e=town.start(seed,true),p=mioPlayer(e,town),read=scrapbookReader(e);
  for(let day=1;day<=6;day++){
    await p.advance(DAY_MS);
    if(day===4)assert.equal(await p.wish("给澪 205 元"),"神谕已生效");
  }
  assert.equal(e.nowMs,at(12,18));
  assert.equal(await p.wish(supportActions.teacher.label),"契机已创造");
  const untouched=writeManualSave(e.snapshot());
  assert.equal(await p.wish(phone),"契机已创造");
  assert.deepEqual(read.opportunities(),[]);
  await p.advance(60000);
  return {e,p,read,untouched};
}

test("同一刻两次神谕：没决定、留时间、真通话各自成笔，读档不带入另一条路",async()=>{
  for(const seed of [19,20261206]){
    const {e,p,read,untouched}=await saturday(seed);
    const first=call(read)!;
    assert.equal(first.at,at(12,18));
    assert.equal(first.steps.length,1);
    const step=first.steps[0]!;
    assert.match(step.title,seed===19?/没定下来/:/留了时间/);
    assert.equal(step.at,at(12,18,1));
    assert.equal(read().flatMap(l=>l.items).find(i=>i.id===step.id)?.opportunityAt,first.at);
    assert.ok(read.opportunities().some(o=>o.title.includes("班主任")&&o.steps.every(s=>s.id!==step.id)));
    assert.doesNotMatch(JSON.stringify(read.opportunities()),/divine|wish-|神谕|转了|家庭援助/);
    const waiting=writeManualSave(e.snapshot());
    const after=load(waiting);
    if(seed===20261206){
      assert.match((await p.say("电话打过了吗？",step.id)).text,/还没/);
      assert.match((await p.say("那后来呢？",step.id)).text,/还没/);
    }
    p.close();
    await after.p.advance(at(12,19,40)-after.e.nowMs);
    const result=call(after.read)!;
    assert.deepEqual(result.steps[0],step);
    assert.equal(result.steps.length,seed===19?1:2);
    if(seed===20261206){
      assert.equal(result.steps[1]?.at,at(12,19,39));
      assert.match(result.steps[1]!.title,/跟家里通了电话/);
      const response=await after.p.say("后来呢？",step.id);
      assert.match(response.text,/打过.*转了点伙食费/);
      assert.doesNotMatch(response.text,/神谕|机会|多亏你|谢谢你/);
    }else{
      const until=(time:number)=>after.p.advance(time-after.e.nowMs);
      await until(at(14,18));
      assert.equal(await after.p.wish("给澪一次找老师补课的机会"),"契机已创造");
      const lesson=()=>after.read.opportunities().find(o=>o.title==="去找老师补课")!;
      await until(at(15,18));
      assert.match(lesson().steps.at(-1)!.title,/补了补最近的课/);
      assert.equal(lesson().later,undefined);
      await until(at(15,19));
      const practice=lesson().later!;
      assert.equal(practice.length,1);
      assert.match(practice[0]!.title,/自己算了一遍/);
      const entry=after.read().flatMap(l=>l.items).find(i=>i.id===practice[0]!.id)!;
      assert.equal(entry.point,practice[0]!.id);
      assert.equal(entry.opportunityAt,undefined);
      assert.equal(call(after.read)?.later,undefined);
    }
    after.p.close();
    const back=load(waiting);
    assert.deepEqual(call(back.read),first);
    back.p.close();
    const other=load(untouched);
    await other.p.advance(at(12,19,40)-other.e.nowMs);
    assert.equal(call(other.read),undefined);
    other.p.close();
  }
});

test("打完电话再报信，没谈成的那次仍能翻回去，但不是履约",async()=>{
  const {e,p,read}=await saturday(20261206);
  const first=call(read)!.steps[0]!.id;
  const teacher=read.opportunities().find(o=>o.title.includes("班主任"))!.steps[0]!.id;
  await p.say("等你和千夏聊完了再告诉我。",teacher);
  await p.say("电话打完不用告诉我。",first);
  await p.say("跟家里商量好了再告诉我。",first);
  assert.equal(promises(read()).length,0);
  const phoneWords="电话打完告诉我一声。",teacherWords="等你和班主任聊完了再告诉我。";
  assert.match((await p.say(phoneWords,first)).text,/打完电话/);
  assert.match((await p.say(teacherWords,teacher)).text,/跟班主任谈完/);
  assert.deepEqual(promises(read()).map(p=>p.ribbon.kind),["等回音","等回音"]);
  const a=load(writeManualSave(e.snapshot()));p.close();
  const mark=(words:string)=>promises(a.read()).find(p=>p.ribbon.words===words)!.ribbon;
  const rows=()=>experiences(storyView(a.e),a.e.nowMs);
  await a.p.advance(at(12,19,38)-a.e.nowMs);
  assert.equal(mark(phoneWords).next,undefined);
  await a.p.advance(2*60000);
  assert.equal(mark(phoneWords).kind,"有了下文");
  assert.equal(mark(phoneWords).next!.at,at(12,19,39));
  assert.equal(mark(teacherWords).kind,"等回音");
  await a.p.advance(at(15,18)-a.e.nowMs);
  const closed=mark(teacherWords);
  assert.equal(closed.kind,"没能成行");
  const missed=rows().find(r=>r.fact.id===closed.next!.id)!;
  assert.equal(missed.phase,"missed");
  assert.ok(missed.unfulfilled&&!missed.promised&&!missed.waiting);
  assert.ok(rows().some(r=>r.phase==="changed"&&r.decision===missed.decision&&!r.promised));
  const back=load(writeManualSave(a.e.snapshot()));a.p.close();
  assert.deepEqual(promises(back.read()).find(p=>p.ribbon.origin===teacher)?.ribbon,closed);
  assert.match((await back.p.say("跟班主任谈得怎么样了？",teacher)).text,/没能去成|没谈成/);
  back.p.close();
});
