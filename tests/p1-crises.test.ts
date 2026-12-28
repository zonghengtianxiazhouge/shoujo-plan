import { sendLifeInput } from "../src/life/runtime.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { authoredCrises, crisisIds } from "../src/content/town/crises.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import type { Support } from "../src/content/town/interventions.ts";
import { calibration, townStats } from "../src/content/town/simulation.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { directPower } from "../src/divine/runtime.ts";
import { graphDefinition } from "../src/interaction/story-graph.ts";
import { MINUTE } from "../src/life/types.ts";
import { knownBy } from "../src/story/ledger.ts";
import { sendStoryInput, storyView } from "../src/story/runtime.ts";
import { definition } from "../src/story/schema.ts";
import type { NarrativeFact, StoryState } from "../src/story/types.ts";
import { forkSave, advanceTogether, rejectAtomic, rejectEdits } from "./fixtures/world-contract.ts";

const town = officialTown();
type Days = Record<number,Support[]>;
type Run = { gifts?:Record<number,number>; plans?:Days };
function play(e:SimulationEngine,from:number,until:number,r:Run) {
  for (let day=from;day<=until && !e.ended;day++) {
    e.advanceVirtual(DAY_MS);
    if (e.ended) break;
    const amount=r.gifts?.[day];
    if (amount) directPower(e,"funds-"+day,{operations:[{op:"gift",actor:"lead",key:"cny",quantity:amount}]});
    for (const key of r.plans?.[day] ?? []) {
      const id=key+"-"+day;
      directPower(e,id,supportPlan(key,e.nowMs,id));
    }
  }
  return storyView(e);
}
const fact=(s:StoryState,tag:string):NarrativeFact => {
  const found=s.facts.find(f=>f.tag===tag);
  assert.ok(found,"缺少经历 "+tag);
  return found;
};
const reasons=(s:StoryState,f:NarrativeFact) => f.causes.map(c=>s.facts[Number(c.id.slice(2))]!);
const heard=(s:StoryState,who:string) => knownBy(s,who,Number.MAX_SAFE_INTEGER).map(o=>o.tag);

test("当前危机存档恢复后连跑四周，前八日事实与完整排程不漂移",()=>{
  const e=town.start(19);
  e.advanceVirtual(8*DAY_MS);
  const initial=storyView(e), restored=forkSave(e,town.restore);
  assert.ok(crisisIds.every(id=>initial.definitions[id+"@2"]));
  rejectEdits(e.snapshot(),town.restore,{
    "删除现行规则":s=>{Reflect.deleteProperty(s.world.attributes["town.life"] as object,"crisisEdition");},
  },/危机定义版本/);
  advanceTogether(e,restored,28*DAY_MS);
  assert.deepEqual(storyView(restored).facts.slice(0,initial.facts.length),initial.facts);
});

test("正式证据只由实际经历产生，原始图、神权调整与撤回均无权替代",()=>{
  const e=town.start(19);
  for (const tag of ["campus-safe","friend-returned","study-help","budget-week-family","class-pact-held"]) {
    const raw={id:"outside",version:1,entry:"a",deadline:6,size:"small",nodes:{a:{kind:"objective",start:0,end:6,
      branches:[{on:"done",next:"completed",tag}]}}};
    rejectAtomic(e,()=>sendStoryInput(e,{op:"register",request:"outside",id:"outside",definition:raw}),/正式危机/);
  }
  e.advanceVirtual(6*DAY_MS);
  for(const id of crisisIds){
    rejectAtomic(e,()=>sendStoryInput(e,{op:"cancel",request:"skip",id}),/正式危机/);
    for(const op of ["chain.cancel","chain.revise"]){
      const action=op==="chain.cancel"?{op,target:id}:{op,target:id,node:"a",version:3,start:10,end:20};
      rejectAtomic(e,()=>directPower(e,"edit",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:1},action]}),/正式危机/);
    }
  }
});

test("模型只可提议辅导；非法副作用、过期请求和不完整分支都拒绝",()=>{
  const e=town.start(19);
  const planner=town.options.storyPlanner!, job={id:"test-story",created:e.nowMs};
  const node={id:"m",kind:"activity",use:"tutoring",offerAt:940,window:[970,1040],next:{done:"completed"}};
  const compile=(content:typeof node,at=e.nowMs)=>graphDefinition([content],planner,job,at);
  assert.throws(()=>compile(Object.assign({},node,{effect:"studies-steady"})),/未注册/);
  assert.throws(()=>compile(Object.assign({},node,{intervalDays:7})),/未知字段/);
  assert.throws(()=>compile(node,e.nowMs+DAY_MS),/过期/);
  const compiled=JSON.stringify(compile(node));
  assert.match(compiled,/proposal-activity-tutoring-done/);
  assert.doesNotMatch(compiled,/studies-steady|study-tutor-return/);

  const cfg=town.config.life, limit=storyView(e).limits;
  for (const item of authoredCrises) assert.equal(definition(item.definition,cfg,limit).version,2);
  const graph={id:"g",version:1,entry:"a",deadline:20,size:"small",nodes:{a:{kind:"objective",start:0,end:20,
    routes:[{on:"left",tag:"morning"},{on:"right",tag:"evening"}],branches:[{on:"left",tag:"a1",next:"completed"}]}}};
  assert.throws(()=>definition(graph,cfg,limit),/缺少分支/);
  graph.nodes.a.routes[1]!.tag="morning";
  assert.throws(()=>definition(graph,cfg,limit),/互异/);
});

const support:Run={gifts:{4:405},plans:{6:["reading"],7:["reading"],8:["budget"],12:["reading"],14:["reading"],21:["reading"]}};
function readingWeek(){
  const w=town.start(19);
  play(w,1,7,support);
  return w;
}

test("从首周共同阅读到独立追赶：证据需包含两次真实履约，个人财务仍保密",()=>{
  const e=readingWeek();
  const s=play(e,8,21,support);
  for (const [outcome,cause] of [["studies-steady","study-independent"],["budget-steady","budget-week-reserve"],["campus-safe","class-peer-held"]] as const){
    const settled=fact(s,outcome);
    assert.ok(reasons(s,settled).some(f=>f.tag===cause&&f.at<=settled.at));
  }
  assert.equal(townStats(e).teacherAt,null);
  assert.equal(townStats(e).tutorAt,null);
  assert.equal(s.archive["campus-crisis"]?.status,"completed");
  assert.equal(s.active["study-crisis"]?.status,"active");
  const sessions=reasons(s,fact(s,"peer-study-circle")).filter(f=>f.tag==="shared-notes");
  assert.equal(sessions.length,2);
  assert.notEqual(sessions[0]!.id,sessions[1]!.id);
  for (const session of sessions) {
    assert.deepEqual(new Set(session.actors),new Set(["lead","shiori"]));
    const started=reasons(s,session).find(f=>f.tag==="appointment-started");
    assert.ok(started && session.at-started.at>=22*MINUTE);
  }
  const changes=s.facts.find(f=>f.chain==="campus-crisis" && f.tag==="traits-settled")!;
  assert.ok(changes.actors.includes("shiori"));
  assert.ok(!changes.actors.includes("rina"));
  assert.ok(!heard(s,"shiori").includes("budget-week-reserve"));
  assert.ok(!heard(s,"lead").includes("chi-distance-private"));
});

test("同一张周六预约存档分叉：如约倾听或因公园关闭保持距离，均只尝试一次",()=>{
  const e=readingWeek(),loaded=forkSave(e,town.restore),closed=town.restore(e.snapshot());
  const pending=storyView(e).active["friendship-crisis"]!.slot;
  assert.ok(pending && pending.stage==="soft");
  assert.equal(pending.offer.intervalDays,undefined);
  assert.equal(new Date(pending.start).getUTCDay(),6);
  assert.ok(pending.start>e.nowMs);
  advanceTogether(e,loaded,pending.end-e.nowMs,DAY_MS);
  const s=storyView(e);
  assert.equal(fact(s,"park-invite-done").chain,"friendship-crisis");
  assert.equal((s.active["friendship-crisis"]??s.archive["friendship-crisis"])?.visits["park-invite"],1);
  assert.ok(fact(s,"friend-heard"));
  assert.ok(heard(s,"chinatsu").includes("friend-heard-chi"));
  assert.ok(!heard(s,"rina").includes("friend-heard-chi"));
  sendLifeInput(closed,{type:"environment",place:"park",closed:true});
  const diverted=play(closed,8,30,{...support,plans:{...support.plans,21:[]}});
  assert.equal(fact(diverted,"park-invite-blocked").chain,"friendship-crisis");
  assert.equal(diverted.archive["friendship-crisis"]?.visits["park-invite"],1);
  assert.ok(!diverted.facts.some(f=>f.chain==="friendship-crisis" && f.tag==="park-invite-done"));
  assert.ok(fact(diverted,"friend-distance-kept"));
  assert.equal(townStats(closed).friendTalks,0);
  assert.equal(diverted.archive["friendship-crisis"]?.status,"completed");
  assert.ok(!heard(diverted,"chinatsu").includes("friend-distance-kept"));
});

function repeated(kind:Support,days:number,gifts:Record<number,number>={}){
  const w=town.start(19), plans:Days={};
  for(let d=6;d<=12;d++) plans[d]=[kind];
  return play(w,1,days,{plans,gifts});
}

test("连续请求家庭周转只转一次，实际用餐与持续时间才是结案证据",()=>{
  const s=repeated("family",16);
  const transfer=fact(s,"family-help"), used=fact(s,"meal-after-call"), week=fact(s,"budget-week-family");
  assert.ok(reasons(s,transfer).some(f=>f.tag==="appointment-started"));
  assert.ok(used.at>transfer.at && week.at-transfer.at>=(calibration.durableBudgetDays-1)*DAY_MS);
  assert.ok(reasons(s,week).some(f=>f.id===used.id));
  assert.equal(s.archive["money-crisis"]?.status,"completed");
  assert.ok(s.active["campus-crisis"] && s.active["friendship-crisis"]);
  assert.equal(s.facts.filter(f=>f.tag==="family-help").length,1);
  assert.ok(!heard(s,"chinatsu").includes("family-help"));
  assert.ok(!heard(s,"shiori").includes("family-help"));
});

test("友谊恢复来自跨日的两次实际交谈，同学只知道自己参与的部分",()=>{
  const more=repeated("friend",15,{4:205});
  const meetings=reasons(more,fact(more,"friend-returned")).filter(p=>p.tag==="friend-heard");
  assert.equal(meetings.length,2);
  assert.notEqual(Math.floor(meetings[0]!.at/DAY_MS),Math.floor(meetings[1]!.at/DAY_MS));
  assert.ok(fact(more,"after-talk-friend-returned"));
  assert.ok(heard(more,"chinatsu").includes("friend-returned-chi"));
  assert.ok(!heard(more,"shiori").includes("friend-returned-chi"));
});

for(const [seed,expected] of [[83,"class-pact-held"],[20261206,"class-roster-held"]] as const)
  test("同一老师建议分流为真实分工或名册支持："+expected,()=>{
    const e=town.start(seed);
    for (let day=1;day<=19;day++) {
      if(expected==="class-roster-held"&&day===10){
        e.advanceVirtual(22*60*MINUTE+14*MINUTE);
        assert.equal(storyView(e).active["campus-crisis"]?.slot?.stage,"actual");
        sendLifeInput(e,{type:"environment",place:"classroom",closed:true});
        e.advanceVirtual(MINUTE);
        sendLifeInput(e,{type:"environment",place:"classroom",closed:false});
        e.advanceVirtual(105*MINUTE);
      }else e.advanceVirtual(DAY_MS);
      if (day===4) directPower(e,"funds-4",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:205}]});
      if (day>=6 && day<=11 && townStats(e).teacherAt===null) {
        const id="teacher-"+day;
        directPower(e,id,supportPlan("teacher",e.nowMs,id));
      }
    }
    const s=storyView(forkSave(e,town.restore)), agreement=s.facts.find(f=>f.tag==="work-split-signed");
    const stable=fact(s,expected), classEvidence=reasons(s,stable)[0]!;
    assert.equal(classEvidence.place,"classroom");
    const support=reasons(s,classEvidence)[0]!;
    assert.ok(support.at<classEvidence.at && classEvidence.at<=stable.at);
    const changes=s.facts.find(f=>f.chain==="campus-crisis" && f.tag==="traits-settled")!;
    if (expected==="class-pact-held") {
      assert.equal(agreement?.id,support.id);
      assert.equal(agreement?.place,"classroom");
      const start=reasons(s,agreement!).find(f=>f.tag==="appointment-started");
      assert.ok(start && agreement!.at-start.at>=18*MINUTE);
      assert.ok(changes.actors.includes("rina"));
      assert.ok(heard(s,"rina").includes("work-split-rina"));
      assert.ok(!heard(s,"lead").includes("work-split-rina"));
      assert.ok(reasons(s,changes).some(f=>f.id===agreement!.id));
    } else {
      assert.equal(support.tag,"teacher-listened");
      assert.equal(agreement,undefined);
      assert.ok(!changes.actors.includes("rina"));
    }
});
