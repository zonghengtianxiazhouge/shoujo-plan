import { DAY_MS } from "../core/clock.ts";
import { json,sameJson } from "../core/json.ts";
import type { EngineSnapshot,HistoryEntry } from "../core/world.ts";
import type { Fact,LifeConfig } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { recallChance,recalledStrength,strengthAt } from "./memory.ts";
import { authorizedSources,sourceNotes } from "./memory-sources.ts";
import { associationDisposition,attentionCompeted,attentionNote,episodeRecallDraw,qualifyRecollection,recallActorKey,recallBranchInput,recallBranchKey,recallEdition,recallEpisodeID,recallLimits,recallNote,
  recalledEvidence,sourceRoots } from "./recollection.ts";
import type { AttentionChoice,RecallEpisode } from "./recollection.ts";
import type { Frame,InteractionOptions,InteractionState } from "./types.ts";
import { readSemanticHint } from "./semantic-recall.ts";
import type { SemanticHint } from "./semantic-recall.ts";
import { WORK } from "./state.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import { ordinaryRecall,recallActionDelta,recallActionNote,voluntaryRecallTarget } from "./recollection-action.ts";

const kinds=new Set(["conversation","focus","arrival","activity","company","mood","quiet"]);
const ratio=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1;
const close=(a:number,b:number)=>Number.isFinite(a)&&Math.abs(a-b)<=8*Number.EPSILON;
const fail=():never=>{throw Error("主动回想存档缺少对应的本人机会、原始依据或强化回执");};
const equal=(a:unknown,b:unknown)=>sameJson(json(a),json(b));
const topic=(e:RecallEpisode)=>["focus","mood","quiet"].includes(e.kind)?"tag:"+e.key:e.kind+":"+e.key;
type Score=Readonly<{action:string;source:string;score:number}>;
type OrdinaryReceipt={actor:string;branch:string;episode:string;memory:string;action:string;place:string;at:number;policy:string;
  wouldAdd:number;serial:number;proposalSource:string;baseScore:number;without:Score;selected:Score};

export function restoreRecollections(snapshot:EngineSnapshot,s:InteractionState,life:LifeConfig,config:InteractionOptions) {
  const episodes=new Map<string,RecallEpisode>(), memory=new Map<string,{at:number;after:number}>();
  const budgets=new Map<string,{day:number;used:number;cueAt:Map<string,number>;last:RecallEpisode|null}>();
  const attentionCompared=new Set<string>();
  const probes=new Map<string,SemanticHint[]>();
  const story=snapshot.world.attributes[STORY] as StoryState, journal:HistoryEntry[]=[];
  let branch:string|null=null;
  const starts=new Map<string,Fact>(), ordinary=ordinaryRecall(config.rSeriesRecallBias);
  let strike=-1;
  for(const row of snapshot.journal){
    if(row.kind==="behavior"&&row.id===recallBranchInput){
      if(typeof row.payload!=="string"||!/^life-[a-f0-9]{32}$/u.test(row.payload))fail();
      branch=row.payload as string;
    }
    if(config.rSeriesRecallSemantic&&row.kind==="behavior"&&row.id===WORK&&row.payload&&typeof row.payload==="object"&&
      !Array.isArray(row.payload)&&row.payload.op==="result"&&row.payload.task==="understand"&&row.payload.semanticRecall!==undefined){
      const hint=readSemanticHint(row.payload.semanticRecall);
      const key=String(row.payload.id)+"/"+row.atMs;
      const prior=probes.get(key)??[];
      prior.push(hint);probes.set(key,prior);
    }
    if(row.kind!=="note")continue;
    if(sourceNotes.has(row.id))journal.push(row);
    if(ordinary&&row.id==="life.action"){
      if(strike!==row.atMs){strike=row.atMs;starts.clear();}
      const f=row.payload as Fact;
      if(f.phase==="start"||f.phase==="resume")starts.set(f.actor+"/"+f.serial,f);
    }
    if(row.id===recallActionNote){
      const n=row.payload as OrdinaryReceipt|null;
      const last=n&&budgets.get(n.actor)?.last;
      const move=n&&strike===row.atMs?starts.get(n.actor+"/"+n.serial):undefined;
      const src=n?.proposalSource;
      const selfIntent=typeof src==="string"&&src.startsWith("r3-intent:r3-"+n!.actor+"-");
      const wonByRecall=n?.selected?.action===n?.action&&n?.selected?.source===src;
      if(!ordinary||!n||!last||n.policy!==config.rSeriesRecallBias||last.id!==n.episode||attentionCompared.has(n.episode)||
        n.branch!==(branch??s.timeline)||last.scope.at!==n.at||row.atMs!==n.at||
        !Object.hasOwn(life.places,n.place)||!voluntaryRecallTarget(life.actions[n.action])||
        !last.selected.some(x=>x.ref===n.memory&&x.action===n.action)||
        src!=="autonomy:"+n.action&&!selfIntent||n.wouldAdd!==recallActionDelta(src!,n.baseScore)||
        !move||move.place!==n.place||move.action!==n.selected?.action||
        wonByRecall&&selfIntent&&move.intention!==src!.slice("r3-intent:".length)||
        ![n.without,n.selected].every(s=>s&&Object.hasOwn(life.actions,s.action)&&
          typeof s.source==="string"&&Number.isFinite(s.score))||!Number.isFinite(n.baseScore)||n.baseScore>n.without.score||
        // A personal intention can offer several actions under one source.
        n.without.source===src&&(n.without.action===n.action?!close(n.without.score,n.baseScore):!selfIntent)||
        n.policy==="ordinary-observe"&&!equal(n.selected,n.without)||
        n.policy==="ordinary-apply"&&(wonByRecall? !close(n.selected.score,n.baseScore+n.wouldAdd)||
          n.selected.score<n.without.score : !equal(n.selected,n.without)||n.baseScore+n.wouldAdd>n.without.score))fail();
      attentionCompared.add(n!.episode);
      continue;
    }
    if(row.id===attentionNote){
      const n=row.payload as {actor:string;branch:string;episode:string;at:number;policy:string;choices:AttentionChoice[]}|null;
      const last=n&&budgets.get(n.actor)?.last;
      if(!config.rSeriesRecallBias||ordinary||!n||n.policy!==config.rSeriesRecallBias||n.branch!==(branch??s.timeline)||!last||last.id!==n.episode||
        row.atMs!==n.at||n.at!==last.scope.at||attentionCompared.has(n.episode)||
        !Array.isArray(n.choices)||!n.choices.some(r=>r?.choice&&attentionCompeted(r.choice.reason))||
        n.choices.some(r=>!r||!Object.hasOwn(life.actions,r.target)||!(r.wouldAdd>0&&r.wouldAdd<=6)||
          typeof r.choice?.source!=="string"||!r.choice.source.startsWith("r3-intent:")))fail();
      attentionCompared.add(n!.episode);
      continue;
    }
    if(row.id!==recallNote)continue;
    const e=row.payload as RecallEpisode, scope=e?.scope;
    if(!scope||!kinds.has(e.kind)||typeof e.key!=="string"||!e.key||e.rules!==recallEdition||
      e.id!==recallEpisodeID(scope,e.kind,e.key)||episodes.has(e.id)||scope.branch!==(branch??s.timeline)||
      scope.at!==row.atMs||e.method!=="concept"||!Object.hasOwn(life.actors,scope.actor)||
      !Array.isArray(e.candidates)||!Array.isArray(e.attempts)||!Array.isArray(e.selected))fail();
    const actor=scope.actor, auto=e.kind!=="conversation", day=Math.floor(scope.at/DAY_MS), actorMem=s.memories[actor]!;
    const semantic=e.semantic;
    if(semantic){
      const t=s.turns[e.key];
      if(!config.rSeriesRecallSemantic||auto||!t||t.choice||!t.receipt?.scope||!heardDialogue(t,scope.at)||
        !["selected","no_local_result","pool_changed","no_new_root"].includes(semantic.status))fail();
      if(semantic.status==="selected"&&(!Number.isInteger(semantic.position)||semantic.position<0||semantic.position>2||
        !ratio(semantic.cosine)||semantic.cosine<=0||semantic.probeAt>scope.at||e.candidates[semantic.position]?.ref!==semantic.ref||
        !probes.get("u-"+e.key+"/"+scope.at)?.some(h=>h.actor===actor&&h.branch===scope.branch&&h.turn===e.key&&
          h.input===semantic.input&&h.at===semantic.probeAt&&h.matches.some(r=>r.ref===semantic.ref&&r.cosine===semantic.cosine))))fail();
    }
    if(scope.purpose!==(auto?"association":"dialogue")||!Number.isSafeInteger(scope.memoryCursor)||scope.memoryCursor<0||
      scope.memoryCursor>actorMem.length||!Number.isSafeInteger(scope.observationCursor)||scope.observationCursor<0||
      scope.observationCursor>story.nextObservation||e.candidates.length>Math.min(recallLimits.candidates,config.memory.candidates))fail();
    const budget=budgets.get(actor)??{day,used:0,cueAt:new Map<string,number>(),last:null};
    if(auto&&budget.day!==day){budget.day=day;budget.used=0;}
    const last=budget.cueAt.get(topic(e));
    const status=auto?associationDisposition(config,scope.at,budget.used,last!==undefined&&scope.at-last<recallLimits.cooldownMs):"sampled";
    if(status!==e.disposition)fail();
    if(!auto&&(s.turns[e.key]?.actor!==actor||s.jobs["v-"+e.key]?.created!==scope.at))fail();
    if(status==="day_limit"||status==="cooldown"||status==="reserved"){
      if(e.candidates.length||e.attempts.length||e.selected.length||e.reused!==null)fail();
      episodes.set(e.id,e);
      budgets.set(actor,budget);
      continue;
    }
    if(auto){budget.used++;budget.cueAt.set(topic(e),scope.at);}
    const index=e.candidates.length?authorizedSources({branch:scope.branch,now:scope.at,state:s,story,journal},scope,life,config):null;
    const taken:RecallEpisode["selected"]=[], usedRoots=new Set<string>(), usedRefs=new Set<string>();
    const reuse=!auto&&budget.last&&scope.at-budget.last.scope.at<=recallLimits.cooldownMs?budget.last:null;
    let attempts=0, reused=false, previousScore=Infinity;
    for(const [position,c] of e.candidates.entries()){
      const source=index?.resolve({branch:scope.branch,actor,memory:c.ref}), m=actorMem[Number(c.ref.slice(2))];
      const fromSemantic=semantic?.status==="selected"&&semantic.position===position;
      if(!source||index?.retired(c.ref)||!m||usedRefs.has(c.ref)||!ratio(c.relevance)||!ratio(c.strength)||!Number.isFinite(c.score)||
        !fromSemantic&&c.score>previousScore||!equal(c.roots,sourceRoots(source))||c.roots.some(root=>usedRoots.has(root))||c.detail!==source.detail)fail();
      const k=actor+"/"+c.ref, prior=memory.get(k);
      const strength=strengthAt({...m!,strength:prior?.after??(.5+.5*m!.importance),lastRecall:prior?.at??null},scope.at,config.memory);
      if(!close(c.strength,strength))fail();
      if(fromSemantic){
        if(!close(c.relevance,semantic.cosine)||!close(c.score,c.relevance*(1+config.memory.recentFraction*strength+config.memory.importanceWeight*m!.importance)))
          fail();
      }else previousScore=c.score;
      usedRefs.add(c.ref);for(const root of c.roots)usedRoots.add(root);
      if(status!=="sampled"||taken.length>=Math.min(recallLimits.items,config.memory.slots))continue;
      const existing=reuse?.selected.find(x=>x.ref===c.ref);
      if(existing){
        taken.push(existing);reused=true;continue;
      }
      const a=e.attempts[attempts++];
      if(!a||a.ref!==c.ref||!ratio(a.draw)||a.draw===1||!close(a.chance,recallChance(strength,c.relevance,config.memory))||
        config.rSeriesRecallRandom==="episode"&&a.draw!==episodeRecallDraw(s.timeline,e.id,c.ref))fail();
      const picked=a!.draw<a!.chance?qualifyRecollection(source!,strength,c.relevance):null;
      if(picked){
        const after=recalledStrength(strength,config.memory);
        if(a!.after===null||!close(a!.after,after))fail();
        memory.set(k,{at:scope.at,after:a!.after!});
        taken.push(picked);
      }else if(a!.after!==null)fail();
    }
    if(attempts!==e.attempts.length||!equal(taken,e.selected)||e.reused!==(reused?reuse!.id:null))fail();
    if(auto&&e.selected.length)budget.last=e;
    budgets.set(actor,budget);
    episodes.set(e.id,e);
  }
  if(snapshot.world.attributes[recallBranchKey]!==branch)fail();
  for(const actor of Object.keys(life.actors)){
    const budget=budgets.get(actor), a=snapshot.world.attributes[recallActorKey(actor)] as
      {at:number|null;day:number;used:number;cueAt:Record<string,number>;last:{id:string;at:number}|null;place:string|null};
    if(!a||a.at!==null&&(!Number.isSafeInteger(a.at)||a.at>snapshot.world.nowMs||Math.floor(a.at/DAY_MS)!==a.day)||
      a.used!==(a.day===budget?.day?budget.used:0)||!equal(a.last,budget?.last?{id:budget.last.id,at:budget.last.scope.at}:null)||
      !equal(a.cueAt,Object.fromEntries([...(budget?.cueAt??[])].filter(([,at])=>a.at!==null&&a.at-at<recallLimits.cooldownMs))))fail();
    for(const m of s.memories[actor]!){
      const receipt=memory.get(actor+"/"+m.ref);
      if(m.lastRecall!==(receipt?.at??null)||!close(m.strength,receipt?.after??(.5+.5*m.importance)))fail();
    }
  }
  return episodes;
}

export function recallFrameEvidence(frame:Frame,actor:string,at:number,minimum:number,owner:string,
  episodes:ReadonlyMap<string,RecallEpisode>) {
  const meta=frame.recalled;
  if(!meta||!Array.isArray(meta.episodes)||meta.episodes.length!==1||!Array.isArray(meta.refs)||
    new Set(meta.refs).size!==meta.refs.length)fail();
  const e=episodes.get(meta!.episodes[0]!);
  const dialogue=owner.startsWith("v-");
  if(!e||e.scope.actor!==actor||e.scope.at>at||e.scope.at<minimum||(dialogue?
    e.kind!=="conversation"||e.key!==owner.slice(2)||e.scope.at!==at:
    e.kind==="conversation"||Math.floor(e.scope.at/DAY_MS)!==Math.floor(at/DAY_MS)||meta!.refs.length!==1))fail();
  const authorized=new Map(e!.selected.flatMap(row=>{
    if(!dialogue&&(row.detail!=="gist"||row.learnedAt>=minimum))return [];
    const r=recalledEvidence(row,e!,dialogue?"dialogue":"diary");
    return [[r.ref,r.text] as const];
  }));
  if(dialogue&&!equal(meta!.refs,[...authorized.keys()])||meta!.refs.some(ref=>!authorized.has(ref)||
      !frame.evidence.some(row=>row.ref===ref&&row.text===authorized.get(ref))))fail();
  return new Map(meta!.refs.map(ref=>[ref,authorized.get(ref)!]));
}
