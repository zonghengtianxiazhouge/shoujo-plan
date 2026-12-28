import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { scrapbook } from "../src/player/scrapbook.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import { at, latestTurn, moment, playUntil, errands as town } from "./fixtures/lived-stories.ts";
import { aftertalkFixture } from "./fixtures/aftertalk.ts";

const tooEarly="要不周五上午九点约诗织交换读书笔记吧。";
const instead="那下午四点二十呢？";

type Engine=ReturnType<typeof town.start>;
function resume(file:string){
  const e=town.restore(readManualSave(file));
  assert.equal(writeManualSave(e.snapshot()),file);
  return e;
}
function exchange(e:Engine){
  const plan=moment(e,"episode-exchange");
  return plan&&storyView(e).active["episode-"+plan.id]?.slot;
}
async function opening(){
  const e=town.restore(await aftertalkFixture("reading")),s=bindMioSession(e,town);
  try{
    await s.say(tooEarly);
    const turn=latestTurn(e);
    assert.equal(turn.receipt?.scene?.idea,"exchange");
    assert.equal(turn.reply?.takeIdea,false);
    assert.match(turn.reply!.text,/上午.*下午/);
    assert.equal(moment(e,"episode-exchange"),undefined);
    return {file:writeManualSave(e.snapshot()),turn};
  }finally{s.close();}
}

test("保留星期五的上下文：读回后补时间、进行中与完成后的同一页回顾",async t=>{
  const {file,turn}=await opening();
  const e=resume(file), session=bindMioSession(e,town);
  t.after(()=>session.close());
  await session.say(instead);
  const answer=latestTurn(e);
  assert.deepEqual([answer.input,answer.receipt?.scene?.fact,answer.reply?.takeIdea],[instead,turn.receipt?.scene?.fact,true]);
  const slot=exchange(e)!;
  assert.equal(slot.start,at(11,16,20));
  assert.deepEqual(slot.actors,["lead","shiori"]);
  for(const [when,line,pattern,done] of [
    [e.nowMs,"你们约的几点？",/16:20/,false],
    [at(11,16,25),"你和诗织几点结束的？",/还没看完/,false],
    [at(11,17,5),"你和诗织见到了吗？",/图书馆.*见了面/,true],
    [at(11,17,5),"你和诗织几点结束的？",/16:42/,true],
  ] as const){
    if(when>e.nowMs)await session.advance(when-e.nowMs);
    assert.equal(moment(e,"shared-notes")?.at,done?at(11,16,42):undefined);
    await session.say(line);
    assert.match(latestTurn(e).reply!.text,pattern);
  }
  const page=scrapbook(e).flatMap(l=>l.items).find(r=>r.began===slot.start)!;
  assert.deepEqual([page.at,page.past?.text,page.past?.leadIn],[at(11,16,42),instead,turn.reply!.text]);
});

test("同一提议分三路：换话题或截断钟点不能排约，略掉问号可以",async t=>{
  const {file}=await opening();
  for(const quote of [null,"那下午四点",instead.slice(0,-1)]){
    const e=resume(file),s=bindMioSession(e,town);
    t.after(()=>s.close());
    if(!quote)await s.say("你读到哪一段了？");
    else s.ordinary({async respond(r){
      if(r.task!=="understand")return townInteractionMock.respond(r);
      return {text:JSON.stringify({items:[{kind:"arrange",quote}],scope:"personal",idea:{key:"exchange",quote}})};
    }});
    await s.say(instead);
    const loaded=resume(writeManualSave(e.snapshot()));
    assert.equal(latestTurn(loaded).input,instead);
    const complete=quote===instead.slice(0,-1);
    assert.equal(Boolean(moment(loaded,"episode-exchange")),complete);
    assert.equal(exchange(loaded)?.start,complete?at(11,16,20):undefined);
  }
});

test("缺日期、否定、命令和歧义不排；周末同学换笔记可以成行",async t=>{
  const e=town.restore(await aftertalkFixture("reading")),s=bindMioSession(e,town);
  t.after(()=>s.close());
  for(const words of [instead,"不是让你约诗织交换笔记。","周五16:30你必须约诗织交换读书笔记。",instead,
    "要不周五17:20约诗织交换一下读书笔记吧。","周五四点和五点约诗织交换笔记吧。"]){
    await s.say(words);
    assert.ok(!moment(e,"episode-exchange"),words);
  }
  await s.say("要不周六下午四点二十约诗织交换一下读书笔记吧。");
  assert.equal(exchange(e)?.start,at(12,16,20));
  await s.advance(at(12,17,5)-e.nowMs);
  const loaded=resume(writeManualSave(e.snapshot()));
  assert.ok(moment(loaded,"shared-notes"));
  assert.ok(scrapbook(loaded).flatMap(l=>l.items).some(i=>i.began===at(12,16,20)));
});

test("班主任不排周末，明确换周三后才落到新的时段",async t=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.advance(at(7,18)-e.nowMs);
  await s.say("要不周六找班主任单独聊聊分组吧？");
  assert.match(latestTurn(e).reply!.text,/周末/);
  assert.ok(!moment(e,"episode-teacher"));
  await s.say("那周三下午五点呢？");
  assert.equal(storyView(resume(writeManualSave(e.snapshot()))).active["episode-teacher"]?.slot?.start,at(9,17));
});

test("周四拒绝不能自动顺延，周五重新约好仍没有完成记录",async t=>{
  const {e,s,until}=await playUntil("sheet");
  t.after(()=>s.close());
  await until(at(16,16,32));
  await s.say("分工表呢？",moment(e,"sheet-stopped")!.id);
  for(const [line,accepted] of [["周四16:28再约莉奈一起核对分工吧。",false],["那周五下午四点二十呢？",true]] as const){
    await s.say(line);
    const reply=latestTurn(e).reply!;
    assert.equal(reply.takeIdea,accepted);
    if(!accepted)assert.doesNotMatch(reply.text,/社团|社活/);
    assert.equal(Boolean(moment(e,"episode-recheck")),accepted);
    assert.equal(storyView(e).active["episode-recheck"]?.slot?.start,accepted?at(18,16,20):undefined);
    assert.equal(moment(e,"work-split-signed"),undefined);
  }
});
