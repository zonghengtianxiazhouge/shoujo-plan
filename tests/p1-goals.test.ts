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
import { readManualSave } from "../src/storage/schemas.ts";
import { createStoryRegistry, publishWorldFact, sendStoryInput, startStoryWorld, storyView } from "../src/story/runtime.ts";
import { forkSave, advanceTogether, rejectAtomic, rejectEdits } from "./fixtures/world-contract.ts";

const person = (e: SimulationEngine, actor: string) => e.attribute("life.person."+actor) as Person;
const midnight = (e: SimulationEngine) => e.advanceVirtual(nextVirtualMidnight(e.nowMs) - e.nowMs);

test("四人九天分段推进：目标唯一、兴趣积累，日记菜单不串人",()=>{
  const t=officialTown(), cards=structuredClone(townCards), reference=t.start(19);
  let split=t.start(19);
  for(let day=1;day<=9;day++){
    reference.advanceVirtual(DAY_MS);
    split.advanceVirtual(DAY_MS/3);
    if(day===4) split=forkSave(split,t.restore);
    split.advanceVirtual(2*DAY_MS/3);
    if(day===4||day===9) assert.deepEqual(split.snapshot(),reference.snapshot());
  }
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
    const pages=frames.filter(x=>x.actor===actor);
    assert.ok(pages.length,actor);
    for(const page of pages){
      assert.deepEqual(page.goalMenu,own.goals.map(({key,label})=>({key,label})));
      assert.ok(!privateLabels.some(label=>page.frame.profile[15]!.includes(label)));
      assert.ok(page.frame.profile[0]!.startsWith(townCards[actor as keyof typeof townCards].name));
    }
  }
  const changes = story.facts.filter(f => f.tag === "practice-change");
  assert.ok(changes.some(f => JSON.stringify(f.data).includes('"kind":"interest"')));
  assert.ok(story.facts.some(f => f.tag === "intention-target"));
  assert.ok(Object.keys(story.active).length <= story.limits.active);
  assert.deepEqual(storyView(forkSave(split,t.restore)),story);
});

function controlled(tune?: (life: LifeConfig) => void) {
  const t = officialTown(), life = t.config.life;
  // Only tune the local scoring rules. The normal simulation still executes actions and payments.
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

test("暂时搁置不等于删除：财务收紧与目标容量是两个独立条件",()=>{
  const {e,t}=controlled(), focus=()=>person(e,"rina").development!.focus!.id;
  const id=focus();
  e.runBehavior("fixture.balance",60); e.advanceVirtual(0); midnight(e);
  assert.equal(storyView(e).archive[id]!.status,"canceled");
  assert.ok(storyView(e).facts.some(f=>f.chain===id && f.tag==="intention-put-aside"));
  const s = storyView(e);
  const former=Object.keys(s.active).length;
  for(const [limit,days] of [[1,1],[22,2]] as const){
    sendStoryInput(e,{op:"limits",request:"limit-"+limit,limits:{active:limit}});
    e.advanceVirtual(days*DAY_MS);
    if(limit===1){
      assert.ok(Object.keys(storyView(e).active).length<=former);
      assert.equal(focus(),id);
    }else assert.notEqual(focus(),id);
  }
  assert.equal(person(forkSave(e,t.restore),"rina").development!.focus!.id,focus());
});

test("影院持续关闭，备选目标须明确承接原计划，而不是续期",()=>{
  const first = controlled(life => {
    const rules = life.personal!.rina!;
    rules.goals.find(g=>g.key === "screening")!.reserve = 1;
    rules.goals.find(g=>g.key === "project-notes")!.whenShort = true;
  });
  const id = person(first.e,"rina").development!.focus!.id;
  first.e.runBehavior("fixture.balance",60);
  first.e.advanceVirtual(4*DAY_MS);
  const s=storyView(forkSave(first.e,first.t.restore));
  assert.equal(s.archive[id]!.status,"canceled");
  assert.ok(s.facts.some(f=>f.chain===id && f.tag==="intention-changed"));
  const changed = personalLifeView(first.life,"rina",person(first.e,"rina"),s).goals.find(g=>g.id===id);
  assert.equal(changed?.status,"换了打算");
  assert.ok(s.facts.some(f=>f.tag==="intention-adopted" && f.causes.some(c=>c.id===s.archive[id]!.latest)));
});

test("没有备选时到期的计划不登记命中，下次应重新开始",()=>{
  const second = controlled(life => {
    const r = life.personal!.rina!;
    r.goals = r.goals.filter(g=>g.key==="screening");
    r.goals[0]!.deadlineDays = 2;
  });
  const original = person(second.e,"rina").development!.focus!.id;
  second.e.advanceVirtual(4*DAY_MS);
  const state=storyView(forkSave(second.e,second.t.restore));
  assert.equal(state.archive[original]!.status,"failed");
  assert.ok(!state.facts.some(f=>f.chain===original && f.tag==="intention-target"));
  assert.notEqual(person(second.e,"rina").development!.focus!.id,original);
});

test("画画按天累积：两天形成习惯，四天提升兴趣，停练后习惯衰退",()=>{
  const t = officialTown(), e = t.start(19), p = person(e,"lead"), r = t.config.life.personal!.lead!;
  p.development = emptyDevelopment(0);
  const d = p.development, original = structuredClone(p.traits);
  const mark = (day:number,serial:number) => recordPractice(r,d,{action:"sketch",serial,place:"room",at:day*DAY_MS+20});
  let serial=0;
  for(const day of [1,2,3,4]){
    mark(day,++serial);
    if(day===1) mark(day,++serial);
    assert.equal(d.practice.sketching!.days.length,day);
    const changes=reviewPractice(r,p,day);
    if(day===1)assert.equal(changes.length,0);
    if(day===2) {
      assert.ok(changes.some(c=>c.kind==="habit"));
      assert.ok(!changes.some(c=>c.kind==="interest"));
    }
    if(day===4) assert.ok(changes.some(c=>c.key==="sketch"&&c.kind==="interest"&&c.delta>0));
    assert.ok(!changes.some(c=>["responsible","resolve","sincere"].includes(c.key)));
  }
  assert.deepEqual(reviewPractice(r,p,4),[]);
  const gap = reviewPractice(r,p,8); assert.ok(gap.some(c=>c.kind==="habit" && c.delta<0));
  assert.deepEqual(p.traits,original);
  d.focus = {id:"example",lastDay:null,key:"sketch-pages",steps:[]};
  const usual = personalBias(r,p,"sketch",()=>false);
  assert.ok(personalBias(r,p,"sketch",()=>true) > usual);
  assert.equal(personalBias(r,p,"drink",()=>true),0);
  assert.ok(goalRanking(r,p,4,"cny").some(g=>g.motive==="近来亲自做过的事"));
});

test("日记可引用本人当天已完成的行为；越权建议不得替目标记步",async()=>{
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
  const restore=(w:SimulationEngine)=>forkSave(w,t.restore);
  const stale=restore(e);
  stale.runBehavior(MODE,true);
  for(const source of [yesterday,other,today]){
    if(source===today)midnight(stale);
    rejectAtomic(stale,()=>command(stale,COMMIT,json({...ticket(view(stale),"lead"),kind:"review",day,value:review(source.id)})),/心智回执/);
  }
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
      assert.equal(state.jobs[jobId]!.status,"done");
      assert.deepEqual(person(copy,"lead").development,before);
      return {page:state.pages[jobId]!.result!,entry:log(copy).find(x=>x.kind==="review"&&x.actor==="lead"&&x.day===day)};
    } finally {session.close();}
  };
  const valid=review(today.id);
  for(const allowed of [false,true]){
    const {page,entry}=await settle(allowed?valid:{...valid,goal:{key:goal.key,ref:today.id}});
    if(!allowed){
      assert.equal(entry,undefined);
      assert.equal(page.mode,"mock");
      assert.ok(page.diary);
      assert.notEqual(page.diary,valid.diary);
    }else{
      assert.equal(page.mode,"model");
      assert.equal(page.diary,valid.diary);
      assert.ok(entry?.kind==="review");
      assert.deepEqual(entry.value,valid);
    }
  }
});

test("第八日本地对话跨日后不得重写旧页，跨目标伪造步数不能恢复",async()=>{
  const t=officialTown(),snap=readManualSave(await townDayEight(t)),e=t.restore(snap);
  const oldPages=interactionView(e).pages;
  for(const a of Object.keys(t.config.life.actors))
    assert.deepEqual(person(e,a).development,(snap.world.attributes["life.person."+a] as Person).development);
  const copy=forkSave(e,t.restore);
  advanceTogether(e,copy,nextVirtualMidnight(e.nowMs)-e.nowMs,3*DAY_MS);
  const pages=interactionView(copy).pages;
  for(const [id,page] of Object.entries(oldPages)) assert.deepEqual(pages[id],page);
  rejectEdits(e.snapshot(),t.restore,{
    "删除首次成长日结":bad=>{
      const first=bad.journal.find(row=>row.id==="intention.review");
      Object.assign(first!,{id:"missing.review"});
    },
    "旧证据冒充目标进展":bad=>{
      const p=Object.keys(t.config.life.actors).map(id=>bad.world.attributes["life.person."+id] as Person).find(p=>p.development?.focus);
      assert.ok(p?.development?.focus);
      p.development.focus.steps.push("f-0");
    },
  },/个人目标存档/);
});

for(const causal of [false,true]) test("稳定特质要求亲历与结局之间有因果链："+causal,()=>{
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
    else assert.ok(!facts[0]!.actors.includes("lead"));
});

test("神谕仅能顺延未来时窗，不能取消个人目标，也不能通过存档偷改条件",()=>{
  const t=officialTown(),e=t.start(20261206,"aoniwa-opening");
  e.advanceVirtual(6*DAY_MS);
  const goal=Object.values(storyView(e).active).find(x=>x.definition==="intention-chinatsu-packed-lunch")!;
  assert.ok(goal);
  rejectAtomic(e,()=>directPower(e,"edit",{operations:[{op:"chain.cancel",target:goal.id}]}),/个人目标/);
  directPower(e,"edit",{operations:[{op:"chain.revise",target:goal.id,node:"pursue",version:2,start:1440,end:(goal.deadline-goal.origin)/60_000}]});
  const copy=forkSave(e,t.restore), repeated=forkSave(copy,t.restore);
  assert.equal(storyView(repeated).active[goal.id]?.version,2);
  rejectEdits(copy.snapshot(),t.restore,{
    "改写重要性":snapshot=>{
      const definition=(snapshot.world.attributes["story.world"] as ReturnType<typeof storyView>).definitions[goal.definition+"@2"]!;
      definition.nodes.pursue!.importance=2;
    },
  },/目标修订/);
});
