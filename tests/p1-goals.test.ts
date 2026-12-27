import assert from "node:assert/strict";
import {townDayEight} from "./fixtures/town-save-cases.ts";
import test from "node:test";
import { view } from "../src/adapters/mind-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { directPower } from "../src/divine/runtime.ts";
import { townCards } from "../src/content/town/cast.ts";
import { lifeLab } from "../src/content/life-lab.ts";
import { DAY_MS, nextVirtualMidnight } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { json } from "../src/core/json.ts";
import { ledger } from "../src/interaction/mind/memory.ts";
import { nightly } from "../src/interaction/mind/review.ts";
import { ticket } from "../src/interaction/mind/runtime.ts";
import { COMMIT, MODE, log } from "../src/interaction/mind/types.ts";
import { command } from "../src/interaction/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { personalLifeView } from "../src/life/goal-view.ts";
import { emptyDevelopment, goalRanking, personalBias, recordPractice, reviewPractice } from "../src/life/goals.ts";
import { lifeActor, sendLifeInput, storyLifeEffects } from "../src/life/runtime.ts";
import type { LifeConfig, Person } from "../src/life/types.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { createStoryRegistry, publishWorldFact, sendStoryInput, startStoryWorld, storyView } from "../src/story/runtime.ts";

const person = (e: SimulationEngine, actor: string) => e.attribute("life.person."+actor) as Person;
const midnight = (e: SimulationEngine) => e.advanceVirtual(nextVirtualMidnight(e.nowMs) - e.nowMs);

test("四个角色分日积累，目标、习惯、兴趣和私有日记在分段离线与读档后相同", () => {
  const t = officialTown(), e = t.start(19), reference = t.start(19);
  const cards = structuredClone(townCards);
  let split = e;
  for (let day=0;day<9;day++) {
    reference.advanceVirtual(DAY_MS);
    split.advanceVirtual(DAY_MS/3);
    if (day === 3) split = t.restore(readManualSave(writeManualSave(split.snapshot())));
    split.advanceVirtual(2*DAY_MS/3);
  }
  assert.deepEqual(split.snapshot(),reference.snapshot());
  const story = storyView(split), frames = Object.values(interactionView(split).pages), rules = t.config.life.personal!;
  assert.deepEqual(townCards,cards);
  for (const actor of Object.keys(rules)) {
    const p = person(split,actor), own = rules[actor]!;
    const goals = Object.values({...story.active,...story.archive}).filter(c => c.definition.startsWith("intention-"+actor+"-"));
    assert.ok(goals.length >= 2);
    assert.ok(goals.filter(g=>story.active[g.id]).length <= 1);
    assert.ok(goals.some(g=>g.status === "completed"));
    const seen = personalLifeView(t.config.life,actor,p,story);
    assert.ok(seen.habits.length && seen.changes.some(c => c.evidence.length));
    const privateLabels = Object.entries(rules).filter(([id])=>id !== actor).flatMap(([,r])=>r.goals.map(g=>g.label));
    for (const page of frames.filter(x=>x.actor===actor)) {
      assert.deepEqual(page.goalMenu,own.goals.map(({key,label})=>({key,label})));
      assert.ok(!privateLabels.some(label=>page.frame.profile[15]!.includes(label)));
      assert.ok(page.frame.profile[0]!.startsWith(townCards[actor as keyof typeof townCards].name));
    }
  }
  const changes = story.facts.filter(f => f.tag === "practice-change");
  assert.ok(changes.some(f => JSON.stringify(f.data).includes('"kind":"interest"')));
  assert.ok(story.facts.some(f => f.tag === "intention-target"));
  assert.ok(Object.keys(story.active).length <= story.limits.active);
  assert.deepEqual(t.restore(split.snapshot()).snapshot(),split.snapshot());
});

function controlled(tune?: (life: LifeConfig) => void) {
  const t = officialTown(), life = t.config.life;
  // Isolate this fixture's scoring/content calibration from other towns. P2 still executes every action and payment.
  life.personal = structuredClone(life.personal!);
  tune?.(life);
  t.registry.registerBehavior({id:"fixture.balance",run(ctx,target) {
    const balance = lifeActor(ctx,"rina").resources.cny!;
    storyLifeEffects(life,ctx,"rina","fixture-expense",{resources:{cny:(target as number)-balance}});
  }});
  const e = t.start(19);
  sendLifeInput(e,{type:"environment",place:"cinema",closed:true});
  midnight(e);
  assert.equal(person(e,"rina").development!.focus!.key,"screening");
  return {e,t,life};
}

test("生活费紧时莉奈能放下电影计划，不腾出席位时不会强行产生新目标", () => {
  const {t,e} = controlled(), id = person(e,"rina").development!.focus!.id;
  e.runBehavior("fixture.balance",60); e.advanceVirtual(0); midnight(e);
  assert.equal(storyView(e).archive[id]!.status,"canceled");
  assert.ok(storyView(e).facts.some(f=>f.chain===id && f.tag==="intention-put-aside"));
  const s = storyView(e);
  sendStoryInput(e,{op:"limits",request:"tight-cap",limits:{active:1}});
  const former = Object.keys(s.active).length;
  e.advanceVirtual(DAY_MS);
  assert.ok(Object.keys(storyView(e).active).length <= former);
  assert.equal(person(e,"rina").development!.focus!.id,id);
  sendStoryInput(e,{op:"limits",request:"release-cap",limits:{active:22}});
  e.advanceVirtual(2*DAY_MS);
  assert.notEqual(person(e,"rina").development!.focus!.id,id);
  assert.deepEqual(t.restore(e.snapshot()).snapshot(),e.snapshot());
});

test("闭馆且另有开支需求时能真正改选，未完成的短期目标到期后也能续生", () => {
  const first = controlled(life => {
    const rules = life.personal!.rina!;
    rules.goals.find(g=>g.key === "screening")!.reserve = 1;
    rules.goals.find(g=>g.key === "project-notes")!.whenShort = true;
  });
  const id = person(first.e,"rina").development!.focus!.id;
  first.e.runBehavior("fixture.balance",60);
  first.e.advanceVirtual(4*DAY_MS);
  const s = storyView(first.e);
  assert.equal(s.archive[id]!.status,"canceled");
  assert.ok(s.facts.some(f=>f.chain===id && f.tag==="intention-changed"));
  const changed = personalLifeView(first.life,"rina",person(first.e,"rina"),s).goals.find(g=>g.id===id);
  assert.equal(changed?.status,"换了打算");
  assert.ok(s.facts.some(f=>f.tag==="intention-adopted" && f.causes.some(c=>c.id===s.archive[id]!.latest)));
  const second = controlled(life => {
    const r = life.personal!.rina!;
    r.goals = r.goals.filter(g=>g.key==="screening");
    r.goals[0]!.deadlineDays = 2;
  });
  const original = person(second.e,"rina").development!.focus!.id;
  second.e.advanceVirtual(4*DAY_MS);
  const state = storyView(second.e);
  assert.equal(state.archive[original]!.status,"failed");
  assert.ok(!state.facts.some(f=>f.chain===original && f.tag==="intention-target"));
  assert.notEqual(person(second.e,"rina").development!.focus!.id,original);
});

test("同日重复行动只算一天，习惯先形成，持续多天后才提高兴趣，空档会减弱", () => {
  const t = officialTown(), e = t.start(19), p = person(e,"lead"), r = t.config.life.personal!.lead!;
  p.development = emptyDevelopment(0);
  const d = p.development, original = structuredClone(p.traits);
  const mark = (day:number,serial:number) => recordPractice(r,d,{action:"sketch",serial,place:"room",at:day*DAY_MS+20});
  mark(1,1); mark(1,2); assert.equal(d.practice.sketching!.days.length,1);
  assert.equal(reviewPractice(r,p,1).length,0);
  mark(2,3); const two = reviewPractice(r,p,2);
  assert.ok(two.some(c=>c.kind==="habit")); assert.ok(!two.some(c=>c.kind==="interest"));
  mark(3,4); reviewPractice(r,p,3); mark(4,5);
  const four = reviewPractice(r,p,4);
  assert.ok(four.some(c=>c.key==="sketch" && c.kind==="interest" && c.delta>0));
  assert.ok(!four.some(c=>["responsible","resolve","sincere"].includes(c.key)));
  assert.deepEqual(reviewPractice(r,p,4),[]);
  const gap = reviewPractice(r,p,8); assert.ok(gap.some(c=>c.kind==="habit" && c.delta<0));
  assert.deepEqual(p.traits,original);
  d.focus = {id:"example",lastDay:null,key:"sketch-pages",steps:[]};
  const usual = personalBias(r,p,"sketch",()=>false);
  assert.ok(personalBias(r,p,"sketch",()=>true) > usual);
  assert.equal(personalBias(r,p,"drink",()=>true),0);
  assert.ok(goalRanking(r,p,4,"cny").some(g=>g.motive==="近来亲自做过的事"));
});

test("睡前整理只收本人当日成长线索，不替目标记步；越权提案回退程序日记", async () => {
  const t=officialTown(), e=t.start(19), life=t.config.life;
  midnight(e); midnight(e);
  const day=e.nowMs/DAY_MS-1, jobId="d-lead-"+day, before=person(e,"lead").development!;
  const goal=life.personal!.lead!.goals.find(g=>g.key===before.focus?.key);
  assert.ok(goal);
  const activities=(actor:"lead"|"chinatsu",on:number)=>{
    const entries=log(e), sources=ledger(view(e),life,actor,entries,(on+1)*DAY_MS-1);
    return nightly(actor,on,entries,sources).today.filter(s=>s.kind==="activity"&&s.phase==="complete"&&s.channel==="lived");
  };
  const towardGoal=(on:number)=>activities("lead",on).find(s=>s.tag&&goal.actions.includes(s.tag));
  const today=towardGoal(day), yesterday=towardGoal(day-1), other=activities("chinatsu",day)[0];
  assert.ok(today&&yesterday&&other);
  const review=(id:string)=>({diary:"今天想慢慢来。",memory_cards:[],friend_updates:[],
    mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[{topic:goal.label,text:"今天也做了。",source_ids:[id]}]});
  const restore=(engine:SimulationEngine)=>t.restore(readManualSave(writeManualSave(engine.snapshot())));
  const stale=restore(e);
  stale.runBehavior(MODE,true);
  const reject=(id:string)=>{
    const snapshot=stale.snapshot();
    assert.throws(()=>command(stale,COMMIT,json({...ticket(view(stale),"lead"),kind:"review",day,value:review(id)})),/心智回执/);
    assert.deepEqual(stale.snapshot(),snapshot);
  };
  reject(yesterday.id); reject(other.id);
  midnight(stale); reject(today.id);

  const settle=async(value:object)=>{
    const engine=restore(e), session=bindMioSession(engine,t);
    let sources:{id:string}[]=[];
    try {
      session.ordinary({local:r=>r.data.mind!=="review",async respond(r){
        sources=JSON.parse(r.prompt).today;
        return {text:JSON.stringify(value)};
      }});
      await session.settleOfflineDay(engine.nowMs);
      assert.ok(sources.some(s=>s.id===today.id));
      assert.ok(!sources.some(s=>s.id===yesterday.id||s.id===other.id));
      const copy=restore(engine), state=interactionView(copy);
      assert.deepEqual(copy.snapshot(),engine.snapshot());
      assert.equal(state.jobs[jobId]!.status,"done");
      assert.deepEqual(person(copy,"lead").development,before);
      return {page:state.pages[jobId]!.result!,entry:log(copy).find(x=>x.kind==="review"&&x.actor==="lead"&&x.day===day)};
    } finally {session.close();}
  };
  const valid=review(today.id);
  const bad=await settle({...valid,goal:{key:goal.key,ref:today.id}});
  assert.equal(bad.entry,undefined);
  assert.equal(bad.page.mode,"mock"); assert.ok(bad.page.diary);
  assert.notEqual(bad.page.diary,valid.diary);
  const good=await settle(valid);
  assert.equal(good.page.mode,"model"); assert.equal(good.page.diary,valid.diary);
  assert.ok(good.entry?.kind==="review");
  assert.deepEqual(good.entry.value,valid);
});

test("第八日存读后目标不回退，隔天的复盘不覆盖已冻结的日记",async()=>{
  const t=officialTown(),snap=readManualSave(await townDayEight(t)),e=t.restore(snap);
  const oldPages=interactionView(e).pages;
  for(const a of Object.keys(t.config.life.actors))
    assert.deepEqual(person(e,a).development,(snap.world.attributes["life.person."+a] as Person).development);
  midnight(e);
  for(const [id,page] of Object.entries(oldPages))assert.deepEqual(interactionView(e).pages[id],page);
  e.advanceVirtual(3*DAY_MS);
  const bad=e.snapshot();
  const p=Object.keys(t.config.life.actors).map(id=>bad.world.attributes["life.person."+id] as Person).find(p=>p.development?.focus);
  assert.ok(p?.development?.focus);
  p.development.focus.steps.push("f-0");
  assert.throws(()=>t.restore(bad),/个人目标存档/);
  assert.deepEqual(t.restore(e.snapshot()).snapshot(),e.snapshot());
});

test("大型事件只给实际亲历且与该结局有因果关系的人结算稳定特质", () => {
  for (const causal of [false,true]) {
    const life=lifeLab, registry=createStoryRegistry(life);
    registry.registerBehavior({id:"fixture.witness",run(ctx) {
      publishWorldFact(ctx,life,{tag:"meeting",actors:["lead"],place:"room",importance:2,data:null,
        observations:[{actor:"lead",tag:"took-part",channel:"experienced"}]});
      publishWorldFact(ctx,life,{tag:"large-outcome",actors:[],place:null,importance:3,data:null,causes:causal ? ["meeting"] : []});
    }});
    const e=startStoryWorld(registry,{startMs:DAY_MS*30000,seed:8}), before=person(e,"lead").traits.hobby!;
    sendStoryInput(e,{op:"register",request:"add-end",id:"public-event",definition:{id:"public-event",version:1,size:"large",
      deadline:60,entry:"wait",traits:[{actor:"lead",key:"hobby",delta:2,on:"completed",experience:"took-part"}],nodes:{
        wait:{kind:"objective",start:0,end:60,conditions:[{type:"fact",tag:"large-outcome"}],branches:[{on:"done",next:"completed",tag:"over"}]},
      }}});
    e.runBehavior("fixture.witness",null); e.advanceVirtual(0);
    assert.equal(person(e,"lead").traits.hobby,before+(causal?2:0));
    const facts=storyView(e).facts.filter(f=>f.tag==="traits-settled"); assert.equal(facts.length,1);
    if(causal) assert.ok(facts[0]!.causes.some(c=>storyView(e).facts.find(f=>f.id===c.id)?.tag==="meeting"));
  }
});

test("神谕合法顺延个人目标，新时段可恢复、反复读取不重新修订；不能借此改写目标条件",()=>{
  const t=officialTown(),e=t.start(20261206,"aoniwa-opening");
  e.advanceVirtual(6*DAY_MS);
  const goal=Object.values(storyView(e).active).find(x=>x.definition==="intention-chinatsu-packed-lunch")!;
  const before=e.snapshot();
  assert.throws(()=>directPower(e,"cancel-goal",{operations:[{op:"chain.cancel",target:goal.id}]}),/个人目标/);
  assert.throws(()=>directPower(e,"cancel-crisis",{operations:[{op:"chain.cancel",target:"money-crisis"}]}),/正式危机/);
  assert.throws(()=>directPower(e,"move-crisis",{operations:[{op:"chain.revise",target:"money-crisis",node:"menu",version:2,start:9000,end:525600}]}),/正式危机/);
  assert.deepEqual(e.snapshot(),before);
  directPower(e,"edit",{operations:[{op:"chain.revise",target:goal.id,node:"pursue",version:2,start:1440,end:(goal.deadline-goal.origin)/60_000}]});
  const snapshot=readManualSave(writeManualSave(e.snapshot())),copy=t.restore(snapshot);
  assert.equal(storyView(copy).active[goal.id]?.version,2);
  assert.deepEqual(copy.snapshot(),e.snapshot());
  const definition=(snapshot.world.attributes["story.world"] as ReturnType<typeof storyView>).definitions[goal.definition+"@2"]!;
  definition.nodes.pursue!.importance=2;
  assert.throws(()=>t.restore(snapshot),/目标修订/);
});
