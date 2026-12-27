import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { directPower } from "../src/divine/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView, STORY } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { recordedHearing } from "../src/model/speech-scope.ts";
import { at,latestTurn,meetVoice,moment,errands as town } from "./fixtures/lived-stories.ts";
import { musicGraph } from "./fixtures/linked-stories.ts";

async function notebook(){
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await meetVoice(e,s);
  await s.advance(at(7,19,20)-e.nowMs);
  return {e,s};
}
test("亲历→商量→约定有了结果再说→带题去问→自己重做。等待期间读档，不把答应当完成",async()=>{
  const {e,s}=await notebook();
  const problem=moment(e,"study-outline")!;
  assert.ok(problem);
  await s.say("那道题怎么了？");
  const alone=town.restore(e.snapshot()),silent=bindMioSession(alone,town);
  await s.say("这道题有了进展再告诉我吧。");
  const request=moment(e,"episode-follow")!;
  assert.equal(request.causes[0]!.id,problem.id);
  assert.ok(!Object.keys(storyView(e).active).some(id=>id.startsWith("episode-")));
  await s.say("明天带着那道题去问老师吧。");
  const plan=moment(e,"episode-tutor")!;
  assert.equal(plan.causes[0]!.id,problem.id);
  assert.equal(storyView(e).active["episode-"+plan.id]?.slot?.action,"tutoring");
  assert.ok(!moment(e,"study-help"));
  const saved=writeManualSave(e.snapshot()),restored=town.restore(readManualSave(saved)),other=bindMioSession(restored,town);
  for(const stop of [at(8,16,38),at(8,17,10),at(9,17,10)]){
    await s.advance(stop-e.nowMs);
    await other.advance(stop-restored.nowMs);
    await silent.advance(stop-alone.nowMs);
    if(stop===at(8,16,38))assert.ok(!moment(e,"study-help"));
  }
  assert.deepEqual(storyView(restored),storyView(e));
  assert.ok(!moment(alone,"study-help"));
  const help=moment(e,"study-help")!,second=moment(e,"study-retried")!;
  assert.ok(second.at>help.at);
  const result=experiences(storyView(e),e.nowMs).find(r=>r.fact.id===help.id)!;
  assert.equal(result.promised,request.id);
  assert.equal(result.fromPlayer,plan.id);
  assert.equal(experiences(storyView(e),e.nowMs).filter(r=>r.fact.id===help.id&&r.promised===request.id).length,1);
  const broken=readManualSave(saved);
  const st=broken.world.attributes[STORY] as StoryState;
  (st.facts[plan.order]!.data as {action:string}).action="family-call";
  assert.throws(()=>town.restore(broken),/真实安排/);
  s.close();silent.close();other.close();
});
test("自己没有耳机不能借同学的；单纯赠予也不触发重约",async()=>{
  const {town,e,s,until}=musicGraph("absent");
  await until(at(7,16,11));
  assert.deepEqual(experiences(storyView(e),e.nowMs).filter(r=>r.action==="listen-music").map(r=>r.phase),["passed"]);
  await until(at(12,12,20));
  const music=experiences(storyView(e),e.nowMs).filter(r=>r.action==="listen-music");
  assert.ok(music.length&&!music.some(r=>r.phase==="done"));
  directPower(e,"my-gift",{operations:[{op:"gift",actor:"lead",key:"headphones",quantity:1}]});
  const story=storyView(e),gift=story.facts.find(f=>f.tag==="divine-resource")!;
  assert.ok(gift&&!story.observations.some(o=>o.fact===gift.id));
  assert.ok(!moment(e,"episode-again"));
  town.restore(e.snapshot());s.close();
});

test("询问、否定、强求和话题不明不会替她答应；同一局可以改为自己补笔记",async()=>{
  const {e,s}=await notebook();
  for(const text of ["那道题去问老师了吗？","别拿那道题去问老师。","你必须带着那道题去问老师。","门口的快递到了再告诉我吧。"]){
    await s.say(text);
    assert.ok(latestTurn(e).reply);
    assert.ok(!latestTurn(e).reply?.takeIdea);
  }
  assert.ok(!moment(e,"episode-follow")&&!moment(e,"episode-tutor"));
  await s.say("你先抽空把笔记补一补吧。");
  const plan=moment(e,"episode-review")!;
  assert.equal(storyView(e).active["episode-"+plan.id]?.slot?.action,"homework");
  town.restore(e.snapshot());s.close();
});

test("模型可用玩家原句指认自己见过的事，不能点后台事实、加上原话没有的内容或偷用同学视角",async()=>{
  const {e,s}=await notebook();
  const words="你留的那个小圈圈，旁边空了几行呀？";
  let menu="",current="",bad=false;
  s.ordinary({unified:false,async respond(r){
    if(r.task==="understand"){
      const topics=r.data.topics as Record<string,string>;
      menu=JSON.stringify(topics);
      const key=bad?"f-1":Object.keys(topics).find(k=>topics[k]!.includes("页边"));
      return {text:JSON.stringify({items:[{kind:"ask",quote:words}],scope:"past",about:{key,quote:words}})};
    }
    current=JSON.stringify(r.data.episode);
    return {text:JSON.stringify({say:"我没数。翻到那一页就能看见。",refs:[]})};
  }});
  await s.say(words);
  assert.match(menu,/页边/);
  assert.doesNotMatch(menu,/f-\d|莉奈的心情|我参与转发|reason|家庭款/);
  assert.match(current,/页边/);
  assert.equal(latestTurn(e).receipt?.scene?.fact,moment(e,"study-outline")!.id);
  assert.equal(latestTurn(e).reply?.mode,"model");
  town.restore(e.snapshot());
  bad=true;
  await s.say(words);
  const t=latestTurn(e);
  assert.equal(t.reply,null);
  assert.equal(interactionView(e).jobs["u-"+t.id]!.status,"failed");
  assert.throws(()=>recordedHearing({items:[{kind:"ask",quote:words}],scope:"past",about:{key:"s3",quote:"别的事"}},words),/原话/);
  s.close();
});
