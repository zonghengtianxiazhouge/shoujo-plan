import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { json } from "../../src/core/json.ts";
import { memorySources } from "../../src/interaction/memory-sources.ts";
import { interactionView } from "../../src/interaction/state.ts";
import { sendLifeInput } from "../../src/life/runtime.ts";
import { HOUR,MINUTE } from "../../src/life/types.ts";
import type { Fact } from "../../src/life/types.ts";
import { socialTags } from "../../src/r3/local-social.ts";
import { factTitle } from "../../src/player/town-evidence.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { applyStoryInput,sendStoryInput,storyView,STORY } from "../../src/story/runtime.ts";
import { parkScene,rebookingScene,revisionScene,townFixture } from "../fixtures/r3-social-scene.ts";

const events=(e:SimulationEngine,id:string)=>e.historyBetween(0,e.nowMs,new Set([id]));
function recordRebooking(label:string,runs:Record<string,SimulationEngine>){
  const dir=process.env.SHOUJO_R3_REBOOKING_EVIDENCE;
  if(dir)writeFileSync(join(dir,label+".json"),JSON.stringify({source:"controlled program scene",networkModelRequests:0,
    snapshots:Object.fromEntries(Object.entries(runs).map(([name,engine])=>[name,engine.snapshot()]))},null,2)+"\n",{flag:"wx"});
}

type Town=ReturnType<typeof townFixture>;
const reopen=(town:Town,e:SimulationEngine)=>town.restore(readManualSave(writeManualSave(e.snapshot())));
const audience=(s:ReturnType<typeof storyView>,id:string)=>s.observations.filter(o=>o.fact===id).map(o=>o.observer).sort();
const actions=(e:SimulationEngine)=>events(e,"life.action").map(row=>row.payload as Fact);
const tags=(e:SimulationEngine,id:string)=>storyView(e).facts.filter(f=>f.chain===id).map(f=>f.tag);
function rejectProxy(t:Town,e:SimulationEngine,id:string,proxy:string){
  const snap=e.snapshot(),s=storyView(e);
  s.facts.find(f=>f.id===id)!.actors=[proxy];
  snap.world.attributes[STORY]=json(s);
  assert.throws(()=>t.restore(readManualSave(writeManualSave(snap))),/独立收听、同意或安排/);
}
function sequence(...orders:number[]){
  for(let i=1;i<orders.length;i++)assert.ok(orders[i-1]!<orders[i]!);
}
test("七天自然共同生活：双向关系只跟在双方实际完成之后，旁人不入账",()=>{
  const town=townFixture(),e=town.start(19),pair=["chinatsu","shiori"];
  e.advanceVirtual(7*24*HOUR);
  const s=storyView(e);
  const done=s.facts.find(f=>f.tag===socialTags.done&&pair.every(actor=>f.actors.includes(actor)))!;
  const find=(tag:string)=>s.facts.find(f=>f.chain===done.chain&&f.tag===tag)!;
  const heard=find(socialTags.heard),yes=find(socialTags.yes),booking=find(socialTags.arranged);
  assert.deepEqual([heard.actors,yes.actors],[["chinatsu"],["shiori"]]);
  sequence(heard.order,yes.order,booking.order,find("appointment-started").order,done.order);
  const both=actions(e).filter(a=>a.origin===done.chain&&a.action==="r3-chat"&&a.phase==="complete");
  assert.deepEqual(both.map(a=>a.actor).sort(),pair);
  for(const f of [heard,yes,booking,done])assert.deepEqual(audience(s,f.id),pair);
  for(const actor of ["lead","rina"])assert.ok(!interactionView(e).memories[actor]!.some(m=>m.at===heard.at&&m.text.includes("当面提到一起活动")));
  const records=events(e,"r3.social-direction").map(row=>row.payload as {from:string;to:string;delta:number;completion:string})
    .filter(row=>row.completion===done.id);
  assert.deepEqual(records.map(r=>[r.from,r.to]),[pair,[...pair].reverse()]);
  assert.notEqual(records[0]!.delta,records[1]!.delta);
  const failures=new Set(s.facts.filter(f=>f.tag===socialTags.blocked).map(f=>f.id));
  assert.ok(failures.size>0);
  for(const f of s.facts.filter(f=>f.tag===socialTags.lived))assert.ok(f.causes.every(c=>!failures.has(c.id)));
  assert.deepEqual(reopen(town,e).snapshot(),e.snapshot());
});

test("等待答复：不占用，不允许两种代取消，重开后自然过期",()=>{
  const t=townFixture();
  t.registry.registerBehavior({id:"test.separate-input",run(ctx,raw){applyStoryInput(t.config.life,ctx,raw,undefined,()=>{});}});
  const e=t.start(19);
  e.advanceVirtual(18*HOUR+48*MINUTE); // natural first attempt after class; the guest is not free to answer
  const s=storyView(e),id=s.facts.find(f=>f.tag===socialTags.heard)!.chain!;
  assert.deepEqual([s.active[id]?.slot,s.active[id]?.node],[null,"invite"]);
  assert.ok(!tags(e,id).includes(socialTags.yes));
  const packet={op:"cancel",request:"cancel-by-proxy",id},before=e.snapshot();
  for(const cancel of [()=>sendStoryInput(e,packet),()=>e.runBehavior("test.separate-input",packet)]){
    assert.throws(cancel,/本人邀约由各自的生活选择办理/);
    assert.deepEqual(e.snapshot(),before);
  }
  const copy=reopen(t,e);
  copy.advanceVirtual(12*MINUTE);
  assert.equal(storyView(copy).archive[id]?.status,"expired");
  for(const absent of [socialTags.yes,socialTags.no,socialTags.arranged])assert.ok(!tags(copy,id).includes(absent));
  assert.ok(!storyView(copy).observations.some(o=>o.chain===id&&o.tag===socialTags.expired));
});

for(const outcome of ["refuse","closed","withdraw"] as const)test("未完成不增加关系："+outcome,()=>{
  const {t,start}=parkScene(),e=start(outcome==="refuse"?"refuse":"accept"),s=storyView(e);
  const id=s.facts.find(f=>f.tag===socialTags.heard)!.chain!;
  if(outcome==="refuse"){
    const no=s.facts.find(f=>f.chain===id&&f.tag===socialTags.no)!;
    assert.deepEqual(no.actors,["rina"]);
    assert.deepEqual(audience(s,no.id),["chinatsu","rina"]);
    assert.ok(!tags(e,id).includes(socialTags.arranged));
  }else{
    const yes=s.facts.find(f=>f.chain===id&&f.tag===socialTags.yes)!;
    assert.ok(yes&&s.active[id]?.slot);
    assert.deepEqual(reopen(t,e).snapshot(),e.snapshot());
    rejectProxy(t,e,yes.id,"chinatsu");
    if(outcome==="closed"){
      sendLifeInput(e,{type:"environment",place:"park",closed:true});
      e.advanceVirtual(45*MINUTE);
      assert.equal(storyView(e).archive[id]?.status,"failed");
      assert.ok(tags(e,id).includes(socialTags.blocked)&&!tags(e,id).includes(socialTags.no));
    }else{
      e.runBehavior("test.leave-before-meeting",null);e.advanceVirtual(0);
      const current=storyView(e),left=current.facts.find(f=>f.chain===id&&f.tag===socialTags.withdrawn)!;
      assert.deepEqual([left.actors,audience(current,left.id)],[["rina"],["rina"]]);
      assert.ok(tags(e,id).includes(socialTags.arranged));
      assert.equal(current.archive[id]?.status,"canceled");
      const later=reopen(t,e);later.advanceVirtual(HOUR);
      assert.equal(storyView(later).archive[id]?.status,"canceled");
      assert.ok(!actions(later).some(f=>f.origin===id&&f.action==="r3-chat"));
    }
  }
  assert.ok(!tags(e,id).includes(socialTags.done));
  assert.deepEqual(events(e,"r3.social-direction"),[]);
});

test("改期要另有双方许可；新时段仍需双方赶到",()=>{
  const {t,e,old,next,prior,proposal}=revisionScene("accept");
  const s=storyView(e), agreement=s.facts.find(f=>f.chain===old&&f.tag===socialTags.revisionYes)!;
  const updated=s.facts.find(f=>f.chain===next&&f.tag===socialTags.revised)!;
  assert.deepEqual([proposal.actors,agreement.actors],[["chinatsu"],["rina"]]);
  sequence(proposal.order,agreement.order,updated.order);
  for(const f of [proposal,agreement,updated])assert.deepEqual(audience(s,f.id),["chinatsu","rina"]);
  assert.deepEqual([s.archive[old]?.status,s.active[old]],["canceled",undefined]);
  const slot=s.active[next]!.slot!;
  assert.ok(slot.start>prior!.end);
  assert.deepEqual([slot.place,slot.commitment],["park",updated.id]);
  const foreign={...s.definitions[next+"@1"]!,id:"foreign-candidate"};
  assert.throws(()=>sendStoryInput(e,{op:"register",request:"attempt-foreign-revision-fact",id:"foreign-candidate",definition:json(foreign)}),
    /本人邀约事实只能由各自的生活选择生成/u);
  assert.throws(()=>sendStoryInput(e,{op:"replace",request:"late-replace-original",id:"foreign-candidate",replaces:[old],definition:json(foreign)}),
    /本人邀约由各自的生活选择办理/u);
  rejectProxy(t,e,agreement.id,proposal.actors[0]!);
  const control=reopen(t,e),waiting=reopen(t,e);
  assert.deepEqual(control.snapshot(),e.snapshot());
  waiting.runBehavior("test.wait-at-venue",next);
  for(const sim of [control,waiting])sim.advanceVirtual(70*MINUTE);
  const failed=storyView(control).archive[next]!;
  assert.equal(failed.status,"failed");
  assert.ok(failed.decision.reasons.includes("travel:chinatsu"));
  for(const id of [old,next])assert.ok(!tags(control,id).includes(socialTags.done));
  const actual=actions(waiting).filter(a=>a.origin===old||a.origin===next);
  assert.ok(actual.every(a=>a.origin===next));
  assert.deepEqual(actual.filter(a=>a.phase==="complete").map(a=>a.actor).sort(),["chinatsu","rina"]);
});

for(const result of ["decline","blocked","late"] as const)test("改约未成不能提前换票："+result,()=>{
  const {t,e,old,next,prior}=revisionScene(result==="decline"?"decline":"busy");
  assert.deepEqual(storyView(e).active[old]?.slot,prior);
  const sim=reopen(t,e);
  if(result==="decline")assert.ok(tags(sim,old).includes(socialTags.revisionNo));
  else{
    if(result==="late")sim.advanceVirtual(40*MINUTE);
    else sendLifeInput(sim,{type:"environment",place:"park",closed:true});
    sim.runBehavior("test.ready-to-answer",result==="late"?null:"street");sim.advanceVirtual(0);
    assert.equal(tags(sim,old).includes(socialTags.revisionYes),result==="blocked");
    if(result==="blocked"){
      assert.ok(tags(sim,old).includes(socialTags.revisionFailed));
      assert.deepEqual(storyView(sim).active[old]?.slot,prior);
      assert.deepEqual(reopen(t,sim).snapshot(),sim.snapshot());
    }
  }
  assert.equal(storyView(sim).active[next],undefined);
});

test("换地点的展示与本人实际收到的通知一致",()=>{
  const {e,old,next}=revisionScene("accept-river");
  const s=storyView(e), changed=s.facts.find(f=>f.chain===next&&f.tag===socialTags.revised)!;
  assert.deepEqual([s.archive[old]?.status,s.active[next]?.slot?.place],["canceled","river"]);
  assert.match(factTitle(changed)??"",/藤原千夏和水野莉奈改约.*公园.*→.*河岸/);
  e.runBehavior("test.read-current-commitments",null);
  const notes=events(e,"test.commitment-views").at(-1)!.payload as [string,{key:string;place:string}[]][];
  for(const [actor,commitments] of notes){
    const active=commitments.filter(c=>c.key===next||c.key===old);
    assert.deepEqual(active.map(c=>[c.key,c.place]),["chinatsu","rina"].includes(actor)?[[next,"河岸步道"]]:[]);
  }
});

const replacement=(e:SimulationEngine)=>events(e,"r3.social-offer")
  .map(n=>n.payload as {id:string;afterHearingWithdrawal?:string}).find(row=>row.afterHearingWithdrawal);

test("换人重新邀约：原同伴不继承新安排，新同伴也不能看到原约",()=>{
  const {t,e,old,booking}=rebookingScene(true),pending=storyView(e);
  const withdrawn=pending.facts.find(f=>f.chain===old&&f.tag===socialTags.withdrawn)!;
  const choice=replacement(e)!,fresh=choice.id;
  const sent=pending.facts.find(f=>f.chain===fresh&&f.tag===socialTags.heard)!;
  assert.deepEqual([pending.archive[old]?.status,pending.archive[old]?.slot,pending.active[fresh]?.slot],["canceled",null,null]);
  assert.notEqual(fresh,old+"-v2");
  assert.ok(pending.observations.some(o=>o.id===choice.afterHearingWithdrawal&&o.fact===withdrawn.id&&o.observer==="chinatsu"));
  assert.deepEqual(audience(pending,withdrawn.id),["chinatsu","rina"]);
  assert.deepEqual(audience(pending,sent.id),["chinatsu","shiori"]);
  assert.ok(!JSON.stringify(sent).includes(old));
  const restored=reopen(t,e);
  assert.deepEqual(restored.snapshot(),e.snapshot());
  restored.runBehavior("test.rebooking-answer","accept");
  restored.advanceVirtual(0);
  const accepted=storyView(restored), yes=accepted.facts.find(f=>f.chain===fresh&&f.tag===socialTags.yes)!;
  const newBooking=accepted.facts.find(f=>f.chain===fresh&&f.tag===socialTags.arranged)!;
  sequence(withdrawn.order,sent.order,yes.order,newBooking.order);
  assert.deepEqual(yes.actors,["shiori"]);
  assert.equal((yes.data as {offer:string}).offer,sent.id);
  const slot=accepted.active[fresh]!.slot!;
  assert.deepEqual([slot.commitment,slot.actors],[newBooking.id,["chinatsu","shiori"]]);
  assert.deepEqual(audience(accepted,newBooking.id),slot.actors);
  assert.equal(accepted.facts.find(f=>f.id===booking.id)?.tag,socialTags.arranged);
  for(const [actor,id] of [["shiori",old],["rina",fresh]])
    assert.ok(!accepted.observations.some(o=>o.observer===actor&&o.chain===id));
  restored.runBehavior("test.read-current-commitments",null);
  const views=events(restored,"test.commitment-views").at(-1)!.payload as [string,{key:string}[]][];
  assert.deepEqual(views.map(([a,c])=>[a,c.map(v=>v.key)]),
    [["chinatsu",[fresh]],["rina",[]],["lead",[]],["shiori",[fresh]]]);
  const snapshot=restored.snapshot(), state=interactionView(restored), branch="life-00000000000000000000000000000018";
  const read=(actor:string)=>memorySources({snapshot,timeline:{id:branch,parent:null,forkAt:null}},
    {branch,actor,at:restored.nowMs,observationCursor:accepted.nextObservation,memoryCursor:state.memories[actor]!.length,purpose:"dialogue"},
    t.config.life,t.options).items.filter(item=>item.appointment&&!item.roots.some(root=>root.kind!=="world"))
    .map(item=>[item.roots[0]!.id,item.appointment]);
  assert.ok(read("chinatsu").some(([id,kind])=>id===booking.id&&kind==="withdrawal"));
  assert.ok(read("chinatsu").some(([id,kind])=>id===newBooking.id&&kind==="arranged"));
  assert.deepEqual(read("shiori"),[[newBooking.id,"arranged"]]);
  assert.ok(!read("rina").some(([id])=>id===newBooking.id));
  const after=reopen(t,restored);
  after.runBehavior("test.wait-at-venue",fresh);after.advanceVirtual(56*MINUTE);
  assert.equal(storyView(after).archive[fresh]?.status,"completed");
  assert.ok(!tags(after,old).includes(socialTags.done));
  assert.deepEqual(actions(after).filter(f=>f.phase==="complete"&&f.origin===fresh).map(f=>f.actor).sort(),slot.actors);
  const peers=events(after,"r3.social-direction").map(row=>row.payload as {from:string;to:string});
  assert.deepEqual(peers.map(r=>[r.from,r.to]).sort(),[slot.actors,[...slot.actors].reverse()]);
  rejectProxy(t,restored,yes.id,"rina");
  recordRebooking("accepted",{beforeNewConsent:e,arranged:restored,completed:after});
});

for(const [outcome,expected] of [["declined",socialTags.no],["silent",socialTags.expired],
  ["blocked",socialTags.unavailable],["out-of-earshot",null]] as const)test("换伴未成："+outcome,()=>{
  const {t,e,old}=rebookingScene(outcome!=="out-of-earshot"),offered=replacement(e);
  if(outcome==="out-of-earshot"){
    const s=storyView(e),left=s.facts.find(f=>f.chain===old&&f.tag===socialTags.withdrawn)!;
    assert.deepEqual(audience(s,left.id),["rina"]);
    assert.equal(offered,undefined);
    recordRebooking(outcome,{notNotified:e});return;
  }
  assert.ok(offered);
  if(outcome!=="silent")e.runBehavior("test.rebooking-answer",outcome==="blocked"?"busy":"decline");
  e.advanceVirtual((outcome==="silent"?13:1)*MINUTE);
  const restored=reopen(t,e),archive=storyView(restored).archive;
  const outcomeTags=tags(restored,offered.id);
  assert.ok(outcomeTags.includes(expected));
  assert.equal(outcomeTags.includes(socialTags.yes),outcome==="blocked");
  assert.ok(!outcomeTags.includes(socialTags.arranged));
  assert.deepEqual([archive[old]?.status,archive[offered.id]?.slot],["canceled",null]);
  assert.deepEqual(events(restored,"r3.social-direction"),[]);
  recordRebooking(outcome,{afterRestore:restored});
});
