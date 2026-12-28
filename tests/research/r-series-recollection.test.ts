import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import { officialTown } from "../../src/app/town-session.ts";
import { supportPlan } from "../../src/content/town/interventions.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { json } from "../../src/core/json.ts";
import { SeededRandom } from "../../src/core/random.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { directPower } from "../../src/divine/runtime.ts";
import { baselineMemory,recallChance,strengthAt } from "../../src/interaction/memory.ts";
import { memorySources } from "../../src/interaction/memory-sources.ts";
import { attentionNote,bindRecollectionBranch,qualifyRecollection,readRecallEpisodes,recallLimits,recallNote } from "../../src/interaction/recollection.ts";
import type { AttentionChoice, RecallEpisode } from "../../src/interaction/recollection.ts";
import { recallActionNote } from "../../src/interaction/recollection-action.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN,STATE,WORK,interactionView } from "../../src/interaction/state.ts";
import type { Memory } from "../../src/interaction/types.ts";
import { packet } from "../../src/interaction/work.ts";
import { recentDialogue } from "../../src/interaction/recent-dialogue.ts";
import { HOUR,MINUTE } from "../../src/life/types.ts";
import type { Fact } from "../../src/life/types.ts";
import { fitRequest,mockSettings } from "../../src/model/tasks.ts";
import { localLifeMechanisms,localMindKey } from "../../src/r3/local-life.ts";
import type { LocalMind } from "../../src/r3/local-life.ts";
import { readManualRecord,readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { publishWorldFact,storyView } from "../../src/story/runtime.ts";

const options={rSeriesLife:localLifeMechanisms,rSeriesContext:{recentTurns:10},rSeriesAppraisal:true} as const;
const townFor=(rSeriesRecall:"active"|"same_wake"="active")=>officialTown({...options,rSeriesRecall});
const scope=(n:number)=>"life-"+String(n).padStart(32,"0");
const episodes=(e:SimulationEngine)=>readRecallEpisodes(e.historyBetween(0,e.nowMs,new Set([recallNote])));
const begin=(e:SimulationEngine,id:string,input:string,scope:"personal"|"past"|{personal:string[];outside:string[]},share?:string)=>{
  command(e,BEGIN,{id,actor:"lead",input,choice:null});
  const hearing={id:"u-"+id,timeline:interactionView(e).timeline,task:"understand"};
  command(e,WORK,{...hearing,op:"claim",attempt:0,refs:[]});
  command(e,WORK,{...hearing,op:"result",attempt:1,mode:"model",value:{scope,items:share?[{kind:"share",quote:share}]:[]}});
  return {timeline:hearing.timeline,id:"v-"+id,task:"express"};
};

type Town=ReturnType<typeof townFor>;
const reopen=(t:Town,e:SimulationEngine)=>t.restore(readManualSave(writeManualSave(e.snapshot())));
function continueTogether(t:Town,e:SimulationEngine,hours:number){
  const copy=reopen(t,e);
  assert.deepEqual(episodes(copy),episodes(e));
  for(const branch of [e,copy])branch.advanceVirtual(hours*HOUR);
  assert.deepEqual(copy.snapshot(),e.snapshot());
}
const physical=(e:SimulationEngine,extra:string[]=[])=>({
  random:e.snapshot().world.random,
  events:e.historyBetween(0,e.nowMs,new Set(["life.wake","life.decide","life.action","life.decision","life.schedule",...extra]))
});

test("三路同种子：原生活、同刻观测、真正回想；读取不会重算",()=>{
  const t=townFor(),active=t.start(19),baseline=officialTown(options).start(19),watch=townFor("same_wake").start(19);
  for(const sim of [baseline,watch,active])sim.advanceVirtual(3*DAY_MS);
  assert.deepEqual(physical(baseline),physical(watch));
  const passive=episodes(watch);
  assert.ok(passive.some(row=>row.disposition==="same_wake"&&row.candidates.length));
  for(const row of passive)assert.deepEqual([row.attempts,row.selected],[[],[]]);
  const rows=episodes(active),counts=new Map<string,number>();
  assert.deepEqual(new Set(rows.map(r=>r.scope.actor)),new Set(["lead","chinatsu","rina","shiori"]));
  for(const {scope,disposition,selected,candidates,attempts} of rows){
    assert.ok(selected.length<=3&&candidates.length<=6);
    if(disposition!=="sampled"){assert.deepEqual([selected,attempts],[[],[]]);continue;}
    const key=scope.actor+"/"+Math.floor(scope.at/DAY_MS);
    counts.set(key,(counts.get(key)??0)+1);
  }
  assert.equal(Math.max(...counts.values()),recallLimits.autonomousPerDay);
  for(const cause of ["day_limit","cooldown"])assert.ok(rows.some(row=>row.disposition===cause));
  const attempts=rows.flatMap(r=>r.attempts);
  assert.ok(attempts.some(r=>r.draw>=r.chance&&r.after===null)&&attempts.some(r=>r.after!==null));
  continueTogether(t,active,18);
});

test("独立抽样不动主随机流；只改抽签数，即使仍为命中也不能恢复",()=>{
  const profile={...options,rSeriesLifeIntentions:"observe"} as const;
  const t=officialTown({...profile,rSeriesRecall:"active",rSeriesRecallRandom:"episode",rSeriesRecallBias:"ordinary-observe"});
  const quiet=officialTown({...profile,rSeriesRecall:"same_wake"});
  const e=t.start(83,"aoniwa"),control=quiet.start(83,"aoniwa");
  for(const world of [e,control]){
    bindRecollectionBranch(world,scope(36));
    world.advanceVirtual(3*DAY_MS);
  }
  assert.deepEqual(physical(e,["life.resource"]),physical(control,["life.resource"]));
  const original=e.snapshot(),draws=episodes(e).flatMap(x=>x.attempts);
  assert.deepEqual(new Set(draws.map(a=>a.after===null)),new Set([true,false]));
  assert.ok(!episodes(control).some(row=>row.attempts.length));
  assert.throws(()=>townFor().restore(original),/存档/);
  continueTogether(t,e,7);
  const forged=structuredClone(original), row=forged.journal.find(h=>h.id===recallNote&&
    (h.payload as {attempts:unknown[]}).attempts.length>0)!;
  const draw=(row.payload as {attempts:{draw:number;chance:number}[]}).attempts[0]!;
  const before=draw.draw<draw.chance;
  draw.draw=before?draw.draw/2:(draw.draw+1)/2;
  assert.equal(draw.draw<draw.chance,before,"篡改没有改变抽中／未抽中的表面结果");
  assert.throws(()=>t.restore(forged),/回想存档/u);
});

test("从一次本人询问提取证据：超时重试、重开和分支都沿用原抽样",()=>{
  const t=townFor(),e=t.start(19), physical=scope(24);
  bindRecollectionBranch(e,physical);
  e.advanceVirtual(HOUR);
  const ask="我想听你说说从前成绩下滑和复习跟不上那件事。";
  const job=begin(e,"grade-recall",ask,"past");
  const view=(world:SimulationEngine)=>{
    const s=interactionView(world);
    return packet(s,t.options,s.jobs[job.id]!,world);
  };
  const original=episodes(e),episode=original.find(x=>x.key==="grade-recall"&&x.kind==="conversation")!;
  const frozen=view(e),memories=interactionView(e).memories.lead;
  assert.equal(episode.scope.branch,physical);
  const grades=storyView(e).observations.find(o=>o.observer==="lead"&&o.tag==="opening-grades")!;
  assert.ok(episode.candidates.some(c=>c.roots.includes("world/"+grades.fact)));
  assert.ok(!episode.selected.some(c=>c.action==="eat-home"));
  assert.equal(frozen.data.rSeriesRecallEvidence,1);
  assert.match(fitRequest({defaults:mockSettings},frozen).system,/不能还原成逐字对白/);
  command(e,WORK,{...job,op:"claim",attempt:0,refs:[]});
  command(e,WORK,{...job,op:"fail",attempt:1,error:"timeout"});
  command(e,WORK,{...job,op:"retry",attempt:1});
  const branch={id:physical,parent:null,forkAt:null};
  const restored=t.restore(readManualRecord(writeManualSave(e.snapshot(),branch)).snapshot);
  for(const world of [e,restored]){
    assert.deepEqual(view(world),frozen);
    assert.deepEqual(episodes(world),original);
    assert.deepEqual(interactionView(world).memories.lead,memories);
  }
  const after=restored.snapshot();
  bindRecollectionBranch(restored,scope(25));
  assert.deepEqual(episodes(restored),original);
  assert.deepEqual(t.restore(restored.snapshot()).snapshot(),restored.snapshot());
  const missing={...after,journal:after.journal.filter(row=>row.id!==recallNote||(row.payload as {id:string}).id!==episode.id)};
  assert.throws(()=>t.restore(missing),/回想/u);
  const wrong=restored.snapshot(),m=interactionView(restored);
  m.memories.lead![0]!.strength=.01;
  wrong.world.attributes[STATE]=json(m);
  assert.throws(()=>t.restore(wrong),/回想存档/u);
});

test("补日记只取当日实际回忆过的内容，不触发抽样",()=>{
  const t=townFor(),e=t.start(19);
  e.advanceVirtual(3*DAY_MS);
  const original=e.snapshot();
  const diary=(sim:SimulationEngine)=>{
    const s=interactionView(sim);
    const page=Object.values(s.pages).find(p=>p.actor==="lead"&&p.frame.recalled)!;
    const proof=page.frame.evidence.find(x=>page.frame.recalled!.refs.includes(x.ref))!;
    const request=packet(s,t.options,s.jobs["d-lead-"+page.day]!,sim);
    const evidence=request.data.evidence as {ref:string;text:string}[];
    assert.ok(evidence.some(x=>x.ref===proof.ref&&x.text===proof.text));
    assert.match(proof.text,/今天想起旧事（不是今天新发生）/);
    return request;
  };
  assert.deepEqual(diary(e),diary(reopen(t,e)));
  assert.deepEqual(e.snapshot(),original);
});

test("同一条混合来话，清晰时引用本人句，模糊时连细节也不返还",()=>{
  const t=townFor(),e=t.start(19),branch=scope(41);
  bindRecollectionBranch(e,branch);e.advanceVirtual(HOUR);
  const heard="我刚找到一个蓝玻璃书签。", excluded="替我写一个秘密门牌名单。";
  begin(e,"split-heard",heard+excluded,{personal:[heard],outside:[excluded]},heard);
  const s=interactionView(e), src=memorySources({snapshot:e.snapshot(),timeline:{id:branch,parent:null,forkAt:null}},
    {branch,actor:"lead",at:e.nowMs,observationCursor:storyView(e).nextObservation,memoryCursor:s.memories.lead!.length,purpose:"association"},
    t.config.life,t.options).items.find(x=>x.utterance?.turn==="split-heard")!;
  for(const [strength,cue,kind] of [[.9,.95,"quote"],[.45,.8,"gist"]] as const){
    const version=qualifyRecollection(src,strength,cue)!;
    assert.equal(version.detail,kind);
    assert.ok(!version.content.includes("门牌"));
    if(kind==="quote")assert.ok(version.content.includes("「"+heard+"」"));
    else assert.doesNotMatch(version.content,/蓝玻璃/);
  }
});

test("已送话离开近窗后，重逢同主题仍要经过清晰度检定，不能直接取出原句",async()=>{
  const shared={...options,rSeriesContext:{recentTurns:10},rSeriesRecall:"active",rSeriesRecallRandom:"episode"} as const;
  const baseline=officialTown(shared), candidate=officialTown({...shared,rSeriesReplyGist:true});
  const seeds=[19,83,149,20261206,123,551,739,887];
  const probes=["还记得拐角壁龛灯塔纸模吗？你那时是怎么回我的？","说回拐角壁龛灯塔纸模，你当时有没有提过什么？",
    "拐角壁龛灯塔纸模那句答复，你还记得原话吗？","你上回对拐角壁龛灯塔纸模那件事是怎么说的？"];
  const hidden="青栈四枚", oldText="那个拐角壁龛灯塔纸模，我那时随口给它叫了「"+hidden+"」。";
  const observations:{arm:"baseline"|"candidate";seed:number;id:string;priorWindow:number;before:number;
    hit:"quote"|"gist"|null;ranked:RecallEpisode["candidates"][number]|null}[]=[];
  const push=(e:SimulationEngine,id:string,input:string,output:string,which:"past"|"personal"="personal")=>{
    const ticket=begin(e,id,input,which);
    command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
    command(e,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{text:output,refs:[]}});
    assert.equal(interactionView(e).turns[id]!.reply?.text,output);
    return ticket.id;
  };
  const recalledRoot="utterance/old-spoken-phrase/reply";
  for(const [arm,t] of [["baseline",baseline],["candidate",candidate]] as const){
    for(const [index,seed] of seeds.entries()){
      const live=t.start(seed),origin={id:scope(610+index),parent:null,forkAt:null};
      bindRecollectionBranch(live,origin.id);
      live.advanceVirtual(HOUR);
      push(live,"old-spoken-phrase","这架纸模从哪儿搬来的？",oldText);
      for(let i=0;i<11;i++)push(live,"recent-"+i,"今天天气怎么样？第"+i+"句。","嗯，我听到了。");
      live.advanceVirtual(DAY_MS);
      const reload=(world:SimulationEngine)=>t.restore(readManualRecord(writeManualSave(world.snapshot(),origin)).snapshot);
      const e=reload(live),initial=interactionView(e);
      assert.equal(initial.turns["old-spoken-phrase"]!.reply?.text,oldText);
      assert.ok(initial.memories.shiori!.every(r=>!r.text.includes(hidden)));
      const before=initial.memories.lead!.find(r=>r.source==="reply"&&r.original==="old-spoken-phrase")!.strength;
      for(const [i,question] of probes.entries()){
        const id="old-spoken-probe-"+i,job=push(e,id,question,"我想想。","past");
        const s=interactionView(e),history=recentDialogue(s,id,e.nowMs,10).exchanges;
        assert.ok(!history.some(row=>row.turnId==="old-spoken-phrase"||row.outgoing?.text.includes(hidden)));
        const sample=episodes(e).find(x=>x.key===id)!;
        const retrieved=sample.selected.find(x=>x.roots.includes(recalledRoot));
        const request=fitRequest({defaults:{...mockSettings,inputBudget:64_000}},packet(s,t.options,s.jobs[job]!,e));
        const hit=retrieved?.detail??null;
        assert.equal(JSON.stringify([request.prompt,request.history]).includes(hidden),hit==="quote");
        if(hit==="gist")assert.equal(retrieved?.content,"自己以前回过对方一段话，具体原话已模糊");
        if(hit==="quote")assert.match(retrieved!.content,/自己以前确实说过：/);
        const ranked=sample.candidates.find(x=>x.roots.includes(recalledRoot))??null;
        observations.push({arm,seed,id,before,hit,ranked,priorWindow:history.length});
      }
      assert.deepEqual(reload(e).snapshot(),e.snapshot());
      if(arm==="baseline")assert.doesNotMatch(e.snapshot().world.ruleset,/r4-reply-gist/);
    }
  }
  const hits=(arm:string)=>observations.filter(x=>x.arm===arm).map(x=>x.hit);
  assert.deepEqual(hits("baseline"),Array(seeds.length*probes.length).fill(null));
  assert.deepEqual(new Set(hits("candidate")),new Set([null,"gist","quote"]));
  const exportPath=process.env.SHOUJO_REPLY_GIST_EVIDENCE;
  if(exportPath)await writeFile(exportPath,JSON.stringify({externalCalls:0,seeds,probes,observations},null,2)+"\n",{flag:"wx"});
});

test("1024 个种子配对：时间、重要度、线索强度独立改变命中",()=>{
  const policy=baselineMemory;
  const make=(importance:number):Memory=>({actor:"lead",timeline:"line-1",ref:"m-0",original:"k-0",at:0,
    source:"claim",text:"书签",importance,strength:.5+.5*importance,lastRecall:null});
  const draws=Array.from({length:1024},(_,i)=>new SeededRandom(i+1).next());
  const hits=(days:number,importance:number,cue:number)=>{
    const threshold=recallChance(strengthAt(make(importance),days*DAY_MS,policy),cue,policy);
    return draws.filter(v=>v<threshold).length;
  };
  const faded=hits(24,.5,.65);
  assert.ok(hits(1,.5,.65)>faded);
  assert.ok(hits(24,.9,.65)>faded);
  assert.ok(hits(24,.5,.98)>hits(24,.5,.2));
});

test("同义线索只加强本人原来知道的事实，不能多造记忆",()=>{
  const trial=officialTown({...options,rSeriesRecall:"active",rSeriesRecallDomains:true}), {life}=trial.config;
  trial.options.claims["test-annotation"]="翻着词典时碰到一条有趣的注释";
  trial.registry.registerBehavior({id:"test.own-annotation",run(ctx){
    publishWorldFact(ctx,life,{tag:"test-annotation",actors:["lead"],place:"library",data:null,importance:3,
      observations:[{actor:"lead",tag:"test-annotation",channel:"experienced"}]},(c,s,first)=>trial.bridge.observed(c,life,s,first));
  }});
  const e=trial.start(19);
  e.advanceVirtual(HOUR);
  e.runBehavior("test.own-annotation",null);
  begin(e,"annotation-recall","那次查词时，那个解释你还记得吗？","past");
  const event=storyView(e).facts.find(f=>f.tag==="test-annotation")!;
  const top=episodes(e).find(x=>x.key==="annotation-recall")!.candidates[0]!;
  assert.ok(top.roots.includes("world/"+event.id));
  assert.deepEqual(reopen(trial,e).snapshot(),e.snapshot());
  assert.throws(()=>townFor().restore(e.snapshot()),/存档/);
});

const at=Date.UTC(2026,11,12,13,4),who="shiori",key=localMindKey(who);
function readingTown(rSeriesRecallBias:"observe"|"apply"|"ordinary-observe"|"ordinary-apply"){
  return officialTown({...options,rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesSocial:"revisions",
    rSeriesRecall:"active",rSeriesRecallDomains:true,rSeriesMemoryRevisions:true,rSeriesRecallBias});
}
function compareIntent(mode:"observe"|"apply"){
  const t=readingTown(mode);
    t.registry.registerBehavior({id:"test.variety",run(ctx,value){
      const m=ctx.getAttribute(key) as LocalMind;
      m.needs.variety=value as number;
      ctx.setAttribute(key,json(m));
    }});
    const live=t.start(19);
    live.advanceVirtual(at-live.nowMs-1);
    const checkpoint=live.snapshot();
  return (variety:number)=>{
    const e=t.restore(checkpoint);
    e.runBehavior("test.variety",variety);
    e.advanceVirtual(1);
    const recall=episodes(e).find(r=>r.scope.actor===who&&r.scope.at===at)!;
    assert.ok(recall.selected.some(r=>r.action==="library-read"));
    const rows=e.historyBetween(at,at,new Set([attentionNote,"life.action","life.wake"]));
    const notes=rows.filter(r=>r.id===attentionNote);
    assert.equal(notes.length,1);
    const first=notes[0]!,receipt=first.payload as {actor:string;episode:string;choices:AttentionChoice[]};
    assert.deepEqual([receipt.actor,receipt.episode,receipt.choices[0]!.wouldAdd],[who,recall.id,6]);
    const snapshot=e.snapshot();
    const extra={...first,payload:json({...receipt,actor:"lead"})};
    assert.throws(()=>t.restore({...snapshot,journal:[...snapshot.journal,extra]}),/主动回想存档/);
    const opened=t.restore(snapshot);
    opened.advanceVirtual(90*MINUTE);
    const actions=opened.historyBetween(at,opened.nowMs,new Set(["life.action"]))
      .map(r=>({...(r.payload as {actor:string;action:string;phase:string;serial:number}),at:r.atMs})).filter(r=>r.actor===who);
    return {recall,score:receipt.choices[0]!.choice.score,actions,random:snapshot.world.random,wakes:rows.filter(r=>r.id==="life.wake")};
  };
}

test("同一次回想固定加六分，只有分数接近才转为真实图书馆阅读",()=>{
  const observe=compareIntent("observe"),apply=compareIntent("apply");
  for(const variety of [45,60]){
    const {actions:old,score:base,...left}=observe(variety);
    const {actions,score,...right}=apply(variety);
    assert.deepEqual(left,right);
    assert.ok(base!==null&&score!==null&&Math.abs(score-base-6)<1e-10);
    if(variety===45){assert.deepEqual(actions,old);continue;}
    assert.ok(old.some(n=>n.action==="read"&&n.phase==="start"&&n.at===at));
    const picked=actions.find(n=>n.action==="library-read"&&n.phase==="start"&&n.at===at)!;
    assert.ok(actions.some(n=>n.action===picked.action&&n.serial===picked.serial&&n.phase==="complete"&&n.at===at+35*MINUTE));
  }
});

test("普通自由行动差距较大时不改选，但回想依据与实做编号仍须吻合",()=>{
  function observe(mode:"ordinary-observe"|"ordinary-apply"){
    const t=readingTown(mode),e=t.start(19);
    e.advanceVirtual(at-e.nowMs);
    const snap=e.snapshot();
    const note=snap.journal.find(row=>row.id===recallActionNote&&row.atMs===at)!;
    const receipt=note.payload as {actor:string;action:string;memory:string;episode:string;serial:number;proposalSource:string;
      baseScore:number;selected:{action:string;score:number};wouldAdd:number};
    const recalled=readRecallEpisodes(snap.journal).find(r=>r.id===receipt.episode)!;
    assert.deepEqual([receipt.actor,receipt.action,receipt.selected.action],[who,"library-read","read"]);
    assert.match(receipt.proposalSource,/^r3-intent:r3-shiori-/);
    assert.ok(receipt.selected.score>receipt.baseScore+receipt.wouldAdd);
    assert.ok(recalled.selected.some(m=>m.ref===receipt.memory&&m.action===receipt.action));
    assert.deepEqual(reopen(t,e).snapshot(),snap);
    const altered=snap.journal.map(row=>row===note?{...row,payload:json({...receipt,serial:receipt.serial+1})}:row);
    assert.throws(()=>t.restore({...snap,journal:altered}),/主动回想存档/);
    return {recalled,random:snap.world.random,facts:e.historyBetween(at,at,new Set(["life.action","life.wake"]))};
  }
  assert.deepEqual(observe("ordinary-observe"),observe("ordinary-apply"));
});

test("同一意愿给出不同候选时，读档用实际动作编号核对改选结果",()=>{
  const t=officialTown({...options,rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesHearing:true,
    rSeriesIntents:true,rSeriesNaturalBoundary:true,rSeriesSocial:"rebooking",rSeriesRecall:"active",rSeriesRecallDomains:true,
    rSeriesMemoryRevisions:true,rSeriesRecallBias:"ordinary-apply",rSeriesRecallBudget:"afternoon_slot",rSeriesPractice:true,
    rSeriesEvolution:true,rSeriesPracticeShadow:true,rSeriesPracticeLimits:true,rSeriesPracticeFamilies:true,
    rSeriesPracticeSequences:true,rSeriesPracticeTrial:true,rSeriesPersonaGrowth:true});
  const e=t.start(19,"aoniwa"), start=e.nowMs;
  bindRecollectionBranch(e,scope(3700000019));
  e.advanceVirtual(6*DAY_MS-3*HOUR);
  for(const kind of ["teacher","family","friend"] as const){
    const id="ac37-"+kind;
    directPower(e,id,supportPlan(kind,e.nowMs,id));
  }
  e.advanceVirtual(MINUTE);
  const friend=storyView(e).active["divine.ac37-friend"]!.slot!;
  assert.equal(friend.stage,"soft");
  e.advanceVirtual(friend.depart-MINUTE-e.nowMs);
  directPower(e,"ac37-park-closure",{operations:[{op:"passage",place:"park",closed:true,durationMinutes:180}]});
  e.advanceVirtual(start+14*DAY_MS-e.nowMs);

  const snapshot=e.snapshot();
  type Choice={action:string;source:string;score:number};
  type Comparison={actor:string;action:string;serial:number;proposalSource:string;baseScore:number;without:Choice;selected:Choice};
  const choice=snapshot.journal.find(h=>{
    if(h.id!==recallActionNote)return false;
    const row=h.payload as Comparison;
    return row.actor==="lead"&&row.without.source===row.proposalSource&&row.without.action==="read"&&row.selected.action==="library-read";
  })!;
  const c=choice.payload as Comparison;
  assert.ok(c.without.score>c.baseScore);
  const acts=snapshot.journal.filter(j=>j.id==="life.action"&&j.atMs===choice.atMs).map(j=>j.payload as Fact);
  assert.ok(acts.some(f=>f.actor===c.actor&&f.serial===c.serial&&f.action===c.selected.action&&f.phase==="start"));
  assert.deepEqual(reopen(t,e).snapshot(),snapshot);
  const forged=json({...c,without:{...c.without,action:c.action}});
  const journal=snapshot.journal.map(r=>r===choice?{...r,payload:forged}:r);
  assert.throws(()=>t.restore({...snapshot,journal}),/主动回想存档/);
});

test("午后预留不额外唤醒或增额，上午未使用的机会不能改写为已抽取",()=>{
  const t=officialTown({...options,rSeriesRecall:"active",rSeriesRecallBudget:"afternoon_slot",rSeriesRecallDomains:true}),e=t.start(19);
  e.advanceVirtual(3*DAY_MS);
  const seen=episodes(e),wakes=e.historyBetween(0,e.nowMs,new Set(["life.wake"]));
  const reservations=seen.filter(r=>r.disposition==="reserved");
  assert.ok(reservations.length>0);
  for(const row of reservations){
    assert.ok(row.scope.at%DAY_MS<DAY_MS/2);
    assert.deepEqual([row.candidates,row.attempts,row.selected],[[],[],[]]);
  }
  const samples=seen.filter(r=>r.disposition==="sampled");
  assert.ok(samples.some(r=>r.scope.at%DAY_MS>=DAY_MS/2&&r.selected.length));
  const days=new Map<string,number[]>();
  for(const {scope:{actor,at}} of samples){
    assert.ok(wakes.some(w=>w.kind==="event"&&w.atMs===at&&w.payload===actor));
    const day=actor+"/"+Math.floor(at/DAY_MS);
    const list=days.get(day)??[];
    list.push(at%DAY_MS);days.set(day,list);
  }
  for(const times of days.values())assert.ok(times.length<=3&&times.filter(time=>time<DAY_MS/2).length<=2);
  assert.deepEqual(episodes(reopen(t,e)),seen);
  const saved=e.snapshot();
  const forged={...saved,journal:saved.journal.map(r=>r.id===recallNote&&(r.payload as {disposition:string}).disposition==="reserved"?
    {...r,payload:json({...r.payload as Record<string,unknown>,disposition:"sampled"})}:r)};
  assert.throws(()=>t.restore(forged),/主动回想存档/u);
});
