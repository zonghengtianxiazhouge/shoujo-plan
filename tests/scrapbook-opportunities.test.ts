import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { supportActions, supportIdea } from "../src/content/town/interventions.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { scrapbookReader } from "../src/player/scrapbook.ts";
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

test("同一刻两次神谕：没决定、留时间、真通话各自成笔，读档不带入另一条路",async()=>{
  for(const seed of [19,20261206]){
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
