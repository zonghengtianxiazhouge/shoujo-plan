import assert from "node:assert/strict";
import { test } from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { castIds } from "../src/content/town/cast.ts";
import { evaluateLived } from "../src/interaction/appraisal.ts";
import { interactionView } from "../src/interaction/state.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import { MINUTE } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { writeManualSave, readManualSave } from "../src/storage/schemas.ts";
import { mindKey } from "../src/r3/cognition.ts";
import { decodeCandidate, submitCognitive, ticket } from "../src/r3/runtime.ts";
import { mechanisms } from "../src/r3/types.ts";
import type { Mind } from "../src/r3/types.ts";

const B=officialTown({r3:mechanisms}), A=officialTown();
const read=(e:SimulationEngine)=>({nowMs:e.nowMs,getAttribute:(id:string)=>e.attribute(id)});
const mind=(e:SimulationEngine,id:string)=>e.attribute(mindKey(id)) as Mind;
const notes=(e:SimulationEngine,id:string)=>e.historyTail(e.historySize).filter(r=>r.id===id);
const without=(key:string)=>officialTown({r3:mechanisms.filter(k=>k!==key)});

test("正式版与实验版档案分开；R3 可在同一虚拟时间存读档、继续、重放",()=>{
  const e=B.start(19,true);
  e.advanceVirtual(DAY_MS+126*MINUTE);
  const save=readManualSave(writeManualSave(e.snapshot()));
  assert.throws(()=>A.restore(save),/存档|规则集/);
  assert.throws(()=>B.restore(A.start(19,true).snapshot()),/存档|规则集/);
  const clone=B.restore(save);
  assert.deepEqual(clone.snapshot(),e.snapshot());
  clone.setPaused(true);
  clone.advanceOnline(600_000);
  assert.equal(clone.nowMs,e.nowMs);
  clone.setPaused(false);
  e.advanceVirtual(9*60*MINUTE);
  for(let j=0;j<9;j++)clone.advanceVirtual(60*MINUTE);
  assert.deepEqual(clone.snapshot(),e.snapshot());
});

test("认识故友、感到孤独和选择做别的事可以同时发生；观察不能泄漏其他人的私事",()=>{
  const e=B.start(83);
  e.advanceVirtual(DAY_MS);
  const a=mind(e,"lead"), b=mind(e,"chinatsu"), c=mind(e,"shiori");
  assert.ok(Object.values(a.concerns).some(o=>o.tag==="chi-distance-mio"));
  assert.ok(Object.values(b.concerns).some(o=>o.tag==="chi-distance-private"));
  assert.ok(Object.values(c.concerns).every(o=>o.tag!=="chi-distance-private"&&o.tag!=="chi-distance-mio"));
  const events=notes(e,"r3.appraisal");
  assert.ok(events.length>0);
  assert.equal(new Set(events.map(r=>JSON.stringify(r.payload))).size,events.length);
  for(const row of events){
    const p=row.payload as {actor:string;evidence:string};
    assert.ok(storyView(e).observations.some(o=>o.id===p.evidence&&o.observer===p.actor));
  }
  assert.ok(new Set(Object.values(a.intentions).map(i=>i.motive)).size>=3);
  assert.ok(notes(e,"life.action").some(r=>r.atMs>=e.nowMs-DAY_MS &&
    (r.payload as {actor:string;phase:string;action:string}).actor==="lead"&&
    (r.payload as {phase:string}).phase==="complete"));
  const d=without("attention").start(83);d.advanceVirtual(DAY_MS);
  assert.equal(mind(d,"lead").focus,null);
  assert.deepEqual(mind(d,"lead").concerns,{});
});

test("正式四人三天的自主社交既有同意和完成，也有拒绝；对方不共享同一份评价",()=>{
  const e=B.start(19);
  e.advanceVirtual(3*DAY_MS);
  const story=storyView(e);
  const successes=story.facts.filter(f=>f.tag==="r3-social-completed"), declines=story.facts.filter(f=>f.tag==="r3-invite-declined");
  assert.ok(successes.length>0 && declines.length>0);
  for(const f of successes){
    assert.equal(f.actors.length,2);
    assert.ok(f.actors.every(id=>notes(e,"life.action").some(r=>{
      const x=r.payload as {actor:string;phase:string;origin?:string};
      return x.origin===f.chain&&x.actor===id&&x.phase==="complete";
    })));
  }
  const initiators=new Set(notes(e,"r3.offer").map(r=>(r.payload as {actor:string}).actor));
  assert.ok(initiators.size>=2&&[...initiators].some(actor=>actor!=="lead"));
  const varied=successes.some(f=>{
    const [a,b]=f.actors;
    return mind(e,a!).relations[b!]?.trust!==mind(e,b!).relations[a!]?.trust;
  });
  assert.ok(varied);
  assert.equal(Object.keys(interactionView(e).turns).length,0);
});

test("关掉技能后依旧会做饭，但没有技能经验和授权候选；实际取得效果才记一次成功",()=>{
  const e=B.start(83), d=without("skills").start(83);
  e.advanceVirtual(3*DAY_MS);d.advanceVirtual(3*DAY_MS);
  const advanced=mind(e,"lead").skills["cook-from-pantry"];
  assert.ok(advanced&&advanced.successes>0);
  assert.equal(mind(d,"lead").skills["cook-from-pantry"],undefined);
  const skillFacts=notes(e,"r3.skill").map(r=>r.payload as {actor:string;id:string;evidence:string;phase:string})
    .filter(r=>r.actor==="lead"&&r.id==="cook-from-pantry"&&r.phase==="success");
  assert.equal(new Set(skillFacts.map(f=>f.evidence)).size,skillFacts.length);
  const linked=notes(e,"life.action").map(r=>r.payload as {actor:string;intention?:string;serial:number;action:string;phase:string});
  assert.ok(skillFacts.every(k=>linked.some(f=>f.actor==="lead"&&f.phase==="complete"&&f.action==="eat-home"&&
    k.evidence==="activity-lead-"+f.serial && linked.some(c=>c.intention===f.intention&&c.actor==="lead"&&c.action==="cook"&&c.phase==="complete"))));
  assert.ok(notes(e,"life.decision").some(r=>JSON.stringify(r.payload).includes("r3-skill:cook-from-pantry")));
  assert.equal(notes(d,"life.decision").some(r=>JSON.stringify(r.payload).includes("r3-skill:")),false);
});

test("相同事实的评价仅随人物原有价值取向而变，不需要随机",()=>{
  const e=B.start(83);
  const event={event:"study-feedback",timeline:"fixture",at:e.nowMs};
  const value=castIds.map(actor=>{
    const actorDef=B.config.life.actors[actor]!, t=actorDef.traits;
    return evaluateLived({...event,actor},{magnitude:50,valence:-1},{
      sensitive:t.approval??48,selfReliant:t.resolve??50,goalRelevance:((t.responsible??50)-50)*.26,
    }).importance;
  });
  assert.equal(new Set(value).size,4);
});

test("已建立的学习预期只能引用本人真实完成的动作",()=>{
  const e=B.start(19);
  e.advanceVirtual(3*DAY_MS);
  const snapshot=e.snapshot();
  const actor=castIds.find(id=>mind(e,id).study.independent);
  assert.ok(actor);
  const state=snapshot.world.attributes[mindKey(actor)] as Mind;
  assert.ok(state.study.independent);
  state.study.independent.serial+=100_000;
  assert.throws(()=>B.restore(snapshot),/学习经验缺少本人的实际完成记录/);
});

test("离线推进没有产生玩家对白；新会话才核对当下意愿",async()=>{
  const e=B.start(19,true);
  let pending:ReturnType<typeof interactionView>["intents"]["lead"]|undefined;
  for(let j=0;j<24&&!pending;j++){e.advanceVirtual(60*MINUTE);pending=interactionView(e).intents.lead;}
  assert.ok(pending,"这个种子至少出现一次待分享");
  assert.equal(Object.keys(interactionView(e).turns).length,0);
  const save=B.restore(e.snapshot());
  save.advanceVirtual(48*60*MINUTE);
  assert.equal(Object.keys(interactionView(save).turns).length,0);
  const fresh=mind(save,"lead"), old=mind(e,"lead");
  assert.ok(Object.values(fresh.intentions).some(i=>i.target==="player"&&i.created>old.at!) ||
    Object.values(fresh.intentions).every(i=>i.target!=="player"||i.stage==="expired"||i.stage==="abandoned"));
  const session=bindMioSession(e,B);
  try{await session.drain();assert.ok(Object.values(interactionView(e).turns).every(t=>t.input===null));}finally{session.close();}
});

test("过期、走神、其他角色的证据和非法认知不会直接变成动作",()=>{
  const e=B.start(19);
  e.advanceVirtual(60*MINUTE);
  const t=ticket(read(e),"lead");
  assert.ok(t);
  const candidate={ref:t.evidence[0]!.ref,motive:"defer",strength:"moderate",reason:"先考虑要不要再靠近。"} as const;
  assert.throws(()=>decodeCandidate({...candidate,code:"unsupported"}),/契约/);
  submitCognitive(e,t,{...candidate,ref:"o-12"});
  assert.equal(mind(e,"lead").model,null);
  const valid=B.restore(e.snapshot());
  submitCognitive(valid,t,candidate);
  assert.ok(mind(valid,"lead").model);
  assert.equal(valid.nowMs,e.nowMs);
  assert.equal(notes(valid,"life.action").length,notes(e,"life.action").length);
  e.advanceVirtual(40*MINUTE);
  submitCognitive(e,t,candidate);
  assert.equal(mind(e,"lead").model,null);
  assert.ok(notes(e,"r3.model").every(r=>(r.payload as {status:string}).status==="obsolete"));
});

test("约了没完成，不计实际相处收益；双方都完成的方向记录才是真的接触",()=>{
  const e=B.start(19);
  e.advanceVirtual(7*DAY_MS);
  const s=storyView(e);
  const blocked=s.facts.filter(f=>f.tag==="r3-social-blocked" || f.tag==="r3-social-expired");
  assert.ok(blocked.length>0);
  for(const f of blocked)assert.ok(notes(e,"r3.relationship").every(r=>{
    const x=r.payload as {chain:string;completed:boolean};return x.chain!==f.chain||!x.completed;
  }));
});
