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

test("只补钟点也能接上原来的星期五，存读后从本人同意走到真的见面",async()=>{
  const e=town.restore(await aftertalkFixture("reading")),chat=bindMioSession(e,town);
  await chat.say(tooEarly);
  const offer=latestTurn(e);
  assert.equal(offer.receipt?.scene?.idea,"exchange");
  assert.equal(offer.reply?.takeIdea,false);
  assert.match(offer.reply!.text,/上午.*下午/);
  assert.ok(!moment(e,"episode-exchange"));
  const saved=writeManualSave(e.snapshot());
  chat.close();

  const b=town.restore(readManualSave(saved)),s=bindMioSession(b,town);
  await s.say(instead);
  const accepted=latestTurn(b);
  assert.equal(accepted.input,instead);
  assert.equal(accepted.receipt?.scene?.fact,offer.receipt?.scene?.fact);
  assert.equal(accepted.reply?.takeIdea,true);
  const meeting=moment(b,"episode-exchange")!;
  const slot=storyView(b).active["episode-"+meeting.id]!.slot!;
  assert.equal(slot.start,at(11,16,20));
  assert.deepEqual(slot.actors,["lead","shiori"]);
  assert.ok(!moment(b,"shared-notes"));
  await s.say("你们约的几点？");
  assert.match(latestTurn(b).reply!.text,/16:20/);
  await s.advance(at(11,16,25)-b.nowMs);
  await s.say("你和诗织几点结束的？");
  assert.match(latestTurn(b).reply!.text,/还没看完/);
  await s.advance(at(11,17,5)-b.nowMs);
  assert.equal(moment(b,"shared-notes")?.at,at(11,16,42));
  const page=scrapbook(b).flatMap(l=>l.items).find(r=>r.began===at(11,16,20))!;
  assert.equal(page.at,at(11,16,42));
  assert.equal(page.past?.text,instead);
  assert.equal(page.past?.leadIn,offer.reply!.text);
  await s.say("你和诗织见到了吗？");
  assert.match(latestTurn(b).reply!.text,/图书馆.*见了面/);
  await s.say("你和诗织几点结束的？");
  assert.match(latestTurn(b).reply!.text,/16:42/);
  s.close();

  const other=town.restore(readManualSave(saved)),q=bindMioSession(other,town);
  await q.say("你读到哪一段了？");
  await q.say(instead);
  assert.ok(!moment(other,"episode-exchange"));
  q.close();
});

test("改时间时，理解引文可以省略句末问号，但不能只截取半个时间",async()=>{
  const e=town.restore(await aftertalkFixture("reading")),s=bindMioSession(e,town);
  await s.say(tooEarly);
  const save=writeManualSave(e.snapshot());
  s.close();
  for(const [quote,complete] of [[instead.slice(0,-1),true],["那下午四点",false]] as const){
    const b=town.restore(readManualSave(save)),chat=bindMioSession(b,town);
    chat.ordinary({unified:false,async respond(r){
      if(r.task!=="understand")return townInteractionMock.respond(r);
      return {text:JSON.stringify({items:[{kind:"arrange",quote}],scope:"personal",idea:{key:"exchange",quote}})};
    }});
    await chat.say(instead);
    const saved=town.restore(readManualSave(writeManualSave(b.snapshot())));
    const plan=moment(saved,"episode-exchange");
    assert.equal(latestTurn(saved).input,instead);
    if(complete){
      assert.ok(plan);
      assert.equal(storyView(saved).active["episode-"+plan.id]?.slot?.start,at(11,16,20));
    }else assert.equal(plan,undefined);
    chat.close();
  }
});

test("没说过日期不借别的时间；周六可以换笔记，不能约班主任上课",async()=>{
  const e=town.restore(await aftertalkFixture("reading")),s=bindMioSession(e,town);
  for(const words of [instead,"不是让你约诗织交换笔记。","周五16:30你必须约诗织交换读书笔记。",instead,
    "要不周五17:20约诗织交换一下读书笔记吧。","周五四点和五点约诗织交换笔记吧。"]){
    await s.say(words);
    assert.ok(!moment(e,"episode-exchange"),words);
  }
  await s.say("要不周六下午四点二十约诗织交换一下读书笔记吧。");
  const id=moment(e,"episode-exchange")!.id;
  assert.equal(storyView(e).active["episode-"+id]!.slot!.start,at(12,16,20));
  await s.advance(at(12,17,5)-e.nowMs);
  assert.ok(moment(e,"shared-notes"));
  assert.ok(scrapbook(e).flatMap(l=>l.items).some(i=>i.began===at(12,16,20)));
  s.close();

  const a=town.start(20261206,"aoniwa"),visit=bindMioSession(a,town);
  await visit.advance(at(7,18)-a.nowMs);
  await visit.say("要不周六找班主任单独聊聊分组吧？");
  assert.match(latestTurn(a).reply!.text,/周末/);
  assert.ok(!moment(a,"episode-teacher"));
  await visit.say("那周三下午五点呢？");
  assert.equal(storyView(a).active["episode-teacher"]?.slot?.start,at(9,17));
  visit.close();
});

test("另约莉奈，不从不可用的日子跳到下一天；约成也不等于已核对",async()=>{
  const {e,s,until}=await playUntil("sheet");
  await until(at(16,16,32));await s.say("分工表呢？",moment(e,"sheet-stopped")!.id);
  await s.say("周四16:28再约莉奈一起核对分工吧。");
  assert.equal(latestTurn(e).reply?.takeIdea,false);
  assert.doesNotMatch(latestTurn(e).reply!.text,/社团|社活/);
  assert.ok(!moment(e,"episode-recheck"));
  await s.say("那周五下午四点二十呢？");
  assert.equal(latestTurn(e).reply?.takeIdea,true);
  assert.ok(moment(e,"episode-recheck"));
  assert.equal(storyView(e).active["episode-recheck"]?.slot?.start,at(18,16,20));
  assert.ok(!moment(e,"work-split-signed"));
  s.close();
});
