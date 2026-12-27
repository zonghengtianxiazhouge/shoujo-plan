import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { commitPracticeChange,commitTownPractice,preparePracticeChange,prepareTownPractice } from "../../src/app/town-practice.ts";
import { commitTownPersonaGrowth,prepareTownPersonaGrowth } from "../../src/app/town-persona-growth.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { townPersonaGrowth } from "../../src/content/town/persona-growth.ts";
import { mioBaseHelpBelief } from "../../src/content/town/mio-narrative-text.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import type { EngineSnapshot } from "../../src/core/world.ts";
import { json,materialFingerprint } from "../../src/core/json.ts";
import { dossierBindingNote,personaTaskView } from "../../src/interaction/actor-dossier.ts";
import { currentEvolution,currentPersonaRevision,evolutionCommand,isPersonaEvolution } from "../../src/interaction/evolution-ledger.ts";
import { bindRecollectionBranch } from "../../src/interaction/recollection.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN,interactionView,STATE,WORK } from "../../src/interaction/state.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import { packet } from "../../src/interaction/work.ts";
import { MINUTE } from "../../src/life/types.ts";
import { fitRequest,mockSettings } from "../../src/model/tasks.ts";
import type { TaskRequest } from "../../src/model/tasks.ts";
import { townInteractionMock } from "../../src/model/town-mock.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readManualSave,writeManualSave,writeRuntimeCache } from "../../src/storage/schemas.ts";
import type { TimelineOrigin } from "../../src/storage/timeline.ts";
import { storyView } from "../../src/story/runtime.ts";

const habit="persona.habit-home-meal", relation="persona.relationship-chinatsu";
const meal=townPersonaGrowth.lead[habit], social=townPersonaGrowth.rina[relation];
const at=(n:number,h=22,m=0)=>Date.UTC(2026,11,n,h,m);
const pageId=(actor:string,n:number)=>`d-${actor}-${Math.floor(at(n)/DAY_MS)}`;
const line={id:"life-"+"19".padStart(32,"0"),parent:null,forkAt:null};
const options={rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesLife:localLifeMechanisms,rSeriesRecall:"active",
  rSeriesPractice:true,rSeriesEvolution:true,rSeriesPracticeShadow:true,rSeriesPracticeFamilies:true,
  rSeriesPracticeSequences:true,rSeriesSocial:"revisions"} as const;
const large={defaults:{...mockSettings,inputBudget:64_000}};
const raw=(e:SimulationEngine,actor:string,slot:string)=>{
  const row=currentEvolution(e.attribute.bind(e),actor)[slot];
  assert.ok(isPersonaEvolution(row));
  return row;
};
const effective=(e:SimulationEngine,actor:string)=>currentPersonaRevision(currentEvolution(e.attribute.bind(e),actor));
const through=(e:SimulationEngine,t:number)=>{e.advanceVirtual(t-e.nowMs);return e;};
const localGrowth=(r:TaskRequest)=>JSON.parse(r.prompt).ownGrowth;
const modelInput=(t:ReturnType<typeof officialTown>,e:SimulationEngine,id:string)=>{
  const s=interactionView(e);
  return fitRequest(large,packet(s,t.options,s.jobs[id]!,e));
};
const outsideEvolution=(s:EngineSnapshot)=>({...s.world,attributes:Object.fromEntries(Object.entries(s.world.attributes)
  .filter(([key])=>!key.startsWith("r6.evolution.")))});
async function exportTrace(name:string,data:object){
  const dir=process.env.R6_PERSONA_EVIDENCE_DIR;
  if(!dir)return;
  await mkdir(dir,{recursive:true});
  await writeFile(resolve(dir,name),JSON.stringify({fixture:"deterministic model port; realModelRequests=0",seed:19,...data})+"\n",{flag:"wx"});
}

function fixture(){
  const t=officialTown({...options,rSeriesPersonaGrowth:true}), start=t.start(19);
  bindRecollectionBranch(start,line.id);
  let stored="", writes=0;
  const rawRequests:{owner:string;request:Omit<TaskRequest,"signal">;response:string}[]=[];
  const load=(e:SimulationEngine,origin:TimelineOrigin=line)=>{stored=writeRuntimeCache({snapshot:e.snapshot(),timeline:origin,
    checkpointWallMs:0,offline:{mode:"program"}});};
  const store={read:()=>stored,readAuthority:async()=>stored,async compareAndWrite(expected:string|null,next:string){
    assert.equal(expected,stored);writes++;stored=next;
  }};
  async function practice(e:SimulationEngine,actor:string,method:Parameters<typeof prepareTownPractice>[4]){
    load(e);
    const proposal=prepareTownPractice(t,e,line,actor,method,"original-routine",e.nowMs+MINUTE);
    assert.ok(proposal);
    const candidate=await commitTownPractice(t,store,proposal,1);
    if(candidate.status!=="committed")assert.fail("practice was not committed");
    const p=preparePracticeChange(t,candidate.engine,line,actor,method,"shadow","observe-routine",e.nowMs+MINUTE);
    const shadow=await commitPracticeChange(t,store,p,2);
    if(shadow.status!=="committed")assert.fail("practice shadow was not committed");
    return shadow.engine;
  }
  const prep=(e:SimulationEngine,actor:string,slot:string,op:Parameters<typeof prepareTownPersonaGrowth>[5],origin:TimelineOrigin=line)=>
    prepareTownPersonaGrowth(t,e,origin,actor,slot,op,`persona-${actor}-${op}`,e.nowMs+MINUTE);
  async function stage(e:SimulationEngine,actor:string,slot:string,op:Parameters<typeof prep>[3],origin:TimelineOrigin=line){
    load(e,origin);
    const ticket=prep(e,actor,slot,op,origin), result=await commitTownPersonaGrowth(t,store,ticket,3);
    if(result.status!=="committed")assert.fail("persona growth was not committed");
    return {engine:result.engine,ticket,receipt:result.receipt};
  }
  async function task(e:SimulationEngine,owner:string){
    const sent:TaskRequest[]=[];
    const runner=new InteractionRunner(e,t.options,large,{mock:{async respond(r){
      const outcome=r.task==="understand"?{text:'{"scope":"personal","items":[]}'}:
        r.task==="express"?{text:'{"say":"嗯，我慢慢想。","refs":[]}'}:
        r.task==="daily"?{text:'{"diary":"今天的事就写到这里。","refs":[],"summaries":[],"goal":null}'}:await townInteractionMock.respond(r);
      const {signal:_,...request}=r;
      rawRequests.push({owner,request,response:outcome.text});
      if(r.task!=="understand")sent.push(r);
      return outcome;
    }}},1,{contact:false,accepts:j=>j.owner===owner});
    try{await runner.run();}finally{runner.close();}
    assert.equal(sent.length,1,`no serialized ${owner} request`);
    return sent[0]!;
  }
  function ask(e:SimulationEngine,actor:string,id:string){
    command(e,BEGIN,{id,actor,input:"这会儿还好？",choice:null});
    return task(e,id);
  }
  return {t,start,load,store,practice,prep,stage,task,ask,rawRequests,writes:()=>writes};
}

test("澪的非求助习惯由实际两步活动支持；以后才生效，反证撤回不重写旧对白和日记",async()=>{
  const x=fixture(), {t}=x, plain= x.start.snapshot();
  assert.throws(()=>x.prep(x.start,"lead",habit,"propose"),/本人影子/u);
  assert.throws(()=>x.start.runBehavior(evolutionCommand,{op:"propose",actor:"lead",target:"identity",baseRevision:0}),/身份、历史/u);
  assert.deepEqual(x.start.snapshot(),plain);
  let e=await x.practice(through(x.start,at(8)),"lead","seq:cook:eat-home");
  through(e,at(9));
  assert.throws(()=>x.prep(e,"rina",habit,"propose"),/活动分支与本人/u);
  assert.throws(()=>e.runBehavior(evolutionCommand,{op:"propose",actor:"lead",target:habit,baseRevision:0,amount:80}),/身份、历史/u);
  e=(await x.stage(e,"lead",habit,"propose")).engine;
  const opened=await x.stage(e,"lead",habit,"shadow");
  e=opened.engine;
  const n=x.writes();
  assert.deepEqual(await commitTownPersonaGrowth(t,x.store,opened.ticket,4),{status:"replayed",receipt:opened.receipt});
  assert.equal(x.writes(),n);
  assert.deepEqual(effective(e,"lead"),[]);
  // One actual post-proposal completion is not enough, even after a reload.
  through(e,at(12,12));
  e=t.restore(readManualSave(writeManualSave(e.snapshot(),line)));
  const early=e.snapshot();
  x.load(e);
  await assert.rejects(commitTownPersonaGrowth(t,x.store,x.prep(e,"lead",habit,"activate"),5),/独立后续支持/u);
  assert.equal(x.writes(),n);
  assert.deepEqual(e.snapshot(),early);

  through(e,at(13,16));
  const before=await x.ask(e,"lead","growth-before"), oldPage=pageId("lead",12);
  assert.equal(localGrowth(before),undefined);
  const beforeActivation=e.snapshot();
  const adopted=await x.stage(e,"lead",habit,"activate");
  e=adopted.engine;
  assert.deepEqual(outsideEvolution(e.snapshot()),outsideEvolution(beforeActivation));
  const decision=raw(e,"lead",habit);
  assert.equal(decision.status,"active");
  assert.equal(decision.activation?.supports.length,3);
  assert.ok(decision.activation?.near.forecast);
  assert.ok(decision.activation.supports.every(x=>x.at>at(9)&&x.root.startsWith("lead/")));
  const after=await x.ask(e,"lead","growth-after");
  assert.equal(after.personaAudit?.cutoff,before.personaAudit?.cutoff); // Both turns are at the same virtual instant.
  assert.notEqual(after.personaAudit?.growthVersion,before.personaAudit?.growthVersion);
  assert.deepEqual(localGrowth(after),[{domain:"habit",text:meal.text}]);
  assert.ok(after.system.includes(mioBaseHelpBelief));
  const s=interactionView(e), frame=s.turns["growth-after"]!.frame!;
  const oldFrame={...frame,dossier:{...frame.dossier!,growth:[]}};
  const views=["dialogue","diary","reflection","proactive_social"] as const;
  const atPath=views.map(outlet=>personaTaskView(t.options,frame,frame.profile,frame.evidence,outlet,s.since));
  assert.equal(new Set(atPath.map(v=>v.source.growthVersion)).size,1);
  assert.equal(atPath[0]!.author,personaTaskView(t.options,oldFrame,frame.profile,frame.evidence,"dialogue",s.since).author);
  assert.equal(localGrowth(await x.task(e,oldPage)),undefined); // Generated later, still at the earlier cutoff.

  through(e,at(14,18));
  const intent=interactionView(e).intents.lead!;
  command(e,WORK,{op:"contact",actor:"lead",timeline:interactionView(e).timeline});
  const open=await x.task(e,`initiative-lead-${intent.at}`);
  assert.equal(open.personaAudit?.outlet,"proactive_social");
  assert.equal(open.personaAudit.growthVersion,after.personaAudit?.growthVersion);
  assert.deepEqual(localGrowth(open),localGrowth(after));
  const currentPage=pageId("lead",13), activeDiary=await x.task(e,currentPage);
  assert.equal(activeDiary.personaAudit?.growthVersion,after.personaAudit?.growthVersion);
  assert.ok(activeDiary.personaAudit?.reflectionHash);
  assert.deepEqual(localGrowth(activeDiary),localGrowth(after));
  const prior=interactionView(e), facts=storyView(e);
  const revoked=await x.stage(e,"lead",habit,"withdraw");
  e=revoked.engine;
  const reversed=raw(e,"lead",habit);
  assert.equal(reversed.status,"revoked");
  assert.equal(reversed.parent,decision.transactionId);
  assert.equal(reversed.counterEvidence?.length,1); // Actual interrupted meal, not a fabricated summary.
  const miss=reversed.counterEvidence![0]!;
  const [,attempt]=JSON.parse(miss.forecast!) as [string,string];
  assert.ok(miss.at>decision.effectiveAt&&e.historyBetween(miss.at,miss.at,new Set(["life.action"])).some(h=>{
    const a=h.payload as {actor:string;serial:number;reason:string};
    return `${a.actor}/a-${a.serial}`===attempt&&a.reason==="story-appointment";
  }));
  assert.deepEqual(storyView(e),facts);
  assert.throws(()=>e.runBehavior(evolutionCommand,{op:"propose",actor:"lead",target:habit,baseRevision:reversed.revision}),/冷却/u);
  e=t.restore(readManualSave(writeManualSave(e.snapshot(),line)));
  const next=await x.ask(e,"lead","growth-revoked");
  assert.equal(localGrowth(next),undefined);
  assert.equal(next.personaAudit?.growthVersion,before.personaAudit?.growthVersion);
  const restored=interactionView(e);
  assert.equal(JSON.stringify(restored.pages[currentPage]!.result),JSON.stringify(prior.pages[currentPage]!.result));
  assert.equal(JSON.stringify(restored.turns["growth-after"]!.reply),JSON.stringify(prior.turns["growth-after"]!.reply));
  assert.deepEqual(localGrowth(modelInput(t,e,currentPage)),localGrowth(activeDiary));
  assert.deepEqual(localGrowth(modelInput(t,e,"v-growth-before")),undefined);

  const stale=e.snapshot(), state=stale.world.attributes[STATE] as InteractionState;
  const frozen=state.turns["growth-before"]!.frame!.dossier!;
  frozen.growth=state.turns["growth-after"]!.frame!.dossier!.growth!;
  const forged={...stale,journal:stale.journal.map(h=>h.id===dossierBindingNote&&(h.payload as {owner:string}).owner==="v-growth-before"?
    {...h,payload:json({owner:"v-growth-before",hash:materialFingerprint(frozen)})}:h)};
  assert.throws(()=>t.restore(readManualSave(writeManualSave(forged,line))),/当时有效的本人演化版本/u);
  await exportTrace("lead-habit.json",{role:"lead",slot:habit,rawRequests:x.rawRequests,head:e.snapshot(),
    beforeActivation,decision,activationReceipt:adopted.receipt,withdrawalReceipt:revoked.receipt,
    expectedRejections:["未有本人影子","身份字段","其他人的条目","超出指令的幅度字段","仅有一次新支持","未过冷却","伪造同刻档案版本"]});
});

test("莉奈只采自己的同伴履约：新分支继承已生效条目，撤回不回写共同经历或父线",async()=>{
  const x=fixture(), {t}=x;
  let e=await x.practice(through(x.start,at(16)),"rina","peerChat");
  through(e,at(17));
  e=(await x.stage(e,"rina",relation,"propose")).engine;
  e=(await x.stage(e,"rina",relation,"shadow")).engine;
  through(e,at(20));
  e=(await x.stage(e,"rina",relation,"activate")).engine;
  const own=raw(e,"rina",relation);
  assert.equal(own.status,"active");
  assert.ok(own.activation&&own.activation.supports.length>=2);
  const places=new Set([...own.evidence,...own.activation.supports].map(r=>r.place));
  assert.ok(places.size>=2);
  const last=storyView(e);
  assert.ok([...own.evidence,...own.activation.supports].every(r=>{
    const f=last.facts.find(f=>`world/${f.id}`===r.root);
    return f?.actors.includes("rina")&&f.actors.includes("chinatsu")&&last.observations.some(o=>o.fact===f.id&&o.observer==="rina");
  }));
  const parent=e.snapshot(), child:TimelineOrigin={id:"life-"+"2".repeat(32),parent:line.id,forkAt:e.nowMs};
  let fork=t.restore(readManualSave(writeManualSave(parent,line)));
  bindRecollectionBranch(fork,child.id);
  assert.deepEqual(effective(fork,"rina"),effective(e,"rina"));
  assert.deepEqual(effective(fork,"chinatsu"),[]);
  through(fork,at(21,13));
  assert.deepEqual(localGrowth(await x.ask(fork,"rina","growth-child")),[{domain:"relationship",text:social.text}]);
  assert.equal(localGrowth(await x.ask(fork,"chinatsu","growth-peer")),undefined);
  const prior=storyView(fork);
  fork=(await x.stage(fork,"rina",relation,"withdraw",child)).engine;
  assert.equal(raw(fork,"rina",relation).parent,own.transactionId);
  assert.equal(raw(fork,"rina",relation).branch,child.id);
  assert.deepEqual(effective(t.restore(readManualSave(writeManualSave(fork.snapshot(),child))),"rina"),[]);
  assert.deepEqual(storyView(fork),prior);
  assert.deepEqual(e.snapshot(),parent);
  assert.equal(t.restore(parent).attribute("r4.branch"),line.id);
  assert.equal(effective(t.restore(parent),"rina")[0]?.transaction,own.transactionId);

  const sourceRemoved=t.restore(parent);
  x.load(sourceRemoved);
  const source=preparePracticeChange(t,sourceRemoved,line,"rina","peerChat","withdraw","remove-proof",sourceRemoved.nowMs+MINUTE);
  const stop=await commitPracticeChange(t,x.store,source,5);
  if(stop.status!=="committed")assert.fail("source withdrawal did not commit");
  assert.equal(raw(stop.engine,"rina",relation).status,"active"); // The historical approval is still there.
  assert.deepEqual(effective(stop.engine,"rina"),[]); // It no longer participates in any new archive/view.
  assert.deepEqual(effective(t.restore(stop.engine.snapshot()),"rina"),[]);
  assert.deepEqual(storyView(stop.engine),storyView(e));
  await exportTrace("rina-relationship.json",{role:"rina",slot:relation,rawRequests:x.rawRequests,parent,
    fork:fork.snapshot(),sourceWithdrawn:stop.engine.snapshot(),decision:own,sourceWithdrawalReceipt:stop.receipt});
});
