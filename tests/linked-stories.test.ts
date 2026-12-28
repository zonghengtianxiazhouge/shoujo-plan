import test from "node:test";
import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { townStart, townStats } from "../src/content/town/simulation.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { lifeView } from "../src/life/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { publicBeats, episodeHighlights, replySlip } from "../src/player/town-moments.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { at, latestTurn, scenarioTown as town } from "./fixtures/lived-stories.ts";
import { budgetGraph, musicGraph, withProposal } from "./fixtures/linked-stories.ts";

type World=ReturnType<typeof town.start>;
function restore(e:World,game=town){
  const file=writeManualSave(e.snapshot());
  const result=game.restore(readManualSave(file));
  assert.equal(writeManualSave(result.snapshot()),file);
  return result;
}

test("正式首日的超市经历归本人，现行存档拒绝混入实验叙事标记",()=>{
  const game=officialTown(),e=game.start(20261206,"aoniwa");
  e.advanceVirtual(86_400_000);
  const loaded=restore(e,game);
  const own=storyView(loaded).observations.filter(o=>o.observer==="lead");
  const index=own.findIndex(o=>o.tag==="happening-tried-pantry");
  assert.ok(index>=0);
  assert.ok(interactionView(loaded).memories.lead!.some(m=>m.source==="claim"&&m.original==="k-"+index));
  const control=town.start(),bad=control.snapshot();
  Object.assign(bad.world.attributes["town.life"] as object,{storyEdition:1});
  assert.throws(()=>town.restore(bad),/当前青庭规则/);
  restore(control);
});

test("回顾只展示当前世界的可追溯凭据；存读不改变选镜",async t=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.advance(at(16,18,40)-e.nowMs);
  const beats=(world:World)=>publicBeats(world,townStart.startMs,world.nowMs);
  const shown=beats(e),loaded=restore(e);
  assert.equal(townStats(loaded).storyEdition,2);
  assert.deepEqual(beats(loaded),shown);
  const evidence=new Set(storyView(loaded).facts.map(f=>f.id));
  const points=shown.flatMap(b=>b.point?[b.point]:[]);
  assert.ok(points.length&&points.every(id=>evidence.has(id)));
  const pictures=episodeHighlights(shown);
  assert.equal(pictures.length,3);
  assert.doesNotMatch(JSON.stringify(pictures),/score|appointment|饥饿|承诺值|lead:/);
});

const listens=(e:World,until=e.nowMs)=>experiences(storyView(e),until).filter(r=>r.action==="listen-music");
for(const gear of ["kept","lost"] as const)test("同一音乐计划，耳机是否还在决定实际结局："+gear,async t=>{
  const {town:game,e,s,until}=musicGraph(gear);
  t.after(()=>s.close());
  if(gear==="lost"){
    await until(at(7,16,11));
    await s.say("你打算听音乐呀？");
    assert.match(latestTurn(e).reply!.text,/打算听音乐/);
  }
  await until(gear==="kept"?at(7,18,36):at(7,19,2));
  const loaded=restore(e,game);
  const records=listens(loaded);
  if(gear==="kept"){
    assert.deepEqual(records.map(r=>r.phase),["agreed","done"]);
    const lead=lifeView(loaded,game.config.life).people.find(p=>p.id==="lead")!;
    assert.equal(lead.resources.headphones,1);
  }else{
    const beats=publicBeats(loaded,at(7,16),loaded.nowMs).filter(b=>b.thread==="life:listen-music");
    assert.deepEqual(beats.map(b=>b.phase),["agreed","changed","missed"]);
    assert.equal(new Set(beats.map(b=>b.decision)).size,1);
    assert.equal(records.find(r=>r.phase==="missed")?.missing,"headphones");
    await s.say("听完歌了吗？");
    assert.match(latestTurn(e).reply!.text,/没能|没听/);
    assert.doesNotMatch(JSON.stringify([beats,latestTurn(e).reply]),/mono|totally-new|protected-action/);
    restore(e,game);
  }
});

test("昨日谈妥的地点和时间可按时点回看，不成为新约",async t=>{
  const {town:game,e,s,until}=musicGraph();
  t.after(()=>s.close());
  const scheduled=at(7,16,12), agreed={start:at(7,18,11),what:"听音乐",where:"澪的公寓"};
  for(const now of [scheduled,at(8,7)]){
    await until(now);
    await s.say("几点听音乐？");
    const loaded=restore(e,game),turn=latestTurn(loaded);
    assert.deepEqual(listens(loaded,scheduled)[0]?.date,agreed);
    assert.deepEqual(replySlip(loaded,turn.id),now===scheduled?agreed:undefined);
    if(now===scheduled)assert.match(turn.reply!.text,/18:11/);
    else assert.ok(!turn.reply?.takeIdea);
  }
});

test("实际算账与提案使用同一决定，在回顾只出现一次",async t=>{
  const {town:game,e,s,until}=budgetGraph();
  t.after(()=>s.close());
  await until(at(7,18,34));
  const loaded=restore(e,game),from=at(7,16);
  const events=publicBeats(loaded,from,loaded.nowMs).filter(b=>b.thread==="money");
  assert.deepEqual(events.map(x=>x.phase),["agreed","done"]);
  assert.equal(events[0]!.decision,events[1]!.decision);
  const rows=townChronicle(loaded,game.config.life).between(from,loaded.nowMs);
  assert.equal(rows.filter(a=>a.id==="life.experience"&&a.atMs===events[1]!.at).length,1);
  await s.say("伙食费呢？");
  assert.match(latestTurn(e).reply!.text,/伙食开支/);
});

test("莉奈的偶遇留在本人，澪只回应真实送达的校方通知",async t=>{
  const {town:game,e,s,until}=withProposal([{id:"just-rina",kind:"encounter",use:"project-question",window:[820,950],next:{pass:"completed",fail:"completed"}}]);
  t.after(()=>s.close());
  await until(at(11,16,8));
  const story=storyView(e);
  assert.ok(story.observations.some(o=>o.observer==="rina"&&o.tag.includes("project-question")));
  assert.deepEqual(experiences(story,e.nowMs).filter(r=>r.label.includes("project-question")||r.fact.tag==="make-a-plan-passed"),[]);
  await s.say("听说有测验？");
  const loaded=restore(e,game);
  assert.match(latestTurn(loaded).reply!.text,/通知|老师/);
  const hidden=story.facts.filter(f=>f.tag.includes("project-question")).map(f=>f.id);
  for(const {opening} of Object.values(interactionView(loaded).turns))if(opening)assert.ok(!hidden.includes(opening));
});
