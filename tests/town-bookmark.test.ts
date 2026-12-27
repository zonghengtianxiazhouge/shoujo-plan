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
import { at,latestTurn,moment,playUntil,errands as town } from "./fixtures/lived-stories.ts";

test("停电那一晚：读到一半不揭谜，线索不替代约好的答案，跨日自己来问；翻旧页不剧透",async()=>{
  for await(const {id,snapshot} of bookmarkPages()){
    const e=town.restore(readManualSave(writeManualSave(snapshot))),s=bindMioSession(e,town);
    const rows=experiences(storyView(e),e.nowMs);
    const prior=moment(e,"book-marked")!,request=moment(e,"episode-follow");
    const packets:string[]=[];
    s.ordinary({unified:false,async respond(q){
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
      if(id==="waiting"||id==="clue"){
        assert.equal(rows.find(r=>r.waiting===request.id)?.paper,"bookmark");
        assert.ok(!rows.some(r=>r.promised===request.id));
        if(id==="waiting")assert.ok(!moment(e,"book-hint"));
        else{
          assert.deepEqual(diaryPapers(e,at(8,0)),["clue"]);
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
        assert.ok(diaryPapers(e,at(8,0)).includes("folded"));
        const seen=Object.values(interactionView(e).turns).filter(t=>t.opening===answer.id);
        assert.ok(seen.length<=1&&seen.every(t=>t.at>=answer.at));
        assert.doesNotMatch(JSON.stringify(interactionView(e).pages),/八哥/);
        // Remembering the exact words is conditional on recall; the reveal is not.
        assert.doesNotMatch(await ask("你还记得我那时猜的是什么吗？"),/八哥/);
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
