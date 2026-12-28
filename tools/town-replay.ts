import assert from "node:assert/strict";
import { view } from "../src/adapters/mind-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { castIds } from "../src/content/town/cast.ts";
import { firstEvening } from "../src/content/town/first-contact.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { ledger } from "../src/interaction/mind/memory.ts";
import { log, type Source } from "../src/interaction/mind/types.ts";
import { interactionView } from "../src/interaction/state.ts";
import { HOUR } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { scripts } from "../tests/fixtures/first-meeting.ts";
import { recordRun } from "./ci-evidence.ts";
import { meet, opening, unifiedFixture } from "./current-opening.ts";
import { finishDay, gift, readBack, settledDays } from "./town-acceptance.ts";

const town=officialTown();
const monday=firstEvening-firstEvening%DAY_MS+DAY_MS,tuesday=monday+DAY_MS;
const school={seed:20261206,route:"H1",reconnect:[tuesday-1,tuesday+8*HOUR],question:"昨天同学跟你说了什么？"} as const;
const week={seed:19,days:7,gift:{day:4,amount:60},routes:scripts};
type Requests=ReturnType<typeof unifiedFixture>["requests"];

function schoolRecord(engine:SimulationEngine,requests:Requests) {
  const entries=log(engine),interaction=interactionView(engine);
  assert.ok(entries.every(entry=>entry.kind!=="turn"||entry.result),"出现未采纳的替身决定");
  const sources=new Map(castIds.map(actor=>[actor,ledger(view(engine),town.config.life,actor,entries)]));
  const own=sources.get("lead")!;
  for(const text of scripts.H1.slice(0,2))assert.ok(own.some(item=>item.channel==="player_claim"&&item.text===text));
  for(const [actor,items] of sources)if(actor!=="lead")assert.ok(!items.some(s=>s.channel==="player_claim"));
  for(const call of requests.filter(r=>r.actor!=="lead"||r.kind==="peer")){
    assert.doesNotMatch(call.prompt,/player_claim|incoming_messages/);
    for(const line of scripts.H1)assert.ok(!call.prompt.includes(line),call.actor);
  }

  const reviews=entries.filter(e=>e.kind==="review");
  const calls=requests.filter(r=>r.kind==="review");
  assert.deepEqual(reviews.map(e=>[e.actor,e.at]),calls.map(r=>[r.actor,r.at]));
  assert.deepEqual(reviews.filter(e=>e.actor==="lead").map(e=>e.at),[monday,tuesday]);
  const bodies=new Map<string,string>();
  for(const [index,review] of reviews.entries()){
    const {actor,day,at}=review;
    assert.equal(at,(day+1)*DAY_MS);
    const items=sources.get(actor)!;
    for(const item of JSON.parse(calls[index]!.prompt).today as Source[]){
      assert.ok(items.some(s=>s.id===item.id&&s.text===item.text&&s.at>=at-DAY_MS&&s.at<at),
        actor+" 收到他人或跨日资料："+item.id);
    }
    bodies.set("d-"+actor+"-"+day,review.value.diary);
  }
  assert.equal(bodies.size,reviews.length);
  assert.equal(settledDays(engine.nowMs,interaction,storyView(engine),bodies),2);

  const heard=entries.find(e=>e.kind==="heard"&&e.at>=monday&&e.at<tuesday&&!e.missed&&e.say&&
    e.actor!=="lead"&&e.peer==="lead"&&e.listeners.includes("lead"));
  assert.ok(heard?.kind==="heard","澪没有听到同学来话");
  const answer=entries.find(e=>e.kind==="heard"&&e.root===heard.root&&e.actor==="lead"&&!e.missed&&e.say&&
    e.listeners.includes(heard.actor));
  assert.ok(answer,"同学没有收到澪的回应");
  assert.ok(own.some(item=>item.id===heard.id&&item.channel==="heard_direct"&&item.text.includes(heard.say)));
  assert.ok(reviews.some(e=>e.actor===heard.actor&&e.at===tuesday));
  const review=reviews.find(e=>e.actor==="lead"&&e.at===tuesday);
  assert.ok(review,"缺少澪在周二零点完成的日结");
  assert.ok(review.value.memory_cards.some(card=>card.source_ids.includes(heard.id)));
  assert.ok(own.some(s=>s.kind==="card"&&s.source_ids?.includes(heard.id)));
  assert.ok(own.some(s=>s.kind==="diary"&&s.at===tuesday-1&&s.text.includes(review.value.diary)));

  const morning=requests.filter(r=>r.kind==="voice"&&r.at>=tuesday);
  assert.equal(morning.length,2,"必须经过一次真实翻查和一次回答");
  const found=JSON.parse(morning[1]!.prompt).翻书结果[0].result;
  assert.equal(found.status,"ok");
  assert.ok(found.records.some((s:Source)=>s.id===heard.id&&s.text.includes(heard.say)));
  const reply=entries.find(e=>e.kind==="turn"&&e.cue.scene==="voice"&&e.at>=tuesday);
  assert.ok(reply?.kind==="turn"&&reply.recalled?.includes(heard.id)&&reply.result?.say&&reply.owner);
  assert.equal(interaction.turns[reply.owner]?.reply?.text,reply.result.say);
  const proof={heard:heard.id,answer:answer.id,review:review.id,recall:reply.id,
    pages:Object.keys(interaction.pages).length,modelPages:bodies.size,requests:requests.length};
  return {requests,entries,sources,snapshot:engine.snapshot(),proof};
}

// Give both worlds the same session boundaries. Only the second decodes a
// manual save. Enrollment survives; classmate authorization must not.
async function overnight(reload:boolean) {
  const fixture=unifiedFixture();
  let session=bindMioSession(town.start(school.seed,"aoniwa-opening"),town);
  async function authorize(){
    const before=fixture.requests.length;
    assert.equal(session.living,false);
    session.ordinary(fixture.port);
    assert.ok(session.living&&!session.schoolLife.active);
    assert.equal(fixture.requests.length,before);
    await session.schoolLife.setActive(true);
    assert.ok(session.schoolLife.active);
  }
  try{
    await authorize();
    await meet(session,fixture,scripts[school.route]);
    for(const target of school.reconnect){
      const engine=session.engine;
      await session.advance(target-engine.nowMs);
      fixture.verify();
      assert.equal(engine.nowMs,target);
      assert.equal(session.pairProblem,"");
      session.close();
      session=bindMioSession(reload?readBack(town,engine.snapshot()):engine,town);
      assert.ok(session.schoolLife.enrolled);
      await authorize();
    }
    await session.say(school.question);
    fixture.verify();
    assert.equal(session.pairProblem,"");
    return schoolRecord(session.engine,fixture.requests);
  }finally{session.close();}
}

async function sevenNights(route:string,lines:readonly string[]) {
  const start=await opening(town,week.seed,lines);
  const control=start.session,checkpoints=[];
  let split:typeof control|undefined;
  try {
    const second=await opening(town,week.seed,lines);
    split=second.session;
    assert.deepEqual(second.requests,start.requests);
    assert.deepEqual(split.engine.snapshot(),control.engine.snapshot());
    split.close();
    split=bindMioSession(readBack(town,split.engine.snapshot()),town);
    for(let day=1;day<=week.days;day++){
      const target=firstEvening+day*DAY_MS,saveAt=target-target%DAY_MS-1;
      control.engine.advanceVirtual(DAY_MS);
      split.engine.advanceVirtual(saveAt-split.engine.nowMs);
      assert.equal(split.engine.nowMs,saveAt);
      split.close();
      split=bindMioSession(readBack(town,split.engine.snapshot()),town);
      split.engine.advanceVirtual(target-split.engine.nowMs);
      assert.equal(control.engine.nowMs,target);
      assert.equal(split.engine.nowMs,target);
      if(day===week.gift.day)for(const {engine} of [control,split])await gift(engine,"gift",week.gift.amount);

      // Equality alone would accept two worlds with every job still ready.
      const continuous=await finishDay(control),restored=await finishDay(split);
      assert.equal(continuous.days,day,route);
      assert.equal(restored.days,day,route);
      assert.deepEqual(restored.interaction.pages,continuous.interaction.pages);
      assert.deepEqual(split.engine.snapshot(),control.engine.snapshot(),route+" 第 "+day+" 天");
      const pages=Object.values(restored.interaction.pages);
      const daily=pages.filter(page=>page.day===Math.floor(saveAt/DAY_MS));
      assert.equal(daily.length,castIds.length);
      checkpoints.push({saveAt,settledDays:day,pages:pages.length,
        written:daily.map(({actor,result})=>({actor,characters:result!.diary.trim().length}))});
    }
    console.log(route,"连续与读档一致：",checkpoints.length,"晚，",checkpoints.at(-1)!.pages,"份日记正文");
    return {route,requests:start.requests.length,checkpoints};
  }finally{split?.close();control.close();}
}

await recordRun("replay",{ruleset:town.registry.id,start:firstEvening,model:"心智替身和程序日记",school,week},async()=>{
  const control=await overnight(false);
  assert.deepEqual(await overnight(true),control,"跨夜存读改变了请求、交谈、账本或世界");
  console.log("跨夜同学授权、日结和次晨翻查一致：",control.proof);
  const routes=[];
  assert.equal(Object.keys(week.routes).length,4);
  for(const [route,lines] of Object.entries(week.routes))routes.push(await sevenNights(route,lines));
  return {overnight:control.proof,routes};
});
