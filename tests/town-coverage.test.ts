import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { labelFor, namedActivities, activityWords, leisure, narratable, phases, usesResult, voiceKey } from "../src/content/town/event-language.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { supportsIdea } from "../src/content/town/scene-conversation.ts";
import { daily,initial } from "../src/content/town/stories.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { diaryPapers, publicBeats } from "../src/player/town-moments.ts";
import { scrapbook } from "../src/player/scrapbook.ts";
import { storyView } from "../src/story/runtime.ts";
import { definition } from "../src/story/schema.ts";
import { withProposal } from "./fixtures/linked-stories.ts";
import { at,latestTurn,moment,errands as town } from "./fixtures/lived-stories.ts";

const unlisted=new Set(["change-books","drink","idle","shelf-break","shower","sleep","walk","wash","window-break"]);
test("活动索引：每个公开动作可按两个称谓回查，私密与日常动作没有叙述入口",()=>{
  const life=town.config.life;
  assert.deepEqual(Object.keys(life.actions).filter(id=>!narratable(id)).sort(),[...unlisted].sort());
  for(const [id,action] of Object.entries(life.actions)){
    const publicAction=!unlisted.has(id);
    for(const alias of new Set([labelFor(id),action.label])){
      const matches=namedActivities("上次"+alias+"是在哪天？");
      assert.equal(matches.includes(id),publicAction,id+"："+alias);
    }
    for(const phase of phases){
      const tag=voiceKey(id,phase),scene=activityWords(tag);
      if(!publicAction){assert.equal(scene,undefined,tag);continue;}
      assert.ok(scene?.line&&scene.own,tag);
      assert.deepEqual([scene.action,scene.phase,scene.own],[id,phase,town.options.claims[tag]]);
      assert.notEqual(scene.line,scene.own);
      assert.doesNotMatch(scene.own+scene.line,/undefined|happening-|[a-z]{3,}|NaN/);
    }
    if(leisure(id))assert.ok(!action.purchase&&!action.transfer,id);
  }
});

test("日常、开局和剧情定义只引用可受理活动与现有叙述",()=>{
  const e=town.start(20261206,"aoniwa"),life=town.config.life,s=storyView(e);
  const sources=[...[...initial,...daily].map(d=>d.definition),...Object.values(town.options.offers)];
  const actions=new Set(town.config.opportunities.activities);
  const claims=new Set<string>();
  for(const source of sources){
    for(const node of Object.values(definition(source,life,s.limits).nodes)){
      if(node.offer)actions.add(node.offer.action);
      for(const branch of node.branches)for(const seen of branch.observations)claims.add(seen.tag);
    }
  }
  assert.deepEqual([...actions].filter(id=>!narratable(id)),[]);
  assert.deepEqual([...claims].filter(tag=>!town.options.claims[tag]),[]);
  const witnessed=s.observations.filter(item=>item.observer==="lead");
  assert.deepEqual(experiences(s,e.nowMs).map(row=>row.label),witnessed.map(row=>row.tag));
  assert.deepEqual(publicBeats(e,0,e.nowMs),[]);
});

const proposals=Object.entries(town.options.storyPlanner!.activities);
assert.ok(proposals.length);
for(const [use,plan] of proposals){
  test("活动受理、相册与追问只认当事人："+use,async t=>{
    const game=withProposal([{id:"private-title",kind:"activity",use,offerAt:961,window:[971,1049],next:{done:"completed"}}]);
    const {e,s}=game;
    t.after(()=>s.close());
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
      const turn=latestTurn(e);
      assert.equal(turn.receipt?.scene?.fact,end);
      assert.ok(turn.reply?.text);
      const rendered=[turn.reply.text,...visible.map(b=>b.line)];
      assert.doesNotMatch(rendered.join(""),/private-title|proposal-|willingness|score/);
    }else{
      assert.deepEqual([known,visible],[[],[]],use);
    }
    const restored=game.town.restore(e.snapshot());
    assert.deepEqual(publicBeats(restored,at(7,16),restored.nowMs).filter(b=>b.decision===decision.id),visible,use);
  });
}

test("活动因果必须匹配来源、时序及保质期",()=>{
  for(const [from,to,elapsed,match] of [
    ["buy-ticket","movie",DAY_MS,true],["buy-ticket","movie",4*DAY_MS,false],
    ["buy-bento","eat-bento",60000,true],["buy-bento","eat-bento",DAY_MS,false],
    ["staples","cook-fresh",60000,false],["buy-coffee","drink-milk",60000,false],
    ["store-note","read-note",DAY_MS,true],
  ] as const){
    for(const ms of [-1,0,elapsed])assert.equal(!!usesResult(from,to,ms),match&&ms>0,from+" → "+to+" "+ms);
  }
});

test("采购后的便签跨读档，开火后兑现而不是等下次购物",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  const until=(to:number)=>s.advance(to-e.nowMs);
  await until(at(7,16,25));
  await s.say("食材买来了吗？");
  await s.say("给下次留张便签，写上「少切一点」吧。");
  await s.say("有进展再跟我说吧。");
  await until(at(7,16,30));
  assert.deepEqual(diaryPapers(e,at(7,0)),[{yourWords:"少切一点"}]);
  const restored=town.restore(e.snapshot()),continued=bindMioSession(restored,town);
  await until(at(7,19,15));
  await continued.advance(e.nowMs-restored.nowMs);
  const result=experiences(storyView(e),e.nowMs).find(r=>r.note)!;
  const note=experiences(storyView(restored),restored.nowMs).find(r=>r.note);
  assert.deepEqual(note,result);
  assert.deepEqual([result.action,result.fact.at,result.promised],["cook",at(7,18,4)+52500,moment(e,"episode-follow")!.id]);
  assert.ok(publicBeats(e,at(7,16),e.nowMs).some(b=>b.point===result.fact.id));
  await continued.say("后来呢？");
  assert.equal(latestTurn(restored).receipt?.scene?.fact,result.fact.id);
  await continued.say("那张便签上写了什么？");
  assert.match(latestTurn(restored).reply!.text,/少切一点.*厨房/);
  assert.ok(supportsIdea("meal","要不用手边的食材自己做顿饭吧。","要不用手边的食材自己做顿饭吧。"));
  assert.ok(!supportsIdea("meal","你不用做饭了。","你不用做饭了。"));
  s.close();continued.close();
});
