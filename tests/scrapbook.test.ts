import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { interactionView } from "../src/interaction/state.ts";
import { albumLines } from "../src/player/album-script.ts";
import { bookmark, promises, scrapbook, scrapbookReader } from "../src/player/scrapbook.ts";
import { notePoint, publicBeats } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { at,latestTurn,moment,playUntil,suggestion,scenarioTown as town } from "./fixtures/lived-stories.ts";

type World=ReturnType<typeof town.start>;
const flat=(e:World)=>scrapbook(e).flatMap(leaf=>leaf.items);
const sheetPages=(e:World)=>scrapbook(e).filter(leaf=>leaf.subject==="那张分工表");
const reload=(e:World)=>town.restore(readManualSave(writeManualSave(e.snapshot())));

test("同一场核对被打断后，自己填表和再约莉奈各自留下不同的凭据",async t=>{
  const {e,s,until}=await playUntil("sheet");
  try{
    await until(at(16,16,32));
    const agreed=moment(e,"sheet-agreed")!,stopped=moment(e,"sheet-stopped")!;
    await s.say("分工表呢？",stopped.id);
    const paired=reload(e),session=bindMioSession(paired,town);
    try{
      await s.say(suggestion);await until(at(17,8,21));
      const solo=sheetPages(e);
      await t.test("单人页的前一笔指向当时交谈，不冒充共同签字",()=>{
        const rows=solo.flatMap(page=>page.items);
        assert.deepEqual(rows.filter(row=>row.paper).map(row=>row.paper).slice(-2),["own","own"]);
        assert.ok(!rows.some(row=>row.art));assert.doesNotMatch(JSON.stringify(rows),/画图表|两个人的笔迹/);
        const page=(id:string)=>solo.find(leaf=>leaf.items.some(item=>item.id===id))!;
        const first=page(agreed.id),next=page(stopped.id);
        const previous=next.items.find(row=>row.id===stopped.id)!;
        const link=next.items.find(row=>row.at>stopped.at&&row.paper==="own")!.past!;
        assert.deepEqual([link.leaf,link.id,link.exchange],[next.key,stopped.id,1]);
        assert.equal(previous.conversations[link.exchange!]?.question,suggestion);
        assert.equal(previous.conversations[0]?.at,previous.conversations[1]?.at);
        assert.equal(previous.past?.id,agreed.id);
        assert.deepEqual(first.after,[{leaf:next.key,id:stopped.id}]);
        assert.deepEqual(next.before,[{leaf:first.key,id:agreed.id}]);
      });
      const invite="找个时间再约莉奈一起核对分工吧。";
      const go=(when:number)=>session.advance(when-paired.nowMs);
      await session.say(invite);await go(at(18,16,8));
      const read=scrapbookReader(paired);
      const ribbons=()=>promises(read()).map(x=>x.ribbon);
      const appointment=ribbons().find(x=>x.words===invite)!;
      assert.equal(appointment.kind,"约了时间");assert.notEqual(appointment.next?.title,"两个人的笔迹");
      assert.ok(!sheetPages(paired).flatMap(x=>x.items).some(x=>x.art));
      await go(at(18,16,45));
      const signedId=moment(paired,"work-split-signed")!.id;
      const signed=()=>read().flatMap(x=>x.items).find(x=>x.id===signedId)!;
      const ink=signed();
      assert.deepEqual([ink.art,ink.paper,ink.past?.id,ink.past?.text,ink.conversations],["after-school","both",stopped.id,invite,[]]);
      await session.say("莉奈那栏写的什么？");
      assert.equal(signed().conversations[0]?.reply,latestTurn(paired).reply!.text);
      const memo="下回照着它来";
      await session.say("给下次留张便签，写上「"+memo+"」吧。",signedId);
      await session.say("有进展再跟我说吧。",signedId);
      const pending=ribbons().filter(x=>x.origin===signedId);
      assert.deepEqual(pending.map(x=>[x.memo,x.kind,x.next]),[[memo,"等回音",undefined]]);
      await go(at(21,10,54));assert.ok(!flat(paired).some(x=>x.art==="in-class"));
      await go(at(21,16,1));
      const lesson=moment(paired,"pact-in-class")!;
      await session.say("表用上了吗？",lesson.id);
      const size=paired.historySize,pages=read(),reply=latestTurn(paired).reply!.text;
      const find=(day:string)=>pages.find(x=>x.day===day&&x.subject==="那张分工表")!;
      const friday=find("2026-12-18"),monday=find("2026-12-21"),used=monday.items.find(x=>x.id===lesson.id)!;
      assert.equal(used.art,"in-class");
      assert.deepEqual([used.conversations.at(-1)?.reply,albumLines(used.art,used)[1]?.text],[reply,reply]);
      assert.deepEqual(ribbons().map(x=>x.memo??x.words),[memo,invite,"要不找班主任单独聊聊分组吧？"]);
      assert.deepEqual(ribbons().map(x=>x.next?.id),[lesson.id,signedId,moment(paired,"teacher-listened")!.id]);
      assert.equal(ribbons()[0]?.kind,"有了下文");assert.equal(pending[0]?.next,undefined);
      assert.deepEqual(used.note,{yourWords:memo,myLine:"摊开表。先看自己那一栏就好。"});
      assert.deepEqual(friday.items.find(x=>x.note)!.note,{yourWords:memo});
      assert.ok(friday.after.some(x=>x.leaf===monday.key&&x.id===lesson.id));
      assert.ok(monday.before.some(x=>x.leaf===friday.key&&x.id===signedId));
      const restored=scrapbook(reload(paired));
      assert.deepEqual(bookmark(restored),bookmark(pages));assert.deepEqual(restored,pages);
      assert.equal(read(),pages);assert.equal(paired.historySize,size);assert.deepEqual(sheetPages(e),solo);
    }finally{session.close();}
  }finally{s.close();}
});

test("午餐或交换笔记，约成时没有合照，实际见面后才有且只对应当次事实",async()=>{
  const lunch=await playUntil("lunch");
  function pictures(world:World,key:string){return flat(world).filter(item=>item.art===key).map(x=>x.id);}
  try{
    await lunch.until(at(16,13,12));assert.ok(moment(lunch.e,"lunch-apart"));
    await lunch.s.say("要不要约千夏一起吃午饭？");
    await lunch.until(at(17,12,56));
    assert.equal(promises(scrapbook(lunch.e))[0]?.ribbon.kind,"约了时间");
    assert.deepEqual(pictures(lunch.e,"lunch"),[]);
    await lunch.until(at(17,13,10));
    const id=moment(lunch.e,"lunch-sat")!.id;
    assert.deepEqual(pictures(lunch.e,"lunch"),[id]);
    assert.equal(promises(scrapbook(lunch.e))[0]?.ribbon.next?.id,id);
  }finally{lunch.s.close();}
  const e=town.start(20261206),s=bindMioSession(e,town);
  try{
    await s.advance(at(10,7,20)-e.nowMs);await s.say("要不约诗织交换一下读书笔记吧。");
    assert.equal(latestTurn(e).reply?.takeIdea,true);assert.deepEqual(pictures(e,"library"),[]);
    await s.advance(at(11,16,59)-e.nowMs);
    assert.deepEqual(pictures(e,"library"),[moment(e,"shared-notes")!.id]);
  }finally{s.close();}
});

test("手账可指给澪看的安静见闻不挤占现场；排除个人目标和旁人对白",async()=>{
  const e=town.start(20261206),s=bindMioSession(e,town);
  try{
    await s.advance(at(7,17,40)-e.nowMs);
    const read=scrapbookReader(e),id=moment(e,"happening-tried-pantry")!.id;
    const item=()=>read().flatMap(x=>x.items).find(x=>x.point===id)!;
    assert.ok(item().quiet);assert.equal(notePoint(e,{id})?.line,item().line);
    assert.ok(publicBeats(e,0,e.nowMs).every(x=>x.point!==id));
    await s.say("我都忘了，那会儿你买了啥来着",id);
    const turn=latestTurn(e);assert.equal(turn.receipt?.scene?.fact,id);assert.ok(turn.reply);
    assert.equal(item().conversations[0]?.reply,turn.reply.text);
    await s.advance(at(13,21)-e.nowMs);
    const items=read().flatMap(x=>x.items),rows=experiences(storyView(e),e.nowMs),json=JSON.stringify(read());
    assert.deepEqual(items.flatMap(x=>x.point?[x.point]:[]).sort(),rows.filter(x=>x.line).map(x=>x.fact.id).sort());
    const goals=rows.filter(x=>x.goal);assert.ok(goals.length);
    for(const row of goals)assert.ok(!json.includes(row.own));
    assert.doesNotMatch(json,/happening-|episode-/);
    for(const t of Object.values(interactionView(e).turns))if(t.actor!=="lead"&&t.reply)assert.ok(!json.includes(t.reply.text));
  }finally{s.close();}
});
