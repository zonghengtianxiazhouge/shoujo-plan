import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { bookmarkBack } from "../src/content/town/moments.ts";
import { interactionView } from "../src/interaction/state.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { diaryPapers, publicBeats } from "../src/player/town-moments.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { STORY,storyView } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";
import { bookmarkPages } from "./fixtures/bookmark.ts";
import { at,latestTurn,moment,playUntil,town } from "./fixtures/lived-stories.ts";

test("停电那一晚：读到一半不揭谜，线索不替代约好的答案，跨日自己来问；翻旧页不剧透",async()=>{
  for await(const {id,snapshot} of bookmarkPages()){
    const e=town.restore(readManualSave(writeManualSave(snapshot))),s=bindMioSession(e,town);
    const rows=experiences(storyView(e),e.nowMs);
    const prior=moment(e,"book-marked")!,request=moment(e,"episode-follow");
    const packets:string[]=[];
    s.ordinary({async respond(q){
      packets.push(JSON.stringify(q.data));
      return townInteractionMock.respond(q);
    }});
    const ask=async(w:string,point?:string)=>{
      await s.say(w,point);
      assert.equal(latestTurn(e).input,w);
      return latestTurn(e).reply!.text;
    };
    assert.deepEqual(diaryPapers(e,at(7,0)),["bookmark"]);
    assert.doesNotMatch(JSON.stringify(publicBeats(e,at(7,0),e.nowMs)),/八哥/);
    if(id==="guesses"){
      assert.ok(!request);
      await ask("读到答案也不用告诉我。",prior.id);
      await ask("等你画完了再告诉我。",prior.id);
      await ask("等我读到谜底再告诉我。",prior.id);
      assert.ok(!moment(e,"episode-follow"));
      await ask("读到谜底就告诉我。");
      assert.ok(latestTurn(e).reply?.takeIdea);
    }else{
      assert.ok(request);
      assert.equal((request.data as {until:string}).until,"answer");
      assert.equal(request.causes[0]!.id,prior.id);
      assert.ok(!storyView(e).active["episode-"+request.id]);
      if(id==="interrupted"||id==="clue"){
        assert.equal(rows.find(r=>r.waiting===request.id)?.paper,"bookmark");
        assert.ok(!rows.some(r=>r.promised===request.id));
        if(id==="interrupted")assert.ok(!moment(e,"book-hint"));
        else{
          assert.deepEqual(diaryPapers(e,at(9,0)),["clue"]);
          const tip=moment(e,"book-hint")!;
          assert.ok(tip.causes.some(c=>c.id===prior.id));
          assert.equal(rows.filter(r=>r.action==="read"&&r.fact.at===tip.at).length,1);
          assert.match(await ask("书签有新线索吗？",prior.id),/小狗/);
        }
        assert.match(await ask("门铃的谜底是什么？",prior.id),/还没读到/);
      }else{
        const answer=moment(e,"book-answer")!;
        assert.equal(rows.filter(r=>r.promised===request.id).length,1);
        assert.equal(rows.find(r=>r.promised===request.id)?.fact.id,answer.id);
        assert.equal(rows.filter(r=>r.action==="read"&&r.fact.at===answer.at).length,1);
        assert.deepEqual(diaryPapers(e,at(9,0)),["clue"]);
        assert.deepEqual(diaryPapers(e,at(12,0)),["folded"]);
        const seen=Object.values(interactionView(e).turns).filter(t=>t.opening===answer.id);
        assert.equal(seen.length,1);assert.match(seen[0]!.reply!.text,/读到.*想.*猜/);
        assert.ok(seen[0]!.at>answer.at);
        assert.doesNotMatch(JSON.stringify(interactionView(e).pages),/八哥/);
        assert.match(await ask("你还记得我那时猜的是什么吗？"),/电池/);
        assert.match(await ask("先别告诉我谜底，只给个提示。",prior.id),/小狗/);
        assert.doesNotMatch(await ask("读到谜底了吗？"),/八哥/);
        assert.match(await ask("先不翻了，过会再说。"),/折起/);
        assert.match(await ask("我再猜一次。"),/猜/);
        for(const w of ["那答案是不是有什么机关？","「说吧」是她的台词。","嗯","好"])
          assert.doesNotMatch(await ask(w,answer.id),/八哥/);
        assert.doesNotMatch(packets.join(""),/八哥/);
        for(const w of ["好啊，要听","那翻过来吧！","还是告诉我吧"])
          assert.equal(await ask(w),bookmarkBack);
        assert.match(packets.at(-1)!,/八哥/);
        const altered=e.snapshot();
        const plan=(altered.world.attributes[STORY] as StoryState).facts[request.order]!;
        (plan.data as {until:string}).until="clue";
        assert.throws(()=>town.restore(altered),/报信的条件/);
      }
    }
    if(id!=="folded")assert.doesNotMatch(packets.join(""),/八哥/);
    town.restore(e.snapshot());s.close();
  }
});

test("没夹那张书签的同一本书，只读小说，不凭空写出谜题",async()=>{
  const {e,s,until}=await playUntil("book");
  await until(at(13,19));
  assert.ok(moment(e,"book-opened"));
  assert.ok(!moment(e,"book-marked")&&!moment(e,"book-hint")&&!moment(e,"book-answer"));
  s.close();
});

test("约好画完才报信，挪动时间不算完成；吃完才报信，不拿前一晚的饭来交差",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(6,20,48)-e.nowMs);
  for(const line of ["刚才在画画呀？","明天给画画留点时间吧。","几点画画？","等你画完了再告诉我。"])await s.say(line);
  const promise=moment(e,"episode-follow")!;
  assert.equal((promise.data as {until:string}).until,"finish");
  await s.advance(at(7,16,5)-e.nowMs);
  assert.ok(moment(e,"happening-changed-sketch"));
  assert.ok(!experiences(storyView(e),e.nowMs).some(r=>r.promised));
  const second=town.restore(e.snapshot()),later=bindMioSession(second,town);
  await later.advance(at(7,16,45)-second.nowMs);
  assert.equal(experiences(storyView(second),second.nowMs).find(r=>r.promised===promise.id)?.label,"happening-done-sketch");
  later.close();s.close();

  const b=town.start(20261206,true),meal=bindMioSession(b,town);
  await meal.advance(at(7,16,45)-b.nowMs);
  await meal.say("昨天做的饭吃完了吗？");
  assert.match(latestTurn(b).reply!.text,/我吃完了/);
  await meal.say("中午买的菜后来做了啥？");
  await meal.say("吃完了再告诉我。");
  const plan=moment(b,"episode-follow")!;
  assert.equal((plan.data as {until:string}).until,"use");
  assert.ok(!experiences(storyView(b),b.nowMs).some(r=>r.promised));
  const resumed=town.restore(readManualSave(writeManualSave(b.snapshot()))),after=bindMioSession(resumed,town);
  await after.advance(at(7,17,5)-resumed.nowMs);
  const used=experiences(storyView(resumed),resumed.nowMs).find(r=>r.promised===plan.id)!;
  assert.equal(used.action,"eat-home");assert.equal(used.fact.at,at(7,16,57));
  after.close();meal.close();
});
