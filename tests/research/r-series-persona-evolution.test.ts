import {bench} from "./practice-bench.ts";
import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { commitPracticeChange,preparePracticeChange } from "../../src/app/town-practice.ts";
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
  async function practice(day:number,actor:string,method:"peerChat"|"seq:cook:eat-home"){
    const ledger=bench(t,through(start,at(day)),line);
    await ledger.shadow(actor,method);
    return ledger.engine;
  }
  async function propose(e:SimulationEngine,actor:string,slot:string){
    const candidate=await stage(e,actor,slot,"propose");
    return stage(candidate.engine,actor,slot,"shadow");
  }
  function reopen(e:SimulationEngine,origin:TimelineOrigin=line){
    return t.restore(readManualSave(writeManualSave(e.snapshot(),origin)));
  }
  return {t,start,practice,propose,stage,reopen,prep,task,ask,load,store,rawRequests,writes:()=>writes};
}

async function mealCandidate(){
  const x=fixture(),{t,start}=x;
  const original=start.snapshot();
  assert.throws(()=>x.prep(start,"lead",habit,"propose"),/本人影子/);
  assert.throws(()=>start.runBehavior(evolutionCommand,{op:"propose",actor:"lead",target:"identity",baseRevision:0}),/身份、历史/);
  assert.deepEqual(start.snapshot(),original);
  const prepared=through(await x.practice(8,"lead","seq:cook:eat-home"),at(9));
  assert.throws(()=>x.prep(prepared,"rina",habit,"propose"),/活动分支与本人/);
  assert.throws(()=>prepared.runBehavior(evolutionCommand,{op:"propose",actor:"lead",target:habit,baseRevision:0,amount:80}),/身份、历史/);
  const opened=await x.propose(prepared,"lead",habit),writes=x.writes();
  assert.deepEqual(await commitTownPersonaGrowth(t,x.store,opened.ticket,4),{status:"replayed",receipt:opened.receipt});
  assert.deepEqual(effective(opened.engine,"lead"),[]);
  const early=x.reopen(through(opened.engine,at(12,12))),snap=early.snapshot();
  x.load(early);
  const first=x.prep(early,"lead",habit,"activate");
  await assert.rejects(commitTownPersonaGrowth(t,x.store,first,5),/独立后续支持/);
  assert.equal(x.writes(),writes);
  assert.deepEqual(early.snapshot(),snap);
  return {x,pending:through(early,at(13,16))};
}

test("同刻习惯获批前后：作者底稿固定，新增证据只给新任务使用",async tcase=>{
  const {x,pending}=await mealCandidate(),{t}=x;
  const before=await x.ask(pending,"lead","growth-before");
  assert.equal(localGrowth(before),undefined);
  const beforeActivation=pending.snapshot(),adopted=await x.stage(pending,"lead",habit,"activate");
  let e=adopted.engine;
  assert.deepEqual(outsideEvolution(e.snapshot()),outsideEvolution(beforeActivation));
  const decision=raw(e,"lead",habit),activation=decision.activation;
  assert.ok(activation?.near.forecast&&decision.status==="active");
  assert.equal(activation.supports.length,3);
  for(const proof of activation.supports)assert.ok(proof.at>at(9)&&proof.root.startsWith("lead/"));
  const after=await x.ask(e,"lead","growth-after");
  const version=after.personaAudit?.growthVersion;
  assert.equal(after.personaAudit?.cutoff,before.personaAudit?.cutoff);
  assert.notEqual(version,before.personaAudit?.growthVersion);
  assert.deepEqual(localGrowth(after),[{domain:"habit",text:meal.text}]);
  assert.ok(after.system.includes(mioBaseHelpBelief));
  await tcase.test("四类用途读取同一人物修订，不补改昨日的日记请求",async()=>{
    const s=interactionView(e),frame=s.turns["growth-after"]!.frame!;
    const base={...frame,dossier:{...frame.dossier!,growth:[]}};
    const author=personaTaskView(t.options,base,frame.profile,frame.evidence,"dialogue",s.since).author;
    for(const kind of ["dialogue","diary","reflection","proactive_social"] as const){
      const projection=personaTaskView(t.options,frame,frame.profile,frame.evidence,kind,s.since);
      assert.equal(projection.source.growthVersion,version);
      assert.equal(projection.author,author);
    }
    assert.equal(localGrowth(await x.task(e,pageId("lead",12))),undefined);
  });
  through(e,at(14,18));
  const {intents,timeline}=interactionView(e);
  command(e,WORK,{op:"contact",actor:"lead",timeline});
  const open=await x.task(e,"initiative-lead-"+intents.lead!.at);
  const currentPage=pageId("lead",13),activeDiary=await x.task(e,currentPage);
  assert.equal(open.personaAudit?.outlet,"proactive_social");
  assert.ok(activeDiary.personaAudit?.reflectionHash);
  for(const request of [open,activeDiary]){
    assert.equal(request.personaAudit?.growthVersion,version);
    assert.deepEqual(localGrowth(request),localGrowth(after));
  }
  const prior=interactionView(e),facts=storyView(e),revoked=await x.stage(e,"lead",habit,"withdraw");
  e=revoked.engine;
  const reversed=raw(e,"lead",habit);
  assert.deepEqual([reversed.status,reversed.parent,reversed.counterEvidence?.length],["revoked",decision.transactionId,1]);
  const miss=reversed.counterEvidence![0]!;
  const [,attempt]=JSON.parse(miss.forecast!) as [string,string];
  assert.ok(miss.at>decision.effectiveAt&&e.historyBetween(miss.at,miss.at,new Set(["life.action"])).some(h=>{
    const a=h.payload as {actor:string;serial:number;reason:string};
    return `${a.actor}/a-${a.serial}`===attempt&&a.reason==="story-appointment";
  }));
  assert.deepEqual(storyView(e),facts);
  assert.throws(()=>e.runBehavior(evolutionCommand,{op:"propose",actor:"lead",target:habit,baseRevision:reversed.revision}),/冷却/u);
  e=x.reopen(e);
  const next=await x.ask(e,"lead","growth-revoked"),restored=interactionView(e);
  assert.equal(localGrowth(next),undefined);
  assert.equal(next.personaAudit?.growthVersion,before.personaAudit?.growthVersion);
  assert.deepEqual(restored.pages[currentPage]!.result,prior.pages[currentPage]!.result);
  assert.deepEqual(restored.turns["growth-after"]!.reply,prior.turns["growth-after"]!.reply);
  assert.deepEqual(localGrowth(modelInput(t,e,currentPage)),localGrowth(activeDiary));
  assert.equal(localGrowth(modelInput(t,e,"v-growth-before")),undefined);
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

test("莉奈与千夏：共同履约只支持莉奈自己的条目；两种撤回各有边界",async()=>{
  const x=fixture(),{t}=x;
  const lived=through(await x.practice(16,"rina","peerChat"),at(17));
  const proposed=await x.propose(lived,"rina",relation);
  const adopted=await x.stage(through(proposed.engine,at(20)),"rina",relation,"activate");
  const e=adopted.engine,own=raw(e,"rina",relation);
  assert.ok(own.status==="active"&&own.activation&&own.activation.supports.length>=2);
  const evidence=[...own.evidence,...own.activation.supports];
  const {facts,observations}=storyView(e);
  assert.ok(new Set(evidence.map(r=>r.place)).size>=2);
  for(const r of evidence){
    const witness=facts.find(f=>"world/"+f.id===r.root)!;
    for(const name of ["rina","chinatsu"])assert.ok(witness.actors.includes(name));
    assert.ok(observations.some(o=>o.fact===witness.id&&o.observer==="rina"));
  }
  const parent=e.snapshot(),child={id:"life-"+"2".repeat(32),parent:line.id,forkAt:e.nowMs};
  const copy=x.reopen(e);
  bindRecollectionBranch(copy,child.id);
  assert.deepEqual(effective(copy,"rina"),effective(e,"rina"));
  assert.deepEqual(effective(copy,"chinatsu"),[]);
  through(copy,at(21,13));
  assert.deepEqual(localGrowth(await x.ask(copy,"rina","growth-child")),[{domain:"relationship",text:social.text}]);
  assert.equal(localGrowth(await x.ask(copy,"chinatsu","growth-peer")),undefined);
  const prior=storyView(copy);
  const {engine:fork}=await x.stage(copy,"rina",relation,"withdraw",child);
  const revoked=raw(fork,"rina",relation);
  assert.deepEqual([revoked.parent,revoked.branch],[own.transactionId,child.id]);
  assert.deepEqual(effective(x.reopen(fork,child),"rina"),[]);
  assert.deepEqual(storyView(fork),prior);
  assert.deepEqual(e.snapshot(),parent);
  const untouched=t.restore(parent);
  assert.equal(untouched.attribute("r4.branch"),line.id);
  assert.equal(effective(untouched,"rina")[0]?.transaction,own.transactionId);
  x.load(untouched);
  const removal=preparePracticeChange(t,untouched,line,"rina","peerChat","withdraw","remove-proof",untouched.nowMs+MINUTE);
  const stop=await commitPracticeChange(t,x.store,removal,5);
  assert.ok(stop.status==="committed");
  for(const engine of [stop.engine,t.restore(stop.engine.snapshot())]){
    assert.equal(raw(engine,"rina",relation).status,"active");
    assert.deepEqual(effective(engine,"rina"),[]);
    assert.deepEqual(storyView(engine),storyView(e));
  }
  await exportTrace("rina-relationship.json",{role:"rina",slot:relation,rawRequests:x.rawRequests,parent,
    fork:fork.snapshot(),sourceWithdrawn:stop.engine.snapshot(),decision:own,sourceWithdrawalReceipt:stop.receipt});
});
