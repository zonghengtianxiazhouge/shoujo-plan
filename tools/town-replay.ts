import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { view } from "../src/adapters/mind-runner.ts";
import { castIds } from "../src/content/town/cast.ts";
import { firstEvening } from "../src/content/town/first-contact.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { HOUR } from "../src/life/types.ts";
import { ledger } from "../src/interaction/mind/memory.ts";
import { log, type Source } from "../src/interaction/mind/types.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { writeManualSave,readManualRecord } from "../src/storage/schemas.ts";
import { scripts } from "../tests/fixtures/first-meeting.ts";
import { meet, opening, unifiedFixture } from "./current-opening.ts";
import { gift, settledDays } from "./town-acceptance.ts";

const town=officialTown();
const read=(source:string)=>town.restore(readManualRecord(source,true).snapshot);

// The two paths reconnect at identical times. That keeps connection records
// (and the journal cursors used as evidence IDs) identical. Only one reloads.
async function liveReplay(restore:boolean){
  const {port,requests}=unifiedFixture();
  const monday=firstEvening-firstEvening%DAY_MS+DAY_MS,tuesday=monday+DAY_MS;
  let engine=town.start(20261206,"aoniwa-opening"),session=bindMioSession(engine,town);
  const connect=async()=>{
    const before=requests.length;
    assert.equal(session.living,false);
    session.ordinary(port);
    assert.equal(session.schoolLife.active,false);
    assert.equal(requests.length,before);
    await session.schoolLife.setActive(true);
    assert.ok(session.living&&session.schoolLife.active);
  };
  try{
    await connect();
    await meet(session,scripts.H1);
    for(const target of [tuesday-1,tuesday+8*HOUR]){
      await session.advance(target-engine.nowMs);
      assert.equal(engine.nowMs,target);
      assert.equal(session.pairProblem,"");
      session.close();
      if(restore){
        const saved=engine.snapshot();
        engine=read(writeManualSave(saved));
        assert.deepEqual(engine.snapshot(),saved);
      }
      session=bindMioSession(engine,town);
      assert.ok(session.schoolLife.enrolled);
      await connect();
    }
    await session.say("昨天同学跟你说了什么？");
    assert.equal(session.pairProblem,"");
    const entries=log(engine),s=interactionView(engine);
    assert.equal(settledDays(engine.nowMs,s,storyView(engine),false),2);
    assert.ok(entries.every(e=>e.kind!=="turn"||e.result),"a fixture decision failed");
    const evidence=castIds.map(actor=>({actor,sources:ledger(view(engine),town.config.life,actor,entries)}));
    const own=evidence.find(e=>e.actor==="lead")!.sources;
    assert.ok(own.some(s=>s.channel==="player_claim"&&s.text===scripts.H1[0]));
    for(const {actor,sources} of evidence)if(actor!=="lead")assert.ok(!sources.some(s=>s.channel==="player_claim"));
    for(const r of requests)if(r.actor!=="lead"||r.kind==="peer"){
      assert.doesNotMatch(r.prompt,/player_claim|incoming_messages/);
      for(const line of scripts.H1)assert.ok(!r.prompt.includes(line),r.actor);
    }
    const heard=entries.find(e=>e.kind==="heard"&&e.at>=monday&&e.at<tuesday&&
      !e.missed&&e.say&&e.actor!=="lead"&&e.listeners.includes("lead")&&e.peer==="lead");
    assert.ok(heard?.kind==="heard","no classmate speech reached Mio");
    assert.ok(entries.some(e=>e.kind==="heard"&&!e.missed&&e.say&&e.root===heard.root&&
      e.actor==="lead"&&e.listeners.includes(heard.actor)),"no delivered answer");
    assert.ok(own.some(s=>s.id===heard.id&&s.channel==="heard_direct"&&s.text.includes(heard.say)));
    const review=entries.find(e=>e.kind==="review"&&e.actor==="lead"&&e.at===tuesday);
    assert.ok(review?.kind==="review"&&review.value.memory_cards.some(c=>c.source_ids.includes(heard.id)));
    assert.ok(own.some(s=>s.kind==="card"&&s.source_ids?.includes(heard.id)));
    assert.ok(own.some(s=>s.kind==="diary"&&s.at===tuesday-1&&s.text.includes(review.value.diary)));
    const reviews=entries.filter(e=>e.kind==="review");
    const calls=requests.filter(r=>r.kind==="review");
    assert.deepEqual(reviews.map(e=>[e.actor,e.at]),calls.map(r=>[r.actor,r.at]));
    assert.deepEqual(reviews.filter(e=>e.actor==="lead").map(e=>e.at),[monday,tuesday]);
    assert.ok(reviews.some(e=>e.actor===heard.actor&&e.at===tuesday),"speaker never reviewed the school day");
    for(const r of calls){
      const sources=evidence.find(e=>e.actor===r.actor)!.sources;
      for(const item of JSON.parse(r.prompt).today as Source[]){
        assert.ok(sources.some(s=>s.id===item.id&&s.text===item.text&&s.at>=r.at-DAY_MS&&s.at<r.at),
          r.actor+" received a foreign or out-of-day review source: "+item.id);
      }
    }
    for(const e of reviews){
      const page=s.pages["d-"+e.actor+"-"+e.day];
      assert.ok(page&&page.result&&page.result.mode==="model");
      assert.equal(page.result.diary,e.value.diary);
    }
    const morning=requests.filter(r=>r.kind==="voice"&&r.at>=tuesday);
    assert.equal(morning.length,2,"one lookup and one reply");
    const result=JSON.parse(morning[1]!.prompt).翻书结果[0].result;
    assert.equal(result.status,"ok");
    assert.ok(result.records.some((s:Source)=>s.id===heard.id&&s.text.includes(heard.say)));
    const reply=entries.find(e=>e.kind==="turn"&&e.cue.scene==="voice"&&e.at>=tuesday);
    assert.ok(reply?.kind==="turn"&&reply.recalled?.includes(heard.id)&&reply.result?.say&&reply.owner);
    assert.equal(s.turns[reply.owner]?.reply?.text,reply.result.say);
    return {requests,evidence,entries,snapshot:engine.snapshot()};
  }finally{session.close();}
}

const control=await liveReplay(false),restored=await liveReplay(true);
assert.deepEqual(restored.requests,control.requests);
assert.deepEqual(restored.entries,control.entries);
assert.deepEqual(restored.evidence,control.evidence);
assert.deepEqual(restored.snapshot,control.snapshot);
console.log("18:45 opening to morning recall:",control.requests.length,"unified fixture requests; school delivery, two day-ends and manual restores identical");

for(const [route,lines] of Object.entries(scripts)){
  const {engine,requests}=await opening(town,19,lines);
  const repeated=await opening(town,19,lines);
  assert.deepEqual(repeated.requests,requests);
  assert.deepEqual(repeated.engine.snapshot(),engine.snapshot());
  let split=read(writeManualSave(repeated.engine.snapshot()));
  for(let day=1;day<=7;day++){
    engine.advanceVirtual(DAY_MS);
    split.advanceVirtual(DAY_MS-split.nowMs%DAY_MS-1);
    split=read(writeManualSave(split.snapshot()));
    split.advanceVirtual(engine.nowMs-split.nowMs);
    if(day===4)for(const world of [engine,split])
      await gift(world,"gift",60);
    assert.deepEqual(split.snapshot(),engine.snapshot(),route+" day "+day);
    assert.equal(storyView(engine).reports.length,day);
    assert.deepEqual(interactionView(split).pages,interactionView(engine).pages);
  }
  console.log(route,requests.length,"fixture requests; 7 midnight restores and replay identical");
}
