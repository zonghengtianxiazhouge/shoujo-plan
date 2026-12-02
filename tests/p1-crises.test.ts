import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { officialTown } from "../src/app/town-session.ts";
import { authoredCrises, crisisIds } from "../src/content/town/crises.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import type { Support } from "../src/content/town/interventions.ts";
import { calibration, townEnding, townStart, townStats } from "../src/content/town/simulation.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { directPower } from "../src/divine/runtime.ts";
import { graphDefinition } from "../src/interaction/story-graph.ts";
import { MINUTE } from "../src/life/types.ts";
import { knownBy } from "../src/story/ledger.ts";
import { sendStoryInput, STORY, storyView } from "../src/story/runtime.ts";
import { definition } from "../src/story/schema.ts";
import type { NarrativeFact, StoryState } from "../src/story/types.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

const town = officialTown();
type Days = Record<number,Support[]>;
type Run = { gifts?:Record<number,number>; plans?:Days; closedPark?:boolean };
function play(e:SimulationEngine,from:number,until:number,r:Run) {
  for (let day=from;day<=until && !e.ended;day++) {
    e.advanceVirtual(DAY_MS);
    if (e.ended) break;
    if (day===2 && r.closedPark) directPower(e,"quiet-park",{operations:[{op:"environment",place:"park",closed:true}]});
    const amount=r.gifts?.[day];
    if (amount) directPower(e,"funds-"+day,{operations:[{op:"resource",actor:"lead",key:"cny",delta:amount}]});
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
const full:Run={gifts:{4:205,29:100},plans:{6:["teacher","family"],8:["lesson"],9:["reading"],10:["friend"],
  14:["reading"],17:["lesson"],19:["friend"],22:["teacher"],27:["reading"]}};

test("真实的旧正式档只恢复已有证据与时钟，继续走原先的 V1 危机",()=>{
  const compressed=readFileSync(new URL("./fixtures/p1-town-ed24c20-day8.save.gz.b64",import.meta.url),"utf8");
  const source=gunzipSync(Buffer.from(compressed,"base64"));
  assert.equal(createHash("sha256").update(source).digest("hex"),"fdc136d0bcf69f1e16d3209b73aef50e10da6abb305e5ee38bc424783decf878");
  const saved=readManualSave(source.toString()), e=town.restore(saved);
  const original=saved.world.attributes[STORY] as StoryState;
  assert.deepEqual(e.snapshot().journal,saved.journal);
  assert.deepEqual(e.snapshot().world.events,saved.world.events);
  assert.deepEqual(storyView(e),original);
  assert.ok(crisisIds.every(id=>original.active[id]?.version===1 && original.definitions[id+"@1"]?.entry==="situation"));
  const before=townStats(e);
  assert.equal(before.crisisEdition,undefined);
  e.advanceVirtual(28*DAY_MS);
  const s=storyView(e);
  assert.equal(townEnding(e)?.kind,"bad");
  assert.equal(townStats(e).reviewed,24);
  assert.deepEqual(s.facts.slice(0,original.facts.length),original.facts);
  assert.ok(!s.facts.some(f=>["campus-repeated","study-outline","budget-list-short"].includes(f.tag)));
  assert.ok(crisisIds.every(id=>!s.definitions[id+"@2"]));
});

test("日结故事可以建议行动，模型与原始图均不能冒充正式证据或替危机结案",()=>{
  const e=town.start(19), before=e.snapshot();
  for (const tag of ["campus-safe","friend-returned","study-help","budget-week-family","class-pact-held"]) {
    const raw={id:"outside",version:1,entry:"a",deadline:6,size:"small",nodes:{a:{kind:"objective",start:0,end:6,
      branches:[{on:"done",next:"completed",tag}]}}};
    assert.throws(()=>sendStoryInput(e,{op:"register",request:"outside",id:"outside",definition:raw}),/正式危机/);
  }
  for (const id of crisisIds) assert.throws(()=>sendStoryInput(e,{op:"cancel",request:"skip",id}),/正式危机/);
  assert.deepEqual(e.snapshot(),before);
  const planner=town.options.storyPlanner!, job={id:"test-story",created:e.nowMs};
  const node={id:"m",kind:"activity",use:"tutoring",offerAt:940,window:[970,1040],next:{done:"completed"}};
  assert.throws(()=>graphDefinition([{...node,effect:"studies-steady"}],planner,job,e.nowMs),/未注册/);
  assert.throws(()=>graphDefinition([{...node,intervalDays:7}],planner,job,e.nowMs),/未知字段/);
  assert.throws(()=>graphDefinition([node],planner,job,e.nowMs+DAY_MS),/过期/);
  const compiled=JSON.stringify(graphDefinition([node],planner,job,e.nowMs));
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

test("读书陪伴可以走到 GOOD，错过答疑也能自己追上；两次共读各有履约和亲历记录",()=>{
  const e=town.start(19);
  const s=play(e,1,50,{gifts:{4:405,29:100},plans:{6:["reading"],7:["reading"],8:["budget"],12:["reading"],14:["reading"],21:["reading"]}});
  assert.equal(townStats(e).teacherAt,null);
  assert.equal(townStats(e).tutorAt,null);
  assert.equal(townEnding(e)?.kind,"good");
  assert.ok(crisisIds.every(id=>s.archive[id]?.status==="completed"));
  assert.equal(fact(s,"desk-hour-blocked").chain,"study-crisis");
  assert.ok(reasons(s,fact(s,"behind-budget-steady")).some(f=>f.tag==="budget-steady"));
  assert.ok(reasons(s,fact(s,"studies-steady")).some(f=>f.tag==="study-independent"));
  assert.ok(reasons(s,fact(s,"budget-steady")).some(f=>f.tag==="budget-week-reserve"));
  assert.ok(reasons(s,fact(s,"campus-safe")).some(f=>f.tag==="class-peer-held"));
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

test("较晚才有的周六见面只约这一次，存读档保留双方决定；关园后还能保持距离",()=>{
  const e=town.start(19);
  play(e,1,19,full);
  const pending=storyView(e).active["friendship-crisis"]!.slot;
  assert.ok(pending && pending.stage==="soft");
  assert.equal(pending.offer.intervalDays,undefined);
  assert.equal(new Date(pending.start).getUTCDay(),6);
  assert.ok(pending.start>townStart.startMs+14*DAY_MS);
  const file=writeManualSave(e.snapshot());
  const loaded=town.restore(readManualSave(file));
  for (const world of [e,loaded]) world.advanceVirtual(3*DAY_MS);
  assert.deepEqual(loaded.snapshot(),e.snapshot());
  const s=storyView(e);
  assert.equal(fact(s,"park-invite-done").chain,"friendship-crisis");
  assert.equal(s.archive["friendship-crisis"]?.visits["park-invite"],1);
  assert.ok(fact(s,"study-tutor-return"));
  assert.ok(heard(s,"chinatsu").includes("friend-heard-chi"));
  assert.ok(!heard(s,"rina").includes("friend-heard-chi"));

  const closed=town.restore(readManualSave(file));
  directPower(closed,"closed-after-consent",{operations:[{op:"environment",place:"park",closed:true}]});
  const diverted=play(closed,20,45,full);
  assert.equal(fact(diverted,"park-invite-blocked").chain,"friendship-crisis");
  assert.equal(diverted.archive["friendship-crisis"]?.visits["park-invite"],1);
  assert.ok(!diverted.facts.some(f=>f.chain==="friendship-crisis" && f.tag==="park-invite-done"));
  assert.ok(fact(diverted,"friend-distance-kept"));
  assert.equal(townStats(closed).friendTalks,0);
  assert.equal(townEnding(closed)?.kind,"good");
  assert.ok(!heard(diverted,"chinatsu").includes("friend-distance-kept"));
});

test("家庭周转要经过真实伙食，连续主动相约也只改变参与人的友谊",()=>{
  const family=town.start(19), familyOffers:Days={};
  for (let day=6;day<=12;day++) familyOffers[day]=["family"];
  const s=play(family,1,16,{plans:familyOffers});
  const transfer=fact(s,"family-help"), used=fact(s,"meal-after-call"), week=fact(s,"budget-week-family");
  assert.ok(reasons(s,transfer).some(f=>f.tag==="appointment-started"));
  assert.ok(used.at>transfer.at && week.at-transfer.at>=(calibration.durableBudgetDays-1)*DAY_MS);
  assert.ok(reasons(s,week).some(f=>f.id===used.id));
  assert.equal(s.archive["money-crisis"]?.status,"completed");
  assert.ok(s.active["campus-crisis"] && s.active["friendship-crisis"]);
  assert.equal(s.facts.filter(f=>f.tag==="family-help").length,1);
  assert.ok(!heard(s,"chinatsu").includes("family-help"));

  const f=town.start(19), visits:Days={};
  for (let day=6;day<=12;day++) visits[day]=["friend"];
  const more=play(f,1,15,{gifts:{4:205},plans:visits});
  const meetings=reasons(more,fact(more,"friend-returned")).filter(p=>p.tag==="friend-heard");
  assert.equal(meetings.length,2);
  assert.notEqual(Math.floor(meetings[0]!.at/DAY_MS),Math.floor(meetings[1]!.at/DAY_MS));
  assert.ok(fact(more,"after-talk-friend-returned"));
  assert.ok(heard(more,"chinatsu").includes("friend-returned-chi"));
  assert.ok(!heard(more,"shiori").includes("friend-returned-chi"));
});


test("同一次听老师建议、实际留在教室分工和只靠名册支持能走出不同的校园结果",()=>{
  for (const [seed,expected] of [[83,"class-pact-held"],[20261206,"class-roster-held"]] as const) {
    const e=town.start(seed);
    for (let day=1;day<=19;day++) {
      e.advanceVirtual(DAY_MS);
      if (day===4) directPower(e,"funds-4",{operations:[{op:"resource",actor:"lead",key:"cny",delta:205}]});
      if (day>=6 && day<=11 && townStats(e).teacherAt===null) {
        const id="teacher-"+day;
        directPower(e,id,supportPlan("teacher",e.nowMs,id));
      }
    }
    const s=storyView(e), agreement=s.facts.find(f=>f.tag==="work-split-signed");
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
  }
});
