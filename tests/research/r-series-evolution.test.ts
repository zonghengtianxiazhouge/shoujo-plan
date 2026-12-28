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
type Setup=Awaited<ReturnType<typeof setup>>;
const decide=(x:Setup,engine:SimulationEngine,op:"shadow"|"withdraw"|"narrow",id:string)=>
  preparePracticeChange(x.t,engine,line,actor,method,op,id,engine.nowMs+MINUTE);
async function advanceRule(x:Setup,e:SimulationEngine,op:"shadow"|"withdraw"|"narrow",id:string,time:number){
  const request=decide(x,e,op,id);
  const result=await commitPracticeChange(x.t,x.store,request,time);
  assert.ok(result.status==="committed");
  return {...result,request};
}
async function arm(audit:boolean,limits=false){
  const x=await setup(audit,limits);
  const {engine:live}=await advanceRule(x,x.candidate.engine,"shadow","before-choice",2);
  return {...x,live};
}

test("候选、影子、撤回：三次交易同一原案；重放不重写物理状态",async()=>{
  const x=await setup(),base=x.e.snapshot();
  const staged=x.candidate.engine,proposal=latest(staged);
  assert.deepEqual([proposal.status,proposal.branch,proposal.lineage,proposal.baseRevision],
    ["candidate",line.id,interactionView(x.e).timeline,0]);
  assert.equal(proposal.baseDossierVersion,x.t.options.personaDossiers![actor]!.version);
  assert.deepEqual(proposal.evidence.map(row=>row.root),["shiori/a-31","shiori/a-67"]);
  assert.equal(proposal.expiresAt-proposal.effectiveAt,7*DAY_MS);
  const start=await advanceRule(x,staged,"shadow","observe",2);
  const active=latest(start.engine);
  assert.deepEqual([active.status,active.parent],["shadow",proposal.transactionId]);
  assert.deepEqual(await commitPracticeChange(x.t,x.store,start.request,3),{status:"replayed",receipt:start.receipt});
  await advanceRule(x,start.engine,"withdraw","stop",4);
  const saved=readRuntimeCache(x.store.read()).snapshot;
  const resumed=x.t.restore(saved),off=latest(resumed);
  assert.deepEqual([off.status,off.revision,off.proposalId,x.writes()],["revoked",3,proposal.proposalId,3]);
  const lines=resumed.historyBetween(0,resumed.nowMs,new Set([evolutionNote]));
  assert.deepEqual(lines.map(r=>(r.payload as unknown as EvolutionDecision).status),["candidate","shadow","revoked"]);
  const nonLedger=(snapshot:typeof base)=>({
    clock:snapshot.clock,random:snapshot.world.random,events:snapshot.world.events,
    history:snapshot.journal.slice(0,base.journal.length),
    attributes:Object.fromEntries(Object.entries(snapshot.world.attributes).filter(([k])=>!k.startsWith("r6.evolution.")))
  });
  assert.deepEqual(nonLedger(saved),nonLedger(base));
});

const begin=at(9,17,25),root="shiori/a-109";
const projection=(e:SimulationEngine)=>readPracticeShadows(e.snapshot()).records.find(r=>r.forecast.root===root)!;

test("先留预测，后见闭馆；暂停和重开都不补写，也不改变同期世界",async()=>{
  const a=await arm(true),b=await arm(false);
  assert.equal(readPracticeShadows(a.live.snapshot()).noPrediction.length,1);
  through(a.live,begin);
  const early=projection(a.live);
  assert.deepEqual([early.result,early.forecast.frozenContext.at,early.outcomeAfter,early.forecast.predictedBefore?.by],
    ["unknown",begin,null,begin+50*MINUTE]);
  a.live.setPaused(true);a.live.advanceOnline(120*MINUTE);
  assert.equal(a.live.nowMs,begin);
  const recovered=a.t.restore(a.live.snapshot());
  recovered.setPaused(false);
  for(const sim of [recovered,b.live])through(sim,at(14,0));
  const miss=projection(recovered);
  assert.deepEqual(miss.forecast,early.forecast);
  assert.deepEqual([miss.result,miss.outcomeAfter?.at,miss.outcomeAfter?.reason],["counterexample",at(9,18),"closed"]);
  const snap=recovered.snapshot(),compare=b.live.snapshot(),observed=readPracticeShadows(snap);
  const roots=observed.records.filter(r=>r.result==="supports").map(r=>r.forecast.root);
  assert.deepEqual(roots,["shiori/a-142","shiori/a-221","shiori/a-264"]);
  assert.equal(observed.records.filter(r=>r.result==="excluded"&&!r.forecast.predictedBefore).length,4);
  for(const {forecast} of observed.records){
    assert.deepEqual([forecast.actor,forecast.branch],[actor,line.id]);
    assert.ok(forecast.frozenContext.at>at(8,16,40));
  }
  // All physical, conversational, diary and scheduler state stays equal.
  const world=(s:typeof snap)=>({...s.world,ruleset:"control",attributes:Object.fromEntries(Object.entries(s.world.attributes)
    .filter(([k])=>!k.startsWith("r6.evolution.")))});
  const metadata=new Set([evolutionCommand,evolutionNote,"r-series.commit","r-series.committed",predictionNote]);
  assert.deepEqual(world(snap),world(compare));
  assert.deepEqual(snap.clock,compare.clock);
  assert.deepEqual(snap.journal.filter(row=>!metadata.has(row.id)),compare.journal.filter(row=>!metadata.has(row.id)));
  assert.deepEqual(readPracticeShadows(a.t.restore(snap).snapshot()),observed);
  const i=early.forecast.frozenContext.journalCursor;
  const reordered={...snap,journal:[...snap.journal]};
  assert.deepEqual(snap.journal.slice(i,i+2).map(row=>row.id),[predictionNote,"life.action"]);
  reordered.journal.splice(i,2,snap.journal[i+1]!,snap.journal[i]!);
  assert.throws(()=>a.t.restore(reordered),/影子预测不在/);
});

test("中途改线或撤回都中止观察，但闭馆仍使真实行动失败",async()=>{
  const x=await arm(true);
  through(x.live,begin);x.load(x.live);
  const child=x.t.restore(x.live.snapshot());
  bindRecollectionBranch(child,"life-"+"3".padStart(32,"0"));
  const stopped=await advanceRule(x,x.live,"withdraw","withdraw",3);
  for(const [e,reason] of [[child,"branch_changed"],[stopped.engine,"withdrawn"]] as const){
    through(e,at(10,16,40));
    const resumed=x.t.restore(e.snapshot());
    assert.equal(projection(resumed).unknownBecause,reason);
    assert.ok(!readPracticeShadows(resumed.snapshot()).records.some(r=>r.forecast.root==="shiori/a-142"));
    const actions=e.historyBetween(begin,at(10,17),new Set(["life.action"])).map(row=>row.payload as Fact);
    assert.ok(actions.some(f=>f.actor===actor&&f.serial===109&&f.phase==="fail"&&f.reason==="closed"));
  }
  assert.equal(x.live.nowMs,begin);
});

test("收窄边界只根据已经发生的反例，排除下一次公告闭馆前的晚读",async()=>{
  const x=await arm(true,true),plain=x.live;
  through(plain,begin);x.load(plain);
  await assert.rejects(advanceRule(x,plain,"narrow","early",3),/缺少已预报、后发生/);
  through(plain,at(9,18));x.load(plain);
  const prior=latest(plain),before=plain.snapshot(),oldRow=projection(plain);
  const changed=await advanceRule(x,plain,"narrow","boundary",4);
  const newRule=latest(changed.engine);
  assert.equal(newRule.status,"candidate");
  assert.notEqual(newRule.proposalId,prior.proposalId);
  assert.equal(newRule.parent,prior.transactionId);
  assert.deepEqual(newRule.amendment,{root:oldRow.forecast.root,ruleRevision:prior.transactionId,began:at(9,17,25),failed:at(9,18),
    announcedClose:at(9,17,30)});
  assert.deepEqual(newRule.evidence,prior.evidence);
  assert.deepEqual(changed.engine.snapshot().journal.slice(0,before.journal.length),before.journal);
  const next=await advanceRule(x,changed.engine,"shadow","next",5);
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
  const excluded=following(next.engine);
  assert.deepEqual([following(plain).result,excluded.result,excluded.forecast.excludedBy,excluded.outcomeAfter],
    ["unknown","excluded","announced-closing",null]);
  for(const e of turns)through(e,at(10,18));
  const sameAct=following(plain),after=following(next.engine);
  assert.deepEqual([sameAct.result,after.result,after.forecast.ruleRevision],["counterexample","excluded",newShadow.transactionId]);
  assert.notEqual(sameAct.forecast.root,oldRow.forecast.root);
  assert.deepEqual(sameAct.outcomeAfter,after.outcomeAfter);
  assert.equal(after.outcomeAfter?.phase,"fail");
  assert.deepEqual(projection(x.t.restore(next.engine.snapshot())),oldRow);
  assert.ok(readPracticeShadows(next.engine.snapshot()).records.some(r=>r.result==="supports"&&r.forecast.ruleRevision===newShadow.transactionId));
  const log=(e:SimulationEngine)=>e.historyBetween(0,e.nowMs,new Set(["life.action","life.resource","story.fact","life.decision"]));
  assert.deepEqual(log(plain),log(next.engine));
  assert.deepEqual(plain.snapshot().world.random,next.engine.snapshot().world.random);
});

test("有效营业时间取父子交集，恰好闭馆和差 1ms 分开判断",()=>{
  const hours=[[475,1050],[430,1080]] as const,end=at(9,16,55);
  assert.equal(nextAnnouncedClosing(hours,end),end+35*MINUTE);
  assert.deepEqual([end-1,end,end+1,at(9,18)].map(now=>enoughAnnouncedOpening(hours,35,now)),[true,false,false,false]);
  const overnight=[[1200,360]] as const;
  assert.equal(nextAnnouncedClosing(overnight,at(9,23)),at(10,6));
  assert.ok(enoughAnnouncedOpening(overnight,35,at(9,23,50)));
});

test("演化案权限：拒绝越权、错基础修订号、换线和已有反证",async()=>{
  const x=await setup(),e=x.candidate.engine;
  const op={actor,target,op:"shadow",baseRevision:1};
  for(const [patch,why] of [[{target:"identity"},/身份、历史/],[{actor:"lead"},/基础版本/],
    [{bias:200},/身份、历史/],[{baseRevision:0},/基础版本/]] as const)
    assert.throws(()=>e.runBehavior(evolutionCommand,json({...op,...patch})),why);
  const fork={id:"life-"+"2".repeat(32),parent:line.id,forkAt:e.nowMs};
  const child=x.t.restore(e.snapshot());bindRecollectionBranch(child,fork.id);
  for(const [origin,error] of [[fork,/当前时间线没有/],[line,/活动分支/]] as const)
    assert.throws(()=>preparePracticeChange(x.t,child,origin,actor,method,"shadow","foreign",child.nowMs+MINUTE),error);
  through(e,at(9,18));x.load(e);
  await assert.rejects(advanceRule(x,e,"shadow","late",6),/已有反证/);
  assert.deepEqual([x.writes(),latest(e).status],[1,"candidate"]);
  through(e,at(16,16,41));
  assert.throws(()=>e.runBehavior(evolutionCommand,json(op)),/仍有效/);
});

test("决策缺失、账本和日志同步伪造都不能重开",async()=>{
  const {t,candidate}=await setup(),e=candidate.engine;
  const raw=e.snapshot(),i=raw.journal.findIndex(r=>r.id===evolutionNote);
  assert.ok(i>0);
  const missing={...raw,journal:[...raw.journal]};
  missing.journal.splice(i,1);
  assert.throws(()=>t.restore(missing),/演化存档/);
  const forged={...structuredClone(raw),journal:[...raw.journal]},decision=latest(e);
  const wrong={...decision,evidence:decision.evidence.map((r,n)=>n?r:{...r,root:"lead/a-31"})};
  forged.journal[i]={...raw.journal[i]!,payload:json(wrong)};
  forged.world.attributes["r6.evolution.shiori"]=json({[target]:wrong});
  assert.throws(()=>t.restore(forged),/演化存档/);
});
