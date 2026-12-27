import assert from "node:assert/strict";
import test from "node:test";
import { commitPracticeChange,commitTownPractice,preparePracticeChange,prepareTownPractice } from "../../src/app/town-practice.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { json } from "../../src/core/json.ts";
import { currentEvolution,evolutionCommand,evolutionNote } from "../../src/interaction/evolution.ts";
import type { EvolutionDecision } from "../../src/interaction/evolution.ts";
import { isPracticeEvolution } from "../../src/interaction/evolution-ledger.ts";
import { enoughAnnouncedOpening,nextAnnouncedClosing } from "../../src/interaction/practice-prediction.ts";
import { predictionNote,readPracticeShadows } from "../../src/interaction/practice-shadow.ts";
import { bindRecollectionBranch } from "../../src/interaction/recollection.ts";
import { interactionView } from "../../src/interaction/state.ts";
import { MINUTE } from "../../src/life/types.ts";
import type { Fact } from "../../src/life/types.ts";
import { holdVenue,storyLifeAction } from "../../src/life/runtime.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readRuntimeCache,writeRuntimeCache } from "../../src/storage/schemas.ts";

const actor="shiori", method="libraryNotes", target="library-notes";
const line={id:"life-"+"1".padStart(32,"0"),parent:null,forkAt:null};
const at=(day:number,hour:number,minute=0)=>Date.UTC(2026,11,day,hour,minute);
const opts={rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesLife:localLifeMechanisms,
  rSeriesRecall:"active",rSeriesPractice:true} as const;
const town=(audit=false,limits=false)=>officialTown({...opts,rSeriesEvolution:true,...(audit?{rSeriesPracticeShadow:true}:{}),
  ...(limits?{rSeriesPracticeLimits:true}:{})});
const through=(e:SimulationEngine,t:number)=>e.advanceVirtual(t-e.nowMs);
const latest=(e:SimulationEngine)=>{
  const entry=currentEvolution(e.attribute.bind(e),actor)[target];
  assert.ok(isPracticeEvolution(entry));
  return entry;
};

async function setup(audit=false,limits=false) {
  const t=town(audit,limits);
  if(limits){
    t.registry.registerBehavior({id:"test.venue-hold",run(ctx){holdVenue(ctx,actor,"later-appointment",at(10,17,25)+1);}});
    t.registry.registerBehavior({id:"test.later-reading",run(ctx){
      assert.equal(storyLifeAction(t.config.life,ctx,actor,"library-read","later-appointment",true),null);
    }});
  }
  const e=t.start(19);
  bindRecollectionBranch(e,line.id);
  through(e,at(8,16,40));
  const checkpoint=(engine:SimulationEngine)=>writeRuntimeCache({snapshot:engine.snapshot(),timeline:line,
    checkpointWallMs:0,offline:{mode:"program"}});
  let stored=checkpoint(e);
  let writes=0;
  const store={read:()=>stored,readAuthority:async()=>stored,
    async compareAndWrite(expected:string|null,next:string){assert.equal(expected,stored);writes++;stored=next;}};
  const prepare=prepareTownPractice(t,e,line,actor,method,"propose",e.nowMs+MINUTE)!;
  const candidate=await commitTownPractice(t,store,prepare,1);
  if(candidate.status!=="committed")assert.fail("candidate did not commit");
  return {t,e,store,prepare,candidate,checkpoint,load:(engine:SimulationEngine)=>{stored=checkpoint(engine);},writes:()=>writes};
}

test("从本人证据到影子再到撤回都走同一事务；历史版本和世界保持原样",async()=>{
  const x=await setup(), {t,store,candidate}=x, staged=candidate.engine;
  const original=latest(staged);
  assert.equal(original.status,"candidate");
  assert.equal(original.branch,line.id);
  assert.equal(original.lineage,interactionView(x.e).timeline);
  assert.equal(original.baseDossierVersion,t.options.personaDossiers![actor]!.version);
  assert.equal(original.baseRevision,0);
  assert.deepEqual(original.evidence.map(r=>r.root),["shiori/a-31","shiori/a-67"]);
  assert.equal(original.expiresAt,original.effectiveAt+7*DAY_MS);

  const start=preparePracticeChange(t,staged,line,actor,method,"shadow","shadow",staged.nowMs+MINUTE);
  const shadow=await commitPracticeChange(t,store,start,2);
  if(shadow.status!=="committed")assert.fail("shadow did not commit");
  assert.equal(latest(shadow.engine).status,"shadow");
  assert.equal(latest(shadow.engine).parent,original.transactionId);
  assert.deepEqual(await commitPracticeChange(t,store,start,3),{status:"replayed",receipt:shadow.receipt});

  const stop=preparePracticeChange(t,shadow.engine,line,actor,method,"withdraw","withdraw",shadow.engine.nowMs+MINUTE);
  const stopped=await commitPracticeChange(t,store,stop,4);
  if(stopped.status!=="committed")assert.fail("withdrawal did not commit");
  const saved=readRuntimeCache(store.read());
  const restored=t.restore(saved.snapshot);
  assert.equal(latest(restored).status,"revoked");
  assert.equal(latest(restored).revision,3);
  assert.equal(latest(restored).proposalId,original.proposalId);
  assert.equal(x.writes(),3);
  assert.deepEqual(restored.historyBetween(0,restored.nowMs,new Set([evolutionNote])).map(r=>(r.payload as unknown as EvolutionDecision).status),
    ["candidate","shadow","revoked"]);
  const unchanged=x.e.snapshot();
  assert.deepEqual(saved.snapshot.clock,unchanged.clock);
  assert.deepEqual(saved.snapshot.world.random,unchanged.world.random);
  assert.deepEqual(saved.snapshot.world.events,unchanged.world.events);
  assert.deepEqual(saved.snapshot.journal.slice(0,unchanged.journal.length),unchanged.journal);
  const outsideLedger=(attrs:typeof unchanged.world.attributes)=>Object.fromEntries(Object.entries(attrs).filter(([k])=>!k.startsWith("r6.evolution.")));
  assert.deepEqual(outsideLedger(saved.snapshot.world.attributes),outsideLedger(unchanged.world.attributes));
});

async function arm(audit:boolean,limits=false){
  const x=await setup(audit,limits), e=x.candidate.engine;
  const register=preparePracticeChange(x.t,e,line,actor,method,"shadow","before-choice",e.nowMs+MINUTE);
  const result=await commitPracticeChange(x.t,x.store,register,2);
  if(result.status!=="committed")assert.fail("shadow did not commit");
  return {...x,live:result.engine};
}

test("先锁预报，再看同一本人的真实结果；闭馆反例、完成和近邻都保留，原世界逐条相同",async()=>{
  const a=await arm(true), b=await arm(false), close=at(9,18), start=at(9,17,25);
  assert.equal(readPracticeShadows(a.live.snapshot()).noPrediction.length,1);
  through(a.live,start);
  const before=readPracticeShadows(a.live.snapshot()), early=before.records.find(r=>r.forecast.root==="shiori/a-109")!;
  assert.equal(early.result,"unknown");
  assert.equal(early.forecast.frozenContext.at,start);
  assert.equal(early.outcomeAfter,null);
  assert.equal(early.forecast.predictedBefore?.by,start+50*MINUTE);
  a.live.setPaused(true);
  a.live.advanceOnline(120*MINUTE);
  assert.equal(a.live.nowMs,start);
  const recovered=a.t.restore(a.live.snapshot());
  recovered.setPaused(false);
  through(recovered,at(14,0));
  through(b.live,at(14,0));
  const snap=recovered.snapshot(), compare=b.live.snapshot(), observed=readPracticeShadows(snap);
  const miss=observed.records.find(r=>r.forecast.root===early.forecast.root)!;
  assert.deepEqual(miss.forecast,early.forecast);
  assert.equal(miss.outcomeAfter?.at,close);
  assert.equal(miss.outcomeAfter?.reason,"closed");
  assert.equal(miss.result,"counterexample");
  assert.deepEqual(observed.records.filter(r=>r.result==="supports").map(r=>r.forecast.root),["shiori/a-142","shiori/a-221","shiori/a-264"]);
  assert.equal(observed.records.filter(r=>r.result==="excluded"&&!r.forecast.predictedBefore).length,4);
  assert.ok(observed.records.every(r=>r.forecast.actor===actor&&r.forecast.branch===line.id&&r.forecast.frozenContext.at>at(8,16,40)));
  // All physical, conversational, diary and scheduler state stays equal.
  const world=(s:typeof snap)=>({...s.world,ruleset:"control",attributes:Object.fromEntries(Object.entries(s.world.attributes)
    .filter(([k])=>!k.startsWith("r6.evolution.")))});
  const metadata=new Set([evolutionCommand,evolutionNote,"r-series.commit","r-series.committed",predictionNote]);
  assert.deepEqual(world(snap),world(compare));
  assert.deepEqual(snap.clock,compare.clock);
  assert.deepEqual(snap.journal.filter(row=>!metadata.has(row.id)),compare.journal.filter(row=>!metadata.has(row.id)));
  assert.deepEqual(readPracticeShadows(a.t.restore(snap).snapshot()),observed);

  const stamp=early.forecast.frozenContext.journalCursor, prediction=snap.journal[stamp]!, begun=snap.journal[stamp+1]!;
  assert.equal(prediction.id,predictionNote);
  assert.equal(begun.id,"life.action");
  const late=snap.journal.map((row,i)=>i===stamp?begun:i===stamp+1?prediction:row);
  assert.throws(()=>a.t.restore({...snap,journal:late}),/影子预测不在/u);
});

test("中途另开分支或撤回，旧预报只剩未观察；不补写已过的机会",async()=>{
  const x=await arm(true), e=x.live, start=at(9,17,25), root="shiori/a-109";
  through(e,start);
  const old=e.snapshot(), child=x.t.restore(old);
  bindRecollectionBranch(child,"life-"+"3".padStart(32,"0"));
  through(child,at(10,16,40));
  const forked=readPracticeShadows(x.t.restore(child.snapshot()).snapshot());
  assert.equal(forked.records.find(r=>r.forecast.root===root)?.unknownBecause,"branch_changed");
  assert.equal(forked.records.some(r=>r.forecast.root==="shiori/a-142"),false);

  x.load(e);
  const request=preparePracticeChange(x.t,e,line,actor,method,"withdraw","review-withdrawn",e.nowMs+MINUTE);
  const receipt=await commitPracticeChange(x.t,x.store,request,3);
  if(receipt.status!=="committed")assert.fail("shadow withdrawal did not commit");
  through(receipt.engine,at(10,16,40));
  const stopped=readPracticeShadows(x.t.restore(receipt.engine.snapshot()).snapshot());
  assert.equal(stopped.records.find(r=>r.forecast.root===root)?.unknownBecause,"withdrawn");
  assert.equal(stopped.records.some(r=>r.forecast.root==="shiori/a-142"),false);
  // The real closed library still interrupts the real action in both worlds.
  for(const after of [child,receipt.engine])assert.ok(after.historyBetween(start,at(10,17),new Set(["life.action"]))
    .some(r=>{const f=r.payload as Fact;return f.actor===actor&&f.serial===109&&f.phase==="fail"&&f.reason==="closed";}));
  assert.equal(e.nowMs,start);
});

test("已发生且事先预报的本人反例才可收窄：下一次真实晚读合规排除，原反例和原选择保留",async()=>{
  const x=await arm(true,true), plain=x.live;
  through(plain,at(9,17,25));
  x.load(plain);
  const early=preparePracticeChange(x.t,plain,line,actor,method,"narrow","too-early",plain.nowMs+MINUTE);
  await assert.rejects(commitPracticeChange(x.t,x.store,early,3),/缺少已预报、后发生/u);
  through(plain,at(9,18));
  const before=plain.snapshot(), prior=latest(plain);
  const oldRow=readPracticeShadows(before).records.find(r=>r.result==="counterexample")!;
  x.load(plain);
  const revise=preparePracticeChange(x.t,plain,line,actor,method,"narrow","boundary",plain.nowMs+MINUTE);
  const changed=await commitPracticeChange(x.t,x.store,revise,4);
  if(changed.status!=="committed")assert.fail("revision did not commit");
  const newRule=latest(changed.engine);
  assert.equal(newRule.status,"candidate");
  assert.notEqual(newRule.proposalId,prior.proposalId);
  assert.equal(newRule.parent,prior.transactionId);
  assert.deepEqual(newRule.amendment,{root:oldRow.forecast.root,ruleRevision:prior.transactionId,began:at(9,17,25),failed:at(9,18),
    announcedClose:at(9,17,30)});
  assert.deepEqual(newRule.evidence,prior.evidence);
  assert.deepEqual(changed.engine.snapshot().journal.slice(0,before.journal.length),before.journal);

  const ready=preparePracticeChange(x.t,changed.engine,line,actor,method,"shadow","new-boundary",plain.nowMs+MINUTE);
  const next=await commitPracticeChange(x.t,x.store,ready,5);
  if(next.status!=="committed")assert.fail("narrowed shadow did not commit");
  const newShadow=latest(next.engine), turns=[plain,next.engine], later=at(10,17,25);
  for(const e of turns){
    through(e,at(10,16,39));
    // Controlled venue hold/appointment. The actual engine, not the hypothesis,
    // admits the run and later records the closed public gate.
    e.runBehavior("test.venue-hold",null);
    through(e,later);
    e.runBehavior("test.later-reading",null);
  }
  const following=(e:SimulationEngine)=>readPracticeShadows(e.snapshot()).records.find(r=>r.forecast.frozenContext.at===later)!;
  assert.equal(following(plain).result,"unknown");
  assert.equal(following(next.engine).result,"excluded");
  assert.equal(following(next.engine).forecast.excludedBy,"announced-closing");
  assert.equal(following(next.engine).outcomeAfter,null);
  for(const e of turns)through(e,at(10,18));
  const sameAct=following(plain), excluded=following(next.engine);
  assert.equal(sameAct.result,"counterexample");
  assert.equal(excluded.result,"excluded");
  assert.notEqual(sameAct.forecast.root,oldRow.forecast.root);
  assert.equal(excluded.forecast.ruleRevision,newShadow.transactionId);
  assert.deepEqual(sameAct.outcomeAfter,excluded.outcomeAfter);
  assert.equal(excluded.outcomeAfter?.phase,"fail");
  const newer=readPracticeShadows(x.t.restore(next.engine.snapshot()).snapshot());
  assert.deepEqual(newer.records.find(r=>r.forecast.episodeId===oldRow.forecast.episodeId),oldRow);
  assert.ok(newer.records.some(r=>r.result==="supports"&&r.forecast.ruleRevision===newShadow.transactionId));
  const facts=(e:SimulationEngine)=>e.historyBetween(0,e.nowMs,new Set(["life.action","life.resource","story.fact","life.decision"]));
  assert.deepEqual(facts(plain),facts(next.engine));
  assert.deepEqual(plain.snapshot().world.random,next.engine.snapshot().world.random);
});

test("公告窗口沿父地点收窄，结束刚好撞关门也不算；隔天的连续开放段能跨日",()=>{
  const hours=[[475,1050],[430,1080]] as const, atFinish=at(9,16,55);
  assert.equal(nextAnnouncedClosing(hours,atFinish),at(9,17,30));
  assert.equal(enoughAnnouncedOpening(hours,35,atFinish-1),true);
  assert.equal(enoughAnnouncedOpening(hours,35,atFinish),false);
  assert.equal(enoughAnnouncedOpening(hours,35,at(9,18)),false);
  assert.equal(nextAnnouncedClosing([[1200,360]],at(9,23)),at(10,6));
  assert.equal(enoughAnnouncedOpening([[1200,360]],35,at(9,23,50)),true);
});

test("保护身份和他人；拒绝旧版本、未绑定分支和事后补写影子",async()=>{
  const x=await setup(), e=x.candidate.engine, {t}=x;
  const op={actor,target,op:"shadow",baseRevision:1};
  assert.throws(()=>e.runBehavior(evolutionCommand,json({...op,target:"identity"})),/身份、历史/u);
  assert.throws(()=>e.runBehavior(evolutionCommand,json({...op,actor:"lead"})),/基础版本/u);
  assert.throws(()=>e.runBehavior(evolutionCommand,json({...op,bias:200})),/身份、历史/u);
  assert.throws(()=>e.runBehavior(evolutionCommand,json({...op,baseRevision:0})),/基础版本/u);
  const fork={id:"life-"+"2".padStart(32,"0"),parent:line.id,forkAt:e.nowMs};
  const child=t.restore(e.snapshot()); bindRecollectionBranch(child,fork.id);
  assert.throws(()=>preparePracticeChange(t,child,fork,actor,method,"shadow","old",child.nowMs+MINUTE),/当前时间线没有/u);
  assert.throws(()=>preparePracticeChange(t,child,line,actor,method,"shadow","old",child.nowMs+MINUTE),/活动分支/u);
  // A real closed-door failure has already happened when this shadow is requested.
  through(e,at(9,18));
  x.load(e);
  const delayed=preparePracticeChange(t,e,line,actor,method,"shadow","late",e.nowMs+MINUTE);
  await assert.rejects(commitPracticeChange(t,x.store,delayed,6),/已有反证/u);
  assert.equal(x.writes(),1);
  assert.equal(latest(e).status,"candidate");
  through(e,at(16,16,41));
  assert.throws(()=>e.runBehavior(evolutionCommand,json(op)),/仍有效/u);
});

test("存档漏一份决定或伪造一条亲历都不能恢复",async()=>{
  const {t,candidate}=await setup();
  const s=candidate.engine.snapshot(), i=s.journal.findIndex(r=>r.id===evolutionNote);
  assert.ok(i>0);
  assert.throws(()=>t.restore({...s,journal:s.journal.filter((_,j)=>i!==j)}),/演化存档/u);
  const row=s.journal[i]!, decision=row.payload as unknown as EvolutionDecision;
  const bogus={...decision,evidence:[{...decision.evidence[0],root:"lead/a-31"},...decision.evidence.slice(1)]};
  const journal=s.journal.map((r,j)=>j===i?{...row,payload:json(bogus)}:r);
  assert.throws(()=>t.restore({...s,journal,world:{...s.world,attributes:{...s.world.attributes,["r6.evolution.shiori"]:json({[target]:bogus})}}}),/演化存档/u);
});
