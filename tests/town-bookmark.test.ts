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
import { exchange,voiceArchive } from "./fixtures/voice-contract.ts";
import { rejectEdits } from "./fixtures/world-contract.ts";

test("同一页书签跨日经历猜测、等待、线索和折页；只有明确同意才可揭谜",async()=>{
  const visited=new Set<string>();
  for await(const {id,snapshot} of bookmarkPages()){
    assert.ok(!visited.has(id));
    visited.add(id);
    const e=town.restore(readManualSave(writeManualSave(snapshot))),s=bindMioSession(e,town);
    try {
      const rows=experiences(storyView(e),e.nowMs);
      const prior=moment(e,"book-marked")!,request=moment(e,"episode-follow");
      const packets:string[]=[];
      s.ordinary({async respond(q){
        packets.push(JSON.stringify(q.data));
        return townInteractionMock.respond(q);
      }});
      async function ask(words:string,point?:string,reveal=false) {
        const offset=packets.length;
        const turn=await exchange(s,words,point);
        const requests=packets.slice(offset);
        assert.ok(requests.length);
        if (!reveal) {
          assert.doesNotMatch(requests.join(""),/八哥/);
          assert.doesNotMatch(turn.reply.text,/八哥/);
        } else {
          assert.equal(turn.reply.text,bookmarkBack);
          assert.match(requests.at(-1)!,/八哥/);
        }
        return turn.reply.text;
      }
      assert.deepEqual(diaryPapers(e,at(7,0)),["bookmark"]);
      assert.doesNotMatch(JSON.stringify(publicBeats(e,at(7,0),e.nowMs)),/八哥/);
      if(id==="guesses"){
        assert.ok(!request);
        for(const line of ["读到答案也不用告诉我。","等你画完了再告诉我。","等我读到谜底再告诉我。"]) {
          await ask(line,prior.id);
          assert.ok(!moment(e,"episode-follow"));
        }
        await ask("读到谜底就告诉我。");
        assert.ok(latestTurn(e).reply?.takeIdea);
      } else {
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
          await ask("你还记得我那时猜的是什么吗？");
          assert.match(await ask("先别告诉我谜底，只给个提示。",prior.id),/小狗/);
          await ask("读到谜底了吗？");
          assert.match(await ask("先不翻了，过会再说。"),/折起/);
          assert.match(await ask("我再猜一次。"),/猜/);
          for(const w of ["那答案是不是有什么机关？","「说吧」是她的台词。","嗯","好"]) await ask(w,answer.id);
          assert.doesNotMatch(packets.join(""),/八哥/);
          for(const w of ["好啊，要听","那翻过来吧！","还是告诉我吧"]) await ask(w,undefined,true);
          rejectEdits(e.snapshot(),town.restore,{
            "提前到线索阶段": altered=>{
              const plan=(altered.world.attributes[STORY] as StoryState).facts[request.order]!;
              (plan.data as {until:string}).until="clue";
            }
          },/报信的条件/);
        }
      }
      if(id!=="folded")assert.doesNotMatch(packets.join(""),/八哥/);
      town.restore(voiceArchive(e));
    } finally {s.close();}
  }
  assert.deepEqual([...visited],["guesses","waiting","clue","folded"]);
});

test("未夹书签的对照局，实际读过小说也没有谜题相关事件",async t=>{
  const {e,s,until}=await playUntil("book");
  t.after(()=>s.close());
  await until(at(13,19));
  assert.ok(moment(e,"book-opened"));
  for(const tag of ["book-marked","book-hint","book-answer"]) assert.equal(moment(e,tag),undefined);
});
