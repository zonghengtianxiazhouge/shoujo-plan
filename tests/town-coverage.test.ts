import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { activityWords, leisure, narratable, phases, usesResult, voiceKey } from "../src/content/town/event-language.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { supportsIdea } from "../src/content/town/scene-conversation.ts";
import { daily,initial } from "../src/content/town/stories.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { diaryPapers, publicBeats } from "../src/player/town-moments.ts";
import { scrapbook } from "../src/player/scrapbook.ts";
import { storyView } from "../src/story/runtime.ts";
import { definition } from "../src/story/schema.ts";
import { withProposal } from "./fixtures/linked-stories.ts";
import { at,latestTurn,meetVoice,moment,town } from "./fixtures/lived-stories.ts";

test("遍历正式动作、开局和每日定义，能讲的每个动作都有两种视角，旁人的开场白不算我的",()=>{
  const life=town.config.life,all=Object.keys(life.actions),e=town.start(20261206,true),s=storyView(e);
  // 课间当下看得到的动作，不等于可主动邀约、事后追问的剧情。
  const privateOrRoutine=["change-books","drink","idle","shelf-break","shower","sleep","walk","wash","window-break"];
  assert.deepEqual(all.filter(id=>!narratable(id)).sort(),privateOrRoutine);
  for(const action of all){
    for(const phase of phases){
      const tag=voiceKey(action,phase),scene=activityWords(tag);
      if(!narratable(action)){assert.equal(scene,undefined);continue;}
      assert.ok(scene?.own&&scene.line,tag);
      assert.equal(scene.action,action);assert.equal(scene.phase,phase);
      assert.notEqual(scene.own,scene.line);
      assert.equal(town.options.claims[tag],scene.own);
      assert.doesNotMatch(scene.own+scene.line,/undefined|happening-|[a-z]{3,}|NaN/);
    }
    if(leisure(action))assert.ok(!life.actions[action]!.purchase&&!life.actions[action]!.transfer);
  }
  const sources=[...[...initial,...daily].map(d=>d.definition),...Object.values(town.options.stories),...Object.values(town.options.offers)];
  for(const raw of sources){
    for(const node of Object.values(definition(raw,life,s.limits).nodes)){
      if(node.offer)assert.ok(narratable(node.offer.action),node.offer.action);
      for(const b of node.branches)for(const o of b.observations)assert.ok(town.options.claims[o.tag],o.tag);
    }
  }
  for(const id of town.config.opportunities.activities)assert.ok(narratable(id),id);
  assert.deepEqual(experiences(s,e.nowMs).map(r=>r.label),s.observations.filter(o=>o.observer==="lead").map(o=>o.tag));
  assert.deepEqual(publicBeats(e,0,e.nowMs),[]);
});

test("每个正式活动提案走一次真实受理，能看见的结果能追问，只有同学参加的不能越权",async()=>{
  for(const [use,plan] of Object.entries(town.options.storyPlanner!.activities)){
    const game=withProposal([{id:"private-title",kind:"activity",use,offerAt:961,window:[971,1049],next:{done:"completed"}}]);
    const {e,s}=game;
    await game.until(at(7,19,10));
    const st=storyView(e),decision=st.facts.find(f=>f.tag==="proposal-activity-"+use+"-accept"||f.tag==="proposal-activity-"+use+"-decline");
    assert.ok(decision,use);
    const visible=publicBeats(e,at(7,16),e.nowMs).filter(b=>b.decision===decision.id);
    const pages=scrapbook(e),printed=pages.flatMap(p=>p.items);
    for(const beat of visible)assert.equal(printed.find(i=>i.point===beat.point)?.line,beat.line,use);
    assert.doesNotMatch(JSON.stringify(pages),/private-title/);
    const known=experiences(st,e.nowMs).filter(r=>r.decision===decision.id);
    if(plan.scores.some(a=>a.actor==="lead")){
      assert.ok(known.length,use);
      assert.deepEqual(visible.map(b=>b.point),known.map(r=>r.fact.id),use);
      assert.ok(known.every(r=>r.action===plan.action),use);
      assert.ok(["done","stopped","missed","passed"].includes(visible.at(-1)!.phase!),use);
      const end=visible.at(-1)!.point!;
      await s.say("咦？",end);
      const t=latestTurn(e);
      assert.equal(t.receipt?.scene?.fact,end,use);
      assert.ok(t.reply?.text,use);
      assert.doesNotMatch([t.reply.text,...visible.map(b=>b.line)].join(""),/private-title|proposal-|willingness|score/);
    }else{
      assert.equal(known.length,0,use);
      assert.equal(visible.length,0,use);
    }
    game.town.restore(e.snapshot());s.close();
  }
});

test("去图书馆答疑，顺便遇到的书谜不替另一本推理小说续写便签",async()=>{
  const game=withProposal([{id:"reading",kind:"encounter",use:"reading-focus",window:[2350,2520],next:{pass:"completed",fail:"completed"}}]);
  const {e,s,until}=game;
  await meetVoice(e,s,at(7,6,30));
  await until(at(7,17,40));
  await s.say("那道题怎么了？");
  await s.say("明天带着那道题去问老师吧。");
  await until(at(8,7,20));
  await s.say("那本推理小说看了几页？");
  const novel=latestTurn(e).receipt!.scene!.fact;
  await s.say("给下次留张便签，写上「先别翻到最后」吧。");
  await until(at(8,16,20));
  const clue=publicBeats(e,at(8,16),e.nowMs).find(b=>b.line.includes("书谜"));
  assert.ok(clue?.point);
  await s.say("图书馆读到的书谜想通了吗？");
  assert.equal(latestTurn(e).receipt?.scene?.fact,clue.point);
  await s.say("那本推理小说读到哪了？");
  assert.equal(latestTurn(e).receipt?.scene?.fact,novel);
  await s.say("咱们那张便签呢？");
  assert.match(latestTurn(e).reply!.text,/还空着/);
  assert.deepEqual(diaryPapers(e,at(8,0)),[{yourWords:"先别翻到最后"}]);
  game.town.restore(e.snapshot());s.close();
});

test("买回来的食材等到开火才有下文，不等下次购物，不把别的食物或过期的票接上去",async()=>{
  assert.ok(usesResult("buy-ticket","movie",DAY_MS));
  assert.ok(!usesResult("buy-ticket","movie",4*DAY_MS));
  assert.ok(usesResult("buy-bento","eat-bento",60000));
  assert.ok(!usesResult("buy-bento","eat-bento",DAY_MS));
  assert.ok(!usesResult("staples","cook-fresh",60000));
  assert.ok(!usesResult("buy-coffee","drink-milk",60000));
  assert.ok(usesResult("store-note","read-note",DAY_MS));
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  const until=(to:number)=>s.advance(to-e.nowMs);
  await until(at(7,12,25));
  await s.say("食材买来了吗？");
  await s.say("给下次留张便签，写上「少切一点」吧。");
  await s.say("有进展再跟我说吧。");
  await until(at(7,16,30));
  assert.deepEqual(diaryPapers(e,at(7,0)),[{yourWords:"少切一点"}]);
  const restored=town.restore(e.snapshot()),continued=bindMioSession(restored,town);
  await until(at(7,19,15));
  await continued.advance(e.nowMs-restored.nowMs);
  const result=experiences(storyView(e),e.nowMs).find(r=>r.note)!;
  assert.equal(result.action,"cook");
  assert.equal(result.fact.at,at(7,16,40));
  assert.equal(result.promised,moment(e,"episode-follow")!.id);
  assert.ok(publicBeats(e,at(7,16),e.nowMs).some(b=>b.point===result.fact.id));
  await continued.say("后来呢？");
  assert.equal(latestTurn(restored).receipt?.scene?.fact,result.fact.id);
  await continued.say("那张便签上写了什么？");
  assert.match(latestTurn(restored).reply!.text,/少切一点.*厨房/);
  assert.ok(supportsIdea("meal","要不用手边的食材自己做顿饭吧。","要不用手边的食材自己做顿饭吧。"));
  assert.ok(!supportsIdea("meal","你不用做饭了。","你不用做饭了。"));
  s.close();continued.close();
});
