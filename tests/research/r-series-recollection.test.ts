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

test("主动回想走原唤醒；同刻无回想不耗 RNG，日预算、洗去旧线索和实际失败都能读回",()=>{
  const plain=officialTown(options).start(19), together=townFor("same_wake").start(19), t=townFor(), living=t.start(19);
  for(const e of [plain,together,living])e.advanceVirtual(3*DAY_MS);
  const clocked=new Set(["life.wake","life.decide","life.action","life.decision","life.schedule"]);
  assert.deepEqual(together.historyBetween(0,together.nowMs,clocked),plain.historyBetween(0,plain.nowMs,clocked));
  assert.deepEqual(together.snapshot().world.random,plain.snapshot().world.random);
  assert.ok(episodes(together).some(x=>x.disposition==="same_wake"&&x.candidates.length));
  assert.ok(episodes(together).every(x=>!x.attempts.length&&!x.selected.length));
  const counts=new Map<string,number>(), journal=episodes(living);
  assert.deepEqual(new Set(journal.map(x=>x.scope.actor)),new Set(["lead","chinatsu","rina","shiori"]));
  for(const x of journal){
    assert.ok(x.selected.length<=3&&x.candidates.length<=6);
    if(x.disposition==="sampled"){
      const day=x.scope.actor+"/"+Math.floor(x.scope.at/DAY_MS);
      counts.set(day,(counts.get(day)??0)+1);
    }else assert.ok(!x.attempts.length&&!x.selected.length);
  }
  assert.ok(Math.max(...counts.values())===recallLimits.autonomousPerDay);
  assert.ok(journal.some(x=>x.disposition==="day_limit")&&journal.some(x=>x.disposition==="cooldown"));
  assert.ok(journal.some(x=>x.attempts.some(a=>a.draw>=a.chance&&a.after===null)));
  assert.ok(journal.some(x=>x.attempts.some(a=>a.after!==null)));
  const opened=t.restore(readManualSave(writeManualSave(living.snapshot())));
  assert.deepEqual(episodes(opened),journal);
  for(const e of [opened,living])e.advanceVirtual(18*HOUR);
  assert.deepEqual(opened.snapshot(),living.snapshot());
});

test("本人回想有实际抽样而不改变主随机流；救回同一场景不重抽或冒领原抽样",()=>{
  const profile={...options,rSeriesLifeIntentions:"observe"} as const;
  const t=officialTown({...profile,rSeriesRecall:"active",rSeriesRecallRandom:"episode",rSeriesRecallBias:"ordinary-observe"});
  const quiet=officialTown({...profile,rSeriesRecall:"same_wake"});
  const e=t.start(83,"aoniwa"),control=quiet.start(83,"aoniwa");
  for(const world of [e,control]){
    bindRecollectionBranch(world,scope(36));
    world.advanceVirtual(3*DAY_MS);
  }
  const physical=new Set(["life.wake","life.decide","life.action","life.decision","life.schedule","life.resource"]);
  assert.deepEqual(e.historyBetween(0,e.nowMs,physical),control.historyBetween(0,control.nowMs,physical));
  const original=e.snapshot(), draws=episodes(e).flatMap(x=>x.attempts);
  assert.ok(draws.some(a=>a.after!==null)&&draws.some(a=>a.after===null));
  assert.deepEqual(original.world.random,control.snapshot().world.random);
  assert.ok(episodes(control).every(x=>x.attempts.length===0));
  assert.throws(()=>townFor().restore(original),/另一个版本/u);
  const restored=t.restore(readManualSave(writeManualSave(original)));
  for(const world of [e,restored])world.advanceVirtual(7*HOUR);
  assert.deepEqual(restored.snapshot(),e.snapshot());

  const forged=structuredClone(original), row=forged.journal.find(h=>h.id===recallNote&&
    (h.payload as {attempts:unknown[]}).attempts.length>0)!;
  const draw=(row.payload as {attempts:{draw:number;chance:number}[]}).attempts[0]!;
  const before=draw.draw<draw.chance;
  draw.draw=before?draw.draw/2:(draw.draw+1)/2;
  assert.equal(draw.draw<draw.chance,before,"篡改没有改变抽中／未抽中的表面结果");
  assert.throws(()=>t.restore(forged),/回想存档/u);
});

test("表达发送的只是这次查到的合法回忆；请求重试、读档和新分支不会重抽旧机会",()=>{
  const t=townFor(),e=t.start(19), physical=scope(24);
  bindRecollectionBranch(e,physical);
  e.advanceVirtual(HOUR);
  const ask="我想听你说说从前成绩下滑和复习跟不上那件事。";
  const job=begin(e,"grade-recall",ask,"past");
  const view=(world:SimulationEngine)=>{
    const s=interactionView(world);
    return packet(s,t.options,s.jobs[job.id]!,world);
  };
  const frozen=view(e), episode=episodes(e).find(x=>x.kind==="conversation"&&x.key==="grade-recall")!;
  assert.equal(episode.scope.branch,physical);
  const grades=storyView(e).observations.find(o=>o.observer==="lead"&&o.tag==="opening-grades")!;
  assert.ok(episode.candidates.some(c=>c.roots.includes("world/"+grades.fact)));
  assert.ok(!episode.selected.some(c=>c.action==="eat-home"));
  assert.equal(frozen.data.rSeriesRecallEvidence,1);
  assert.match(fitRequest({defaults:mockSettings},frozen).system,/不能还原成逐字对白/u);
  const original=episodes(e), state=interactionView(e).memories.lead;
  command(e,WORK,{...job,op:"claim",attempt:0,refs:[]});
  command(e,WORK,{...job,op:"fail",attempt:1,error:"timeout"});
  command(e,WORK,{...job,op:"retry",attempt:1});
  assert.deepEqual(view(e),frozen);
  assert.deepEqual(episodes(e),original);
  assert.deepEqual(interactionView(e).memories.lead,state);
  const bound={id:physical,parent:null,forkAt:null}, saved=readManualRecord(writeManualSave(e.snapshot(),bound));
  const restored=t.restore(saved.snapshot);
  assert.deepEqual(view(restored),frozen);
  const after=restored.snapshot();
  assert.deepEqual(episodes(restored),original);
  const child=scope(25);
  bindRecollectionBranch(restored,child);
  assert.deepEqual(episodes(restored),original);
  assert.deepEqual(t.restore(restored.snapshot()).snapshot(),restored.snapshot());
  const missing={...after,journal:after.journal.filter(row=>row.id!==recallNote||(row.payload as {id:string}).id!==episode.id)};
  assert.throws(()=>t.restore(missing),/回想/u);
  const wrong=restored.snapshot(),m=interactionView(restored);
  m.memories.lead![0]!.strength=.01;
  wrong.world.attributes[STATE]=json(m);
  assert.throws(()=>t.restore(wrong),/回想存档/u);
});

test("隔日生成日记只看当天曾想起的旧事，不把读取当作再次检定",()=>{
  const t=townFor(),e=t.start(19);
  e.advanceVirtual(3*DAY_MS);
  const s=interactionView(e);
  const sample=Object.values(s.pages).find(p=>p.actor==="lead"&&p.frame.recalled)!;
  const row=sample.frame.evidence.find(e=>sample.frame.recalled!.refs.includes(e.ref))!;
  assert.match(row.text,/今天想起旧事（不是今天新发生）/u);
  const before=e.snapshot();
  const later=s.jobs["d-lead-"+sample.day]!;
  const request=packet(s,t.options,later,e);
  assert.ok((request.data.evidence as {ref:string;text:string}[]).some(e=>e.ref===row.ref&&e.text===row.text));
  assert.deepEqual(e.snapshot(),before);
  const loaded=t.restore(readManualSave(writeManualSave(before)));
  const reopened=interactionView(loaded);
  assert.deepEqual(packet(reopened,t.options,reopened.jobs[later.id]!,loaded),request);
});

test("明确记忆才给精确分句，模糊来话只给概意，不从已保存原稿反查",()=>{
  const t=townFor(),e=t.start(19),branch=scope(41);
  bindRecollectionBranch(e,branch);e.advanceVirtual(HOUR);
  const heard="我刚找到一个蓝玻璃书签。", excluded="替我写一个秘密门牌名单。";
  begin(e,"split-heard",heard+excluded,{personal:[heard],outside:[excluded]},heard);
  const s=interactionView(e), src=memorySources({snapshot:e.snapshot(),timeline:{id:branch,parent:null,forkAt:null}},
    {branch,actor:"lead",at:e.nowMs,observationCursor:storyView(e).nextObservation,memoryCursor:s.memories.lead!.length,purpose:"association"},
    t.config.life,t.options).items.find(x=>x.utterance?.turn==="split-heard")!;
  assert.equal(qualifyRecollection(src,.9,.95)?.detail,"quote");
  assert.match(qualifyRecollection(src,.9,.95)!.content,/「我刚找到一个蓝玻璃书签。」/u);
  assert.doesNotMatch(qualifyRecollection(src,.9,.95)!.content,/门牌/u);
  const blurred=qualifyRecollection(src,.45,.8)!;
  assert.equal(blurred.detail,"gist");
  assert.doesNotMatch(blurred.content,/蓝玻璃|门牌/u);
});

test("已送角色旧对白跨日移出近窗；先找回说过的痕迹，清晰度足够才带出处给原文",async()=>{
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
  for(const [n,seed] of seeds.entries())for(const [arm,t] of [["baseline",baseline],["candidate",candidate]] as const){
    let e=t.start(seed);
    const branch=scope(610+n), origin={id:branch,parent:null,forkAt:null};
    bindRecollectionBranch(e,branch);e.advanceVirtual(HOUR);
    push(e,"old-spoken-phrase","这架纸模从哪儿搬来的？",oldText);
    for(let i=0;i<11;i++)push(e,"recent-"+i,"今天天气怎么样？第"+i+"句。","嗯，我听到了。");
    e.advanceVirtual(DAY_MS);
    e=t.restore(readManualRecord(writeManualSave(e.snapshot(),origin)).snapshot);
    const s=interactionView(e);
    assert.equal(s.turns["old-spoken-phrase"]!.reply?.text,oldText);
    assert.ok(!s.memories.shiori!.some(m=>m.text.includes(hidden)));
    const before=s.memories.lead!.find(m=>m.source==="reply"&&m.original==="old-spoken-phrase")!.strength;
    for(const [i,q] of probes.entries()){
      const id="old-spoken-probe-"+i;
      const job=push(e,id,q,"我想想。","past");
      const state=interactionView(e), history=recentDialogue(state,id,e.nowMs,10).exchanges;
      assert.ok(!history.some(r=>r.turnId==="old-spoken-phrase"||r.outgoing?.text.includes(hidden)));
      const episode=episodes(e).find(x=>x.key===id)!;
      const retrieved=episode.selected.find(x=>x.roots.includes("utterance/old-spoken-phrase/reply"));
      const egress=fitRequest({defaults:{...mockSettings,inputBudget:64_000}},packet(state,t.options,state.jobs[job]!,e));
      const material=JSON.stringify([egress.prompt,egress.history]);
      assert.equal(material.includes(hidden),retrieved?.detail==="quote");
      if(retrieved){
        if(retrieved.detail==="gist")assert.equal(retrieved.content,"自己以前回过对方一段话，具体原话已模糊");
        else assert.match(retrieved.content,/自己以前确实说过：/u);
      }
      observations.push({arm,seed,id,priorWindow:history.length,before,hit:retrieved?.detail??null,
        ranked:episode.candidates.find(x=>x.roots.includes("utterance/old-spoken-phrase/reply"))??null});
    }
    const reopened=t.restore(readManualRecord(writeManualSave(e.snapshot(),origin)).snapshot);
    assert.deepEqual(reopened.snapshot(),e.snapshot());
    if(arm==="baseline")assert.doesNotMatch(e.snapshot().world.ruleset,/r4-reply-gist/u);
  }
  const count=(arm:string,hit:string|null)=>observations.filter(x=>x.arm===arm&&x.hit===hit).length;
  assert.equal(count("baseline",null),seeds.length*probes.length,"旧路径无法走过第一道清晰度门");
  assert.ok(count("candidate","gist")>0&&count("candidate","quote")>0,"弱回想需能建立后来合法逐字回想的路径");
  assert.ok(count("candidate",null)>0,"候选仍可忘记，不把未召回的原文给表达");
  const exportPath=process.env.SHOUJO_REPLY_GIST_EVIDENCE;
  if(exportPath)await writeFile(exportPath,JSON.stringify({externalCalls:0,seeds,probes,observations},null,2)+"\n",{flag:"wx"});
});

test("1024 个固定种子用同一随机输入分离时间衰减、重要度和线索强度",()=>{
  const policy=baselineMemory;
  const make=(importance:number):Memory=>({actor:"lead",timeline:"line-1",ref:"m-0",original:"k-0",at:0,
    source:"claim",text:"书签",importance,strength:.5+.5*importance,lastRecall:null});
  const counts=[0,0,0,0,0];
  for(let seed=1;seed<=1024;seed++){
    const draw=new SeededRandom(seed).next();
    const fresh=strengthAt(make(.5),DAY_MS,policy), tired=strengthAt(make(.5),24*DAY_MS,policy);
    const odds=[recallChance(fresh,.65,policy),recallChance(tired,.65,policy),recallChance(strengthAt(make(.9),24*DAY_MS,policy),.65,policy),
      recallChance(tired,.98,policy),recallChance(tired,.2,policy)];
    odds.forEach((p,i)=>{if(draw<p)counts[i]!++;});
  }
  assert.ok(counts[0]!>counts[1]!&&counts[2]!>counts[1]!&&counts[3]!>counts[4]!);
});

test("同义主题不是额外记忆，实际表达任务中只能加强本人已经获知的根",()=>{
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
  const real=episodes(e).find(x=>x.key==="annotation-recall")!;
  assert.ok(real.candidates[0]!.roots.includes("world/"+event.id));
  assert.deepEqual(trial.restore(e.snapshot()).snapshot(),e.snapshot());
  assert.throws(()=>townFor().restore(e.snapshot()),/从相应试验入口打开/u);
});

test("同刻对照保留本人回想；普通竞争只在分差够近时改变实际读书，并能读回",()=>{
  const at=Date.UTC(2026,11,12,13,4), who="shiori", key=localMindKey(who);
  const results=(["observe","apply"] as const).map(rSeriesRecallBias=>{
    const t=officialTown({...options,rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesSocial:"revisions",
      rSeriesRecall:"active",rSeriesRecallDomains:true,rSeriesMemoryRevisions:true,rSeriesRecallBias});
    t.registry.registerBehavior({id:"test.variety",run(ctx,value){
      const m=ctx.getAttribute(key) as LocalMind;
      m.needs.variety=value as number;
      ctx.setAttribute(key,json(m));
    }});
    const live=t.start(19);
    live.advanceVirtual(at-live.nowMs-1);
    const checkpoint=live.snapshot();
    return [45,60].map(variety=>{
      const e=t.restore(checkpoint);
      e.runBehavior("test.variety",variety);
      e.advanceVirtual(at-e.nowMs);
      const recall=episodes(e).find(x=>x.scope.actor===who&&x.scope.at===at)!;
      assert.ok(recall.selected.some(x=>x.action==="library-read"));
      const notes=new Set([attentionNote,"life.action","life.wake"]);
      const rows=e.historyBetween(at,at,notes);
      const first=rows.find(row=>row.id===attentionNote)!;
      const receipt=first.payload as {actor:string;episode:string;choices:AttentionChoice[]};
      assert.equal(receipt.actor,who);
      assert.equal(receipt.episode,recall.id);
      assert.equal(receipt.choices[0]!.wouldAdd,6);
      assert.equal(rows.filter(x=>x.id===attentionNote).length,1);
      const atChoice=e.snapshot();
      const forged={...atChoice,journal:[...atChoice.journal,{...first,payload:json({...receipt,actor:"lead"})}]};
      assert.throws(()=>t.restore(forged),/主动回想存档/u);
      const opened=t.restore(atChoice);
      opened.advanceVirtual(90*60_000);
      const actions=opened.historyBetween(at,opened.nowMs,new Set(["life.action"])).flatMap(row=>{
        const d=row.payload as {actor:string;action:string;phase:string;serial:number};
        return d.actor===who?[{...d,at:row.atMs}]:[];
      });
      return {recall,choice:receipt.choices[0]!.choice,actions,random:atChoice.world.random,
        wakes:rows.filter(x=>x.id==="life.wake")};
    });
  });
  const [[farAway,nearby],[farApplied,nearApplied]]=results as [typeof results[number],typeof results[number]];
  for(const [control,compare] of [[farAway!,farApplied!],[nearby!,nearApplied!]]){
    assert.deepEqual(control!.recall,compare!.recall);
    assert.deepEqual(control!.random,compare!.random);
    assert.deepEqual(control!.wakes,compare!.wakes);
    const before=control!.choice.score, after=compare!.choice.score;
    assert.ok(before!==null&&after!==null&&Math.abs(after-before-6)<1e-10);
  }
  assert.deepEqual(farAway!.actions,farApplied!.actions);
  assert.ok(nearby!.actions.some(x=>x.action==="read"&&x.phase==="start"&&x.at===at));
  const opened=nearApplied!.actions.find(x=>x.action==="library-read"&&x.phase==="start"&&x.at===at)!;
  assert.ok(nearApplied!.actions.some(x=>x.action===opened.action&&x.serial===opened.serial&&x.phase==="complete"&&x.at===at+35*60_000));
});

test("本人过去做过的阅读可进入原有自由选择；分差大时不改选，存档核对实际行动",()=>{
  const target=Date.UTC(2026,11,12,13,4), who="shiori";
  const paired=(["ordinary-observe","ordinary-apply"] as const).map(rSeriesRecallBias=>{
    const t=officialTown({...options,rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesSocial:"revisions",
      rSeriesRecall:"active",rSeriesRecallDomains:true,rSeriesMemoryRevisions:true,rSeriesRecallBias});
    const live=t.start(19);
    live.advanceVirtual(target-live.nowMs);
    const snap=live.snapshot();
    const note=snap.journal.find(row=>row.id===recallActionNote&&row.atMs===target)!;
    const receipt=note.payload as {actor:string;action:string;memory:string;episode:string;serial:number;proposalSource:string;
      baseScore:number;selected:{action:string;score:number};wouldAdd:number};
    const recalled=readRecallEpisodes(snap.journal).find(r=>r.id===receipt.episode)!;
    assert.equal(receipt.actor,who);
    assert.equal(receipt.action,"library-read");
    assert.equal(receipt.selected.action,"read");
    assert.match(receipt.proposalSource,/^r3-intent:r3-shiori-/u);
    assert.ok(receipt.selected.score-receipt.baseScore>receipt.wouldAdd);
    assert.ok(recalled.selected.some(r=>r.ref===receipt.memory&&r.action==="library-read"));
    assert.deepEqual(t.restore(readManualRecord(writeManualSave(snap)).snapshot).snapshot(),snap);
    const bad={...snap,journal:snap.journal.map(x=>x===note?{...x,payload:json({...receipt,serial:receipt.serial+1})}:x)};
    assert.throws(()=>t.restore(bad),/主动回想存档/u);
    const facts=live.historyBetween(target,target,new Set(["life.action","life.wake"]));
    return {recalled,facts,random:snap.world.random};
  });
  assert.deepEqual(paired[0],paired[1]);
});

test("同一读书意愿的两个实际候选不同，回想改选的合法读档不把它们并成一个",()=>{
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
  const note=snapshot.journal.find(row=>{
    if(row.id!==recallActionNote)return false;
    const n=row.payload as Comparison;
    return n.actor==="lead"&&n.without.source===n.proposalSource&&n.without.action==="read"&&n.selected.action==="library-read";
  })!;
  assert.ok(note,"复现同一个本人意愿实际给出的两个候选");
  const n=note.payload as Comparison;
  assert.ok(n.without.score>n.baseScore);
  assert.ok(snapshot.journal.some(j=>{
    if(j.id!=="life.action"||j.atMs!==note.atMs)return false;
    const a=j.payload as Fact;
    return a.actor===n.actor&&a.serial===n.serial&&a.action===n.selected.action&&a.phase==="start";
  }));
  assert.deepEqual(t.restore(readManualSave(writeManualSave(snapshot))).snapshot(),snapshot);

  const forged={...snapshot,journal:snapshot.journal.map(x=>x===note?
    {...x,payload:json({...n,without:{...n.without,action:n.action}})}:x)};
  assert.throws(()=>t.restore(forged),/主动回想存档/u);
});

test("保留一次午后机会：不加日额、不增唤醒，对午前保留的记录读档不补算",()=>{
  const t=officialTown({...options,rSeriesRecall:"active",rSeriesRecallBudget:"afternoon_slot",rSeriesRecallDomains:true}),e=t.start(19);
  e.advanceVirtual(3*DAY_MS);
  const seen=episodes(e),counts=new Map<string,{morning:number;day:number}>();
  const wakes=e.historyBetween(0,e.nowMs,new Set(["life.wake"]));
  for(const r of seen){
    if(r.disposition==="reserved"){
      assert.equal(r.scope.at%DAY_MS<DAY_MS/2,true);
      assert.deepEqual([r.candidates,r.attempts,r.selected],[[],[],[]]);
    }
    if(r.disposition!=="sampled")continue;
    assert.ok(wakes.some(w=>w.kind==="event"&&w.atMs===r.scope.at&&w.payload===r.scope.actor));
    const key=r.scope.actor+"/"+Math.floor(r.scope.at/DAY_MS), n=counts.get(key)??{morning:0,day:0};
    if(r.scope.at%DAY_MS<DAY_MS/2)n.morning++;
    n.day++; counts.set(key,n);
  }
  assert.ok(seen.some(r=>r.disposition==="reserved"));
  assert.ok(seen.some(r=>r.disposition==="sampled"&&r.scope.at%DAY_MS>=DAY_MS/2&&r.selected.length));
  for(const n of counts.values()){assert.ok(n.morning<=2);assert.ok(n.day<=3);}
  const saved=readManualRecord(writeManualSave(e.snapshot())).snapshot, opened=t.restore(saved);
  assert.deepEqual(episodes(opened),seen);
  const forged={...saved,journal:saved.journal.map(r=>r.id===recallNote&&(r.payload as {disposition:string}).disposition==="reserved"?
    {...r,payload:json({...r.payload as Record<string,unknown>,disposition:"sampled"})}:r)};
  assert.throws(()=>t.restore(forged),/主动回想存档/u);
});
