import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { develops, experiences } from "../src/content/town/experiences.ts";
import { personalScenes } from "../src/content/town/personal-scenes.ts";
import { townScenes } from "../src/content/town/scene-conversation.ts";
import { diaryPapers, publicBeats } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { at, latestTurn, moment, scenarioTown as town } from "./fixtures/lived-stories.ts";

test("自己想多做几顿，能说原因；下一天真开了火才添第二行。同一种打算重新开始，不能接到上一次上",async()=>{
  const start=town.start(20261206,"aoniwa"),before=bindMioSession(start,town);
  await before.advance(at(9,17,40)-start.nowMs);
  await before.say("你最近有什么打算？");
  const first=latestTurn(start);
  assert.match(first.reply!.text,/给自己做几顿热饭/);
  await before.say("怎么突然想做饭了？");
  assert.match(latestTurn(start).reply!.text,/试过/);
  await before.say("有了进展就告诉我吧。");
  const yourWords="不用天天都做";
  await before.say("给下次留张便签，写上「"+yourWords+"」吧。");
  const e=town.restore(readManualSave(writeManualSave(start.snapshot()))),s=bindMioSession(e,town);
  before.close();
  assert.deepEqual(diaryPapers(e,at(9,0)),[{yourWords}]);
  await s.advance(at(10,13,20)-e.nowMs);
  const story=storyView(e),rows=experiences(story,e.nowMs),step=rows.find(r=>r.promised===moment(e,"episode-follow")?.id&&r.promised);
  assert.equal(step?.label,"intention-step");
  assert.equal(step?.thread,rows.find(r=>r.fact.id===first.receipt!.scene!.fact)?.thread);
  await s.say("后来呢？");assert.match(latestTurn(e).reply!.text,/还差一天/);
  await s.say("那张便签你补了什么？");assert.match(latestTurn(e).reply!.text,/有空再开火/);
  assert.deepEqual(diaryPapers(e,at(9,0)),[{yourWords,myLine:"不用连着做。有空再开火。"}]);
  assert.deepEqual(diaryPapers(e,at(10,0)),[]);
  await s.advance(at(11,12,35)-e.nowMs);
  await s.say("你的小目标，做到了吗？");
  assert.match(latestTurn(e).reply!.text,/有三天是我自己/);
  assert.doesNotMatch(JSON.stringify(publicBeats(e,at(9,0),e.nowMs)),/不用天天|开过一回|自己开火|还差一天/);
  assert.deepEqual(experiences(storyView(e),e.nowMs,false).filter(r=>r.goal),[]);
  town.restore(e.snapshot());
  await s.advance(at(15,8)-e.nowMs);
  const later=storyView(e),goals=personalScenes(later,e.nowMs);
  assert.ok(goals.some(r=>r.goal!.key==="sketch-pages"));
  const fresh=goals.find(r=>r.goal!.key==="home-meals"&&r.thread!==step!.thread);
  assert.ok(fresh);assert.equal(develops(step!,fresh,later),false);
  s.close();
});

test("模型能指到她自己说的小打算，不能借题读别人的目标、未来步骤或内部复盘",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(9,17,40)-e.nowMs);
  const words="最近有什么想坚持做的事？";
  let offered="",view="";
  s.ordinary({async respond(r){
    if(r.task==="understand"){
      const topics=r.data.topics as Record<string,string>;
      offered=JSON.stringify(topics);
      const key=Object.keys(topics).find(k=>topics[k]!.includes("开过一回火"));
      return {text:JSON.stringify({items:[{kind:"ask",quote:words}],scope:"personal",about:{key,quote:words}})};
    }
    view=JSON.stringify(r.data.episode);
    return {text:JSON.stringify({say:"想多做几顿饭。前几天自己试过了。",refs:[]})};
  }});
  await s.say(words);
  assert.equal(latestTurn(e).reply!.mode,"model");
  assert.match(offered,/"p\d+":".*开过一回火/);
  assert.match(view,/前几天试过了/);
  assert.doesNotMatch(offered+view,/intention-|f-\d|近来亲自做过的事|手头开支|分开两天做的|reflection/);
  const story=storyView(e);
  const other=story.facts.find(f=>f.kind==="personal"&&f.actors[0]!=="lead"&&f.chain?.startsWith("intention-"))!;
  assert.equal(townScenes.topicKey(story,"lead",other.id,e.nowMs),undefined);
  const chosen=latestTurn(e).receipt!.scene!.fact;
  assert.equal(townScenes.topicKey(story,"lead",chosen,story.facts.find(f=>f.id===chosen)!.at-1),undefined);
  assert.equal(townScenes.topicKey(story,"rina",chosen,e.nowMs),undefined);
  town.restore(e.snapshot());
  s.close();
});
