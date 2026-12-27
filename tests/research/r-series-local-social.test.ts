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

test("没有玩家干预：两名同学各自应答，实际都完成才有分方向的相处结果",()=>{
  const town=townFixture(), e=town.start(19);
  e.advanceVirtual(7*24*HOUR);
  const s=storyView(e), verdict=s.facts.find(f=>f.tag===socialTags.done&&f.actors.includes("chinatsu")&&f.actors.includes("shiori"))!;
  assert.ok(verdict);
  const chain=verdict.chain!, facts=s.facts.filter(f=>f.chain===chain);
  const heard=facts.find(f=>f.tag===socialTags.heard)!, yes=facts.find(f=>f.tag===socialTags.yes)!;
  const arranged=facts.find(f=>f.tag===socialTags.arranged)!, start=facts.find(f=>f.tag==="appointment-started")!;
  assert.deepEqual(heard.actors,["chinatsu"]);
  assert.deepEqual(yes.actors,["shiori"]);
  assert.ok(heard.order<yes.order&&yes.order<arranged.order&&arranged.order<start.order&&start.order<verdict.order);
  const lifeline=events(e,"life.action").map(row=>row.payload as Fact).filter(f=>f.origin===chain&&f.action==="r3-chat");
  assert.deepEqual(lifeline.filter(f=>f.phase==="complete").map(f=>f.actor).sort(),["chinatsu","shiori"]);
  for(const fact of [heard,yes,arranged,verdict])assert.deepEqual(s.observations.filter(o=>o.fact===fact.id).map(o=>o.observer).sort(),["chinatsu","shiori"]);
  for(const actor of ["lead","rina"])assert.ok(!interactionView(e).memories[actor]!.some(m=>m.at===heard.at&&m.text.includes("当面提到一起活动")));
  const directions=events(e,"r3.social-direction").map(n=>n.payload as {from:string;to:string;completion:string;delta:number})
    .filter(n=>n.completion===verdict.id);
  assert.deepEqual(directions.map(n=>[n.from,n.to]),[["chinatsu","shiori"],["shiori","chinatsu"]]);
  assert.notEqual(directions[0]!.delta,directions[1]!.delta);
  const failures=s.facts.filter(f=>f.tag===socialTags.blocked);
  assert.ok(failures.length>0 && failures.every(f=>!s.facts.some(p=>p.tag===socialTags.lived&&p.causes.some(x=>x.id===f.id))));
  assert.deepEqual(town.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
});

test("未答复不会占时段；外部故事和直达输入都不能替本人取消或写入",()=>{
  const t=townFixture();
  t.registry.registerBehavior({id:"test.separate-input",run(ctx,raw){applyStoryInput(t.config.life,ctx,raw,undefined,()=>{});}});
  const e=t.start(19);
  e.advanceVirtual(18*HOUR+48*MINUTE); // natural first attempt after class; the guest is not free to answer
  const s=storyView(e);
  const heard=s.facts.find(f=>f.tag===socialTags.heard)!;
  const open=s.active[heard.chain!]!;
  assert.equal(open.slot,null);
  assert.equal(open.node,"invite");
  assert.ok(!s.facts.some(f=>f.chain===open.id&&f.tag===socialTags.yes));
  const before=e.snapshot(), packet={op:"cancel",request:"try-to-cancel-by-proxy",id:open.id};
  assert.throws(()=>sendStoryInput(e,packet),/本人邀约由各自的生活选择办理/u);
  assert.throws(()=>e.runBehavior("test.separate-input",packet),/本人邀约由各自的生活选择办理/u);
  assert.deepEqual(e.snapshot(),before);
  const reopened=t.restore(readManualSave(writeManualSave(before)));
  reopened.advanceVirtual(12*MINUTE);
  const after=storyView(reopened);
  assert.equal(after.archive[open.id]?.status,"expired");
  assert.ok(!after.facts.some(f=>f.chain===open.id&&[socialTags.yes,socialTags.no,socialTags.arranged].some(tag=>tag===f.tag)));
  assert.ok(!after.observations.some(o=>o.chain===open.id&&o.tag===socialTags.expired));
});

test("独立拒绝和两人愿意但场地后来关闭是不同事实；未曾相处不结关系",()=>{
  const {t,start}=parkScene();
  const refused=start("refuse"), opened=start("accept");
  const r=storyView(refused), good=storyView(opened);
  const wanted=r.facts.find(f=>f.tag===socialTags.heard)!;
  const declined=r.facts.find(f=>f.tag===socialTags.no)!;
  assert.deepEqual(declined.actors,["rina"]);
  assert.equal(wanted.chain,declined.chain);
  assert.ok(!r.facts.some(f=>f.tag===socialTags.arranged));
  assert.deepEqual(r.observations.filter(o=>o.fact===declined.id).map(o=>o.observer).sort(),["chinatsu","rina"]);
  const agenda=good.facts.find(f=>f.tag===socialTags.arranged)!;
  const yes=good.facts.find(f=>f.tag===socialTags.yes)!;
  assert.ok(yes&&good.active[agenda.chain!]!.slot);
  assert.deepEqual(t.restore(readManualSave(writeManualSave(opened.snapshot()))).snapshot(),opened.snapshot());
  const forged=opened.snapshot(), story=storyView(opened);
  story.facts.find(f=>f.id===yes.id)!.actors=["chinatsu"];
  forged.world.attributes[STORY]=json(story);
  assert.throws(()=>t.restore(readManualSave(writeManualSave(forged))),/本人邀约与独立收听、同意或安排的证据不一致/u);
  sendLifeInput(opened,{type:"environment",place:"park",closed:true});
  opened.advanceVirtual(45*MINUTE);
  const closed=storyView(opened);
  assert.equal(closed.archive[agenda.chain!]?.status,"failed");
  assert.ok(closed.facts.some(f=>f.chain===agenda.chain&&f.tag===socialTags.blocked));
  assert.ok(!closed.facts.some(f=>f.chain===agenda.chain&&[socialTags.no,socialTags.done].some(tag=>tag===f.tag)));
  assert.deepEqual(events(refused,"r3.social-direction"),[]);
  assert.deepEqual(events(opened,"r3.social-direction"),[]);
});

test("本人离场撤回不会替另一方收下消息；读档不复活旧时段",()=>{
  const {t,start}=parkScene(), e=start("accept");
  const accepted=storyView(e).facts.find(f=>f.tag===socialTags.arranged)!;
  e.runBehavior("test.leave-before-meeting",null);
  e.advanceVirtual(0);
  const state=storyView(e), withdrawn=state.facts.find(f=>f.chain===accepted.chain&&f.tag===socialTags.withdrawn)!;
  assert.deepEqual(withdrawn.actors,["rina"]);
  assert.deepEqual(state.observations.filter(o=>o.fact===withdrawn.id).map(o=>o.observer),["rina"]);
  assert.equal(state.archive[accepted.chain!]?.status,"canceled");
  assert.ok(state.facts.some(f=>f.id===accepted.id&&f.tag===socialTags.arranged));
  assert.ok(!state.facts.some(f=>f.chain===accepted.chain&&f.tag===socialTags.done));
  const restored=t.restore(readManualSave(writeManualSave(e.snapshot())));
  restored.advanceVirtual(60*MINUTE);
  assert.equal(storyView(restored).archive[accepted.chain!]?.status,"canceled");
  assert.ok(!events(restored,"life.action").some(n=>(n.payload as Fact).origin===accepted.chain&&(n.payload as Fact).action==="r3-chat"));
});

test("改期与原同意分开，只有双方接受新时段且排程可行才换票；重开不会恢复原约",()=>{
  const {t,e,old,next,prior,proposal}=revisionScene("accept");
  const s=storyView(e), agreement=s.facts.find(f=>f.chain===old&&f.tag===socialTags.revisionYes)!;
  const updated=s.facts.find(f=>f.chain===next&&f.tag===socialTags.revised)!;
  assert.deepEqual(proposal.actors,["chinatsu"]);
  assert.deepEqual(agreement.actors,["rina"]);
  assert.ok(proposal.order<agreement.order&&agreement.order<updated.order);
  for(const evidence of [proposal,agreement,updated])
    assert.deepEqual(s.observations.filter(o=>o.fact===evidence.id).map(o=>o.observer).sort(),["chinatsu","rina"]);
  assert.equal(s.archive[old]?.status,"canceled");
  assert.ok(!s.active[old]);
  assert.ok(s.active[next]!.slot!.start>prior!.end);
  assert.equal(s.active[next]!.slot!.place,"park");
  assert.equal(s.active[next]!.slot!.commitment,updated.id);
  const foreign={...s.definitions[next+"@1"]!,id:"foreign-candidate"};
  assert.throws(()=>sendStoryInput(e,{op:"register",request:"attempt-foreign-revision-fact",id:"foreign-candidate",definition:json(foreign)}),
    /本人邀约事实只能由各自的生活选择生成/u);
  assert.throws(()=>sendStoryInput(e,{op:"replace",request:"late-replace-original",id:"foreign-candidate",replaces:[old],definition:json(foreign)}),
    /本人邀约由各自的生活选择办理/u);
  assert.deepEqual(t.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
  const forged=e.snapshot(), story=storyView(e);
  story.facts.find(f=>f.id===agreement.id)!.actors=[proposal.actors[0]!];
  forged.world.attributes[STORY]=json(story);
  assert.throws(()=>t.restore(readManualSave(writeManualSave(forged))),/本人邀约与独立收听、同意或安排的证据不一致/u);

  const reopen=()=>t.restore(readManualSave(writeManualSave(e.snapshot())));
  const control=reopen(), waiting=reopen();
  control.advanceVirtual(70*MINUTE);
  const left=storyView(control);
  assert.equal(left.archive[next]?.status,"failed");
  assert.ok(left.archive[next]?.decision.reasons.includes("travel:chinatsu"));
  assert.ok(!left.facts.some(f=>f.tag===socialTags.done&&(f.chain===old||f.chain===next)));

  // A separate control starts from two actual attendees who stay in place.
  waiting.runBehavior("test.wait-at-venue",next);
  waiting.advanceVirtual(70*MINUTE);
  const physical=events(waiting,"life.action").map(n=>n.payload as Fact).filter(f=>f.origin===next||f.origin===old);
  assert.ok(physical.every(f=>f.origin===next));
  assert.deepEqual(physical.filter(f=>f.phase==="complete").map(f=>f.actor).sort(),["chinatsu","rina"],
    JSON.stringify(storyView(waiting).archive[next]?.decision));
});

test("改期被拒绝或排不成时保留旧号和原时段；听到新提议仍不等于同意",()=>{
  const refused=revisionScene("decline"), r=storyView(refused.e);
  assert.ok(r.facts.some(f=>f.chain===refused.old&&f.tag===socialTags.revisionNo));
  assert.deepEqual(r.active[refused.old]?.slot,refused.prior);
  assert.equal(r.active[refused.next],undefined);

  const pending=revisionScene("busy");
  assert.deepEqual(storyView(pending.e).active[pending.old]?.slot,pending.prior);
  const restored=pending.t.restore(readManualSave(writeManualSave(pending.e.snapshot())));
  const late=pending.t.restore(readManualSave(writeManualSave(pending.e.snapshot())));
  sendLifeInput(restored,{type:"environment",place:"park",closed:true});
  restored.runBehavior("test.ready-to-answer","street");
  restored.advanceVirtual(0);
  const blocked=storyView(restored);
  assert.ok(blocked.facts.some(f=>f.chain===pending.old&&f.tag===socialTags.revisionYes),JSON.stringify({
    now:restored.nowMs,slot:blocked.active[pending.old]?.slot,facts:blocked.facts.filter(f=>f.chain===pending.old),
    actors:["chinatsu","rina"].map(a=>{const p=restored.attribute("life.person."+a) as {place:string;statuses:unknown;active:unknown};
      return [a,p.place,p.statuses,p.active];})}));
  assert.ok(blocked.facts.some(f=>f.chain===pending.old&&f.tag===socialTags.revisionFailed));
  assert.deepEqual(blocked.active[pending.old]?.slot,pending.prior);
  assert.equal(blocked.active[pending.next],undefined);
  assert.deepEqual(pending.t.restore(readManualSave(writeManualSave(restored.snapshot()))).snapshot(),restored.snapshot());
  late.advanceVirtual(40*MINUTE);
  late.runBehavior("test.ready-to-answer",null);
  late.advanceVirtual(0);
  assert.ok(!storyView(late).facts.some(f=>f.chain===pending.old&&f.tag===socialTags.revisionYes));
  assert.equal(storyView(late).active[pending.next],undefined);
});

test("实际已获知的改地点同时进双方档案，第三人不能借用；透明展示对照前后时地",()=>{
  const {e,old,next}=revisionScene("accept-river");
  const s=storyView(e), changed=s.facts.find(f=>f.chain===next&&f.tag===socialTags.revised)!;
  assert.equal(s.archive[old]?.status,"canceled");
  assert.equal(s.active[next]?.slot?.place,"river");
  assert.match(factTitle(changed)??"",/藤原千夏和水野莉奈改约.*公园.*→.*河岸/u);
  e.runBehavior("test.read-current-commitments",null);
  const notes=events(e,"test.commitment-views").at(-1)!.payload as [string,{key:string;place:string}[]][];
  for(const [actor,commitments] of notes) {
    assert.ok(!commitments.some(c=>c.key===old));
    assert.deepEqual(commitments.filter(c=>c.key===next).map(c=>c.place),["chinatsu","rina"].includes(actor)?["河岸步道"]:[]);
  }
});

test("换同伴先听原约撤回，再按新邀请等本人许可；旧同意、占用和亲历都不转给新人",()=>{
  const {t,e,old,booking}=rebookingScene(true);
  const pending=storyView(e), withdrawn=pending.facts.find(f=>f.chain===old&&f.tag===socialTags.withdrawn)!;
  const offered=events(e,"r3.social-offer").find(n=>(n.payload as {afterHearingWithdrawal?:string}).afterHearingWithdrawal)!;
  assert.ok(offered,JSON.stringify({booking,withdrawn,offers:events(e,"r3.social-offer")}));
  const choice=offered.payload as {id:string;afterHearingWithdrawal:string;actor:string;peer:string};
  const fresh=choice.id, sent=pending.facts.find(f=>f.chain===fresh&&f.tag===socialTags.heard)!;
  const audience=(s:ReturnType<typeof storyView>,fact:string)=>s.observations.filter(o=>o.fact===fact).map(o=>o.observer).sort();
  assert.equal(pending.archive[old]?.status,"canceled");
  assert.equal(pending.archive[old]?.slot,null);
  assert.deepEqual(audience(pending,withdrawn.id),["chinatsu","rina"]);
  assert.ok(pending.observations.some(o=>o.id===choice.afterHearingWithdrawal&&o.fact===withdrawn.id&&o.observer==="chinatsu"));
  assert.equal(pending.active[fresh]?.slot,null);
  assert.notEqual(fresh,old+"-v2");
  assert.deepEqual(audience(pending,sent.id),["chinatsu","shiori"]);
  assert.ok(!JSON.stringify(sent).includes(old));
  assert.ok(withdrawn.order<sent.order);

  const restored=t.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.deepEqual(restored.snapshot(),e.snapshot());
  restored.runBehavior("test.rebooking-answer","accept");
  restored.advanceVirtual(0);
  const accepted=storyView(restored), yes=accepted.facts.find(f=>f.chain===fresh&&f.tag===socialTags.yes)!;
  const newBooking=accepted.facts.find(f=>f.chain===fresh&&f.tag===socialTags.arranged)!;
  assert.deepEqual(yes.actors,["shiori"]);
  assert.equal((yes.data as {offer:string}).offer,sent.id);
  assert.ok(sent.order<yes.order&&yes.order<newBooking.order);
  assert.deepEqual(audience(accepted,newBooking.id),["chinatsu","shiori"]);
  assert.equal(accepted.active[fresh]?.slot?.commitment,newBooking.id);
  assert.deepEqual(accepted.active[fresh]?.slot?.actors,["chinatsu","shiori"]);
  assert.ok(!accepted.observations.some(o=>o.observer==="shiori"&&o.chain===old||o.observer==="rina"&&o.chain===fresh));
  assert.equal(accepted.facts.find(f=>f.id===booking.id)?.tag,socialTags.arranged);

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
  const after=t.restore(readManualSave(writeManualSave(restored.snapshot())));
  after.runBehavior("test.wait-at-venue",fresh);
  after.advanceVirtual(56*MINUTE);
  const final=storyView(after);
  assert.equal(final.archive[fresh]?.status,"completed");
  assert.ok(!final.facts.some(f=>f.chain===old&&f.tag===socialTags.done));
  assert.deepEqual(events(after,"life.action").map(n=>n.payload as Fact)
    .filter(f=>f.phase==="complete"&&f.origin===fresh).map(f=>f.actor).sort(),["chinatsu","shiori"]);
  assert.deepEqual(events(after,"r3.social-direction").map(n=>n.payload as {from:string;to:string})
    .map(n=>[n.from,n.to]).sort(),[["chinatsu","shiori"],["shiori","chinatsu"]]);

  const altered=restored.snapshot();
  accepted.facts.find(f=>f.id===yes.id)!.actors=["rina"];
  altered.world.attributes[STORY]=json(accepted);
  assert.throws(()=>t.restore(readManualSave(writeManualSave(altered))),/独立收听、同意或安排/u);
  recordRebooking("accepted",{beforeNewConsent:e,arranged:restored,completed:after});
});

test("换同伴并不保证成约：拒绝、没答、排不开和没听见各自留原事实",()=>{
  for(const outcome of ["declined","silent","blocked","out-of-earshot"] as const){
    const {t,e,old}=rebookingScene(outcome!=="out-of-earshot");
    const offered=events(e,"r3.social-offer").find(n=>(n.payload as {afterHearingWithdrawal?:string}).afterHearingWithdrawal);
    if(outcome==="out-of-earshot"){
      const s=storyView(e),withdrawal=s.facts.find(f=>f.chain===old&&f.tag===socialTags.withdrawn)!;
      assert.deepEqual(s.observations.filter(o=>o.fact===withdrawal.id).map(o=>o.observer),["rina"]);
      assert.equal(offered,undefined);
      recordRebooking(outcome,{notNotified:e});
      continue;
    }
    const fresh=(offered?.payload as {id?:string}|undefined)?.id;
    assert.ok(fresh);
    if(outcome!=="silent")e.runBehavior("test.rebooking-answer",outcome==="blocked"?"busy":"decline");
    e.advanceVirtual((outcome==="silent"?13:1)*MINUTE);
    const restored=t.restore(readManualSave(writeManualSave(e.snapshot()))), s=storyView(restored);
    const result=s.facts.filter(f=>f.chain===fresh).map(f=>f.tag);
    assert.ok(result.includes({declined:socialTags.no,silent:socialTags.expired,blocked:socialTags.unavailable}[outcome]),`${outcome}: ${JSON.stringify(result)}`);
    assert.equal(result.includes(socialTags.yes),outcome==="blocked");
    assert.ok(!result.includes(socialTags.arranged));
    assert.equal(s.archive[old]?.status,"canceled");
    assert.equal(s.archive[fresh]?.slot,null);
    assert.ok(!events(restored,"r3.social-direction").length);
    recordRebooking(outcome,{afterRestore:restored});
  }
});
