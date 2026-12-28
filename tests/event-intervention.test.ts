import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { directPower } from "../src/divine/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView, STORY } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";
import { recordedHearing } from "../src/model/speech-scope.ts";
import { at,latestTurn,meetVoice,moment,errands as town } from "./fixtures/lived-stories.ts";
import { musicGraph } from "./fixtures/linked-stories.ts";
import { forkSave, rejectEdits } from "./fixtures/world-contract.ts";

async function notebook(){
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await meetVoice(e,s);
  await s.advance(at(7,19,20)-e.nowMs);
  return {e,s};
}

test("相同难题分岔：只听、不催问、约好请教三条路径各保留自己的原因",async t=>{
  const {e,s}=await notebook();
  t.after(()=>s.close());
  const problem=moment(e,"study-outline")!;
  assert.ok(problem);
  await s.say("那道题怎么了？");
  const alone=forkSave(e,town.restore), silent=bindMioSession(alone,town);
  t.after(()=>silent.close());
  await s.say("这道题有了进展再告诉我吧。");
  const request=moment(e,"episode-follow")!;
  assert.equal(request.causes[0]!.id,problem.id);
  assert.ok(!Object.keys(storyView(e).active).some(id=>id.startsWith("episode-")));
  const waiting=forkSave(e,town.restore), listening=bindMioSession(waiting,town);
  t.after(()=>listening.close());
  await s.say("明天带着那道题去问老师吧。");
  const plan=moment(e,"episode-tutor")!;
  assert.equal(plan.causes[0]!.id,problem.id);
  assert.equal(storyView(e).active["episode-"+plan.id]?.slot?.action,"tutoring");
  assert.ok(!moment(e,"study-help"));
  rejectEdits(e.snapshot(),town.restore,{
    "安排换成家庭电话":snapshot=>{
      const st=snapshot.world.attributes[STORY] as StoryState;
      (st.facts[plan.order]!.data as {action:string}).action="family-call";
    },
  },/真实安排/);
  const restored=forkSave(e,town.restore), other=bindMioSession(restored,town);
  t.after(()=>other.close());
  for(const stop of [at(8,16,38),at(8,17,10),at(9,17,10)]){
    for(const [state,session] of [[e,s],[restored,other],[alone,silent],[waiting,listening]] as const)
      await session.advance(stop-state.nowMs);
    assert.deepEqual(storyView(restored),storyView(e));
    for(const control of [alone,waiting]) assert.ok(!moment(control,"study-help"));
    if(stop===at(8,16,38)) assert.ok(!moment(e,"study-help"));
  }
  const help=moment(e,"study-help")!,retry=moment(e,"study-retried")!;
  assert.ok(retry.at>help.at);
  const outcome=experiences(storyView(e),e.nowMs).filter(r=>r.fact.id===help.id);
  assert.equal(outcome.length,1);
  assert.equal(outcome[0]!.promised,request.id);
  assert.equal(outcome[0]!.fromPlayer,plan.id);
});

test("缺耳机导致错过，后来收到礼物既不补履约也不默认重约",async t=>{
  const {town,e,s,until}=musicGraph("absent");
  t.after(()=>s.close());
  const music=()=>experiences(storyView(e),e.nowMs).filter(r=>r.action==="listen-music").map(r=>r.phase);
  await until(at(7,16,11));
  assert.deepEqual(music(),["passed"]);
  await until(at(12,12,20));
  const before=music();
  assert.ok(before.length&&!before.includes("done"));
  directPower(e,"my-gift",{operations:[{op:"gift",actor:"lead",key:"headphones",quantity:1}]});
  const story=storyView(forkSave(e,town.restore));
  const gift=story.facts.slice().reverse().find(f=>f.tag==="divine-resource")!;
  assert.ok(gift&&!story.observations.some(o=>o.fact===gift.id));
  assert.deepEqual(music(),before);
  assert.ok(!moment(e,"episode-again"));
});

test("疑问、否定、强迫和无关话题均不代替选择；接受补笔记后可恢复",async t=>{
  const {e,s}=await notebook();
  t.after(()=>s.close());
  for(const text of ["那道题去问老师了吗？","别拿那道题去问老师。","你必须带着那道题去问老师。","门口的快递到了再告诉我吧。"]){
    await s.say(text);
    assert.ok(latestTurn(e).reply);
    assert.ok(!latestTurn(e).reply?.takeIdea);
    assert.ok(!moment(e,"episode-follow")&&!moment(e,"episode-tutor"));
  }
  await s.say("你先抽空把笔记补一补吧。");
  const copy=forkSave(e,town.restore);
  const plan=moment(copy,"episode-review")!;
  assert.equal(storyView(copy).active["episode-"+plan.id]?.slot?.action,"homework");
  assert.ok(!moment(copy,"episode-tutor"));
});

test("用引用原话的菜单键定位亲历；后台编号与偷换原话不能落成一次答复",async t=>{
  const {e,s}=await notebook();
  t.after(()=>s.close());
  const words="你留的那个小圈圈，旁边空了几行呀？";
  let menu="",current="",bad=false;
  s.ordinary({async respond(r){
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
  const scene=latestTurn(e).receipt?.scene;
  assert.deepEqual(latestTurn(forkSave(e,town.restore)).receipt?.scene,scene);
  bad=true;
  await s.say(words);
  const failed=latestTurn(e);
  assert.equal(failed.reply,null);
  assert.equal(interactionView(e).jobs["u-"+failed.id]!.status,"failed");
  assert.throws(()=>recordedHearing({items:[{kind:"ask",quote:words}],scope:"past",about:{key:"s3",quote:"别的事"}},words),/原话/);
});
