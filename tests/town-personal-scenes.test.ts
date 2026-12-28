import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { develops, experiences } from "../src/content/town/experiences.ts";
import { personalScenes } from "../src/content/town/personal-scenes.ts";
import { townScenes } from "../src/content/town/scene-conversation.ts";
import { diaryPapers, publicBeats } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,moment,scenarioTown as town } from "./fixtures/lived-stories.ts";
import { exchange } from "./fixtures/voice-contract.ts";
import { forkSave } from "./fixtures/world-contract.ts";

async function afterCooking() {
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(9,17,40)-e.nowMs);
  return s;
}

test("想亲手做几顿饭：真实进展才补记，重新起意另开一条记录",async t=>{
  const before=await afterCooking();
  t.after(()=>before.close());
  const first=await exchange(before,"你最近有什么打算？");
  assert.match(first.reply.text,/给自己做几顿热饭/);
  assert.match((await exchange(before,"怎么突然想做饭了？")).reply.text,/试过/);
  await before.say("有了进展就告诉我吧。");
  const yourWords="不用天天都做";
  await before.say("给下次留张便签，写上「"+yourWords+"」吧。");
  const e=forkSave(before.engine,town.restore),s=bindMioSession(e,town);
  t.after(()=>s.close());
  assert.deepEqual(diaryPapers(e,at(9,0)),[{yourWords}]);
  await s.advance(at(10,13,20)-e.nowMs);
  const story=storyView(e),rows=experiences(story,e.nowMs),step=rows.find(r=>r.promised===moment(e,"episode-follow")?.id&&r.promised);
  assert.equal(step?.label,"intention-step");
  assert.equal(step?.thread,rows.find(r=>r.fact.id===first.receipt!.scene!.fact)?.thread);
  for(const [words,answer] of [["后来呢？",/还差一天/],["那张便签你补了什么？",/有空再开火/]] as const)
    assert.match((await exchange(s,words)).reply.text,answer);
  assert.deepEqual(diaryPapers(e,at(9,0)),[{yourWords,myLine:"不用连着做。有空再开火。"}]);
  assert.deepEqual(diaryPapers(e,at(10,0)),[]);
  await s.advance(at(11,12,35)-e.nowMs);
  const complete=await exchange(s,"你的小目标，做到了吗？");
  assert.match(complete.reply.text,/有三天是我自己/);
  assert.doesNotMatch(JSON.stringify(publicBeats(e,at(9,0),e.nowMs)),/不用天天|开过一回|自己开火|还差一天/);
  assert.deepEqual(experiences(storyView(e),e.nowMs,false).filter(r=>r.goal),[]);
  const next=forkSave(e,town.restore);
  const laterSession=bindMioSession(next,town);
  t.after(()=>laterSession.close());
  await laterSession.advance(at(15,8)-next.nowMs);
  const later=storyView(next),goals=personalScenes(later,next.nowMs);
  assert.ok(goals.some(r=>r.goal!.key==="sketch-pages"));
  const fresh=goals.find(r=>r.goal!.key==="home-meals"&&r.thread!==step!.thread);
  assert.ok(fresh);assert.equal(develops(step!,fresh,later),false);
});

test("本人已发生的目标可引用，未来一毫秒与其他人的目标不可引用",async t=>{
  const s=await afterCooking(),e=s.engine;
  t.after(()=>s.close());
  const turn=await exchange(s,"你最近有什么打算？");
  const story=storyView(e);
  const other=story.facts.find(f=>f.kind==="personal"&&f.actors[0]!=="lead"&&f.chain?.startsWith("intention-"))!;
  const chosen=turn.receipt.scene!.fact;
  const event=story.facts.find(f=>f.id===chosen)!;
  assert.ok(townScenes.topicKey(story,"lead",chosen,e.nowMs));
  for (const [actor,fact,when] of [["lead",other.id,e.nowMs],["lead",chosen,event.at-1],["rina",chosen,e.nowMs]] as const)
    assert.equal(townScenes.topicKey(story,actor,fact,when),undefined);
  forkSave(e,town.restore);
});
