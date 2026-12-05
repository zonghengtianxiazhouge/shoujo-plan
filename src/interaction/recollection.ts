import { DAY_MS } from "../core/clock.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { identifier,json,materialFingerprint } from "../core/json.ts";
import { SeededRandom } from "../core/random.ts";
import type { SimulationContext,SimulationRegistry } from "../core/registry.ts";
import type { HistoryEntry } from "../core/world.ts";
import type { ActionWorld } from "../life/actions.ts";
import { location } from "../life/places.ts";
import { MINUTE } from "../life/types.ts";
import type { CandidateLog,Fact,LifeConfig } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import type { LocalMind } from "../r3/local-life.ts";
import type { Evidence } from "../model/language.ts";
import { recallChance,recalledStrength,strengthAt } from "./memory.ts";
import { authorizedSources,sourceNotes } from "./memory-sources.ts";
import type { MemoryConcepts,MemoryScope,RememberedSource } from "./memory-sources.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import { stateOf,storeState } from "./state.ts";
import type { Frame,InteractionOptions,InteractionState,Turn } from "./types.ts";
import { dialogueOmit,semanticInput,semanticNeighbor } from "./semantic-recall.ts";
import type { SemanticHint,SemanticUse } from "./semantic-recall.ts";
import type { LifePreference } from "../life/decision.ts";
import { ordinaryRecall,recalledAction } from "./recollection-action.ts";

export const recallEdition="r4-recall.v1";
export const recallBudgetEdition="r4-afternoon-recall-slot.v1";
export const recallRandomEdition="r4-episode-random.v1";
export const recallNote="r4.recall-episode";
export const attentionEdition="r4-attention-contrast.v1";
export const attentionNote="r4.attention-choice";
export const recallBranchInput="r4.bind-branch";
export const recallBranchKey="r4.branch";
export const recallActorKey=(actor:string)=>"r4.perception."+actor;
export const recallLimits=Object.freeze({candidates:6,items:3,autonomousPerDay:3,cooldownMs:60*MINUTE,quoteClarity:.68});
const recallNoteIds:ReadonlySet<string>=new Set([recallNote]);
type CueKind="conversation"|"focus"|"arrival"|"activity"|"company"|"mood"|"quiet";
type Cue={kind:CueKind;key:string;text:string;concepts:MemoryConcepts};
type Candidate={ref:string;roots:string[];detail:RememberedSource["detail"];relevance:number;strength:number;score:number};
type Retrieved={ref:string;learnedAt:number;detail:"gist"|"quote";content:string;roots:string[];action?:string};
type Attempt={ref:string;chance:number;draw:number;after:number|null};
export type RecallEpisode={
  id:string;rules:typeof recallEdition;scope:MemoryScope;kind:CueKind;key:string;method:"lexical"|"concept";
  disposition:"sampled"|"same_wake"|"cooldown"|"day_limit"|"reserved";candidates:Candidate[];attempts:Attempt[];
  selected:Retrieved[]; reused:string|null;
  semantic?:SemanticUse;
};
export type AttentionChoice={target:string;wouldAdd:number;choice:CandidateLog};
export type RecallBias={episode:string;concerns:readonly string[];actions:readonly string[];
  observeOnly?:boolean;finish?: (choices:readonly AttentionChoice[])=>void;preference?:LifePreference};
export const attentionCompeted=(reason:string)=>["eligible","chosen","inertia","just-chosen"].includes(reason);
type Perception={actor:string;day:number;used:number;place:string|null;focus:string|null;
  mood:number|null;quiet:boolean;at:number|null;cueAt:Record<string,number>;last:{id:string;at:number}|null};
const initialPerception=(actor:string):Perception=>({actor,day:-1,used:0,place:null,focus:null,mood:null,
  quiet:false,at:null,cueAt:{},last:null});
const localBranch=(ctx:Pick<SimulationContext,"getAttribute">,s:InteractionState)=>
  (ctx.getAttribute(recallBranchKey) as string|null)??s.timeline;
export const recallEpisodeID=(scope:MemoryScope,kind:CueKind,key:string)=>[recallEdition,scope.branch,scope.actor,kind,key,scope.at].join("/");
// The lineage encodes the world seed. An episode binds the branch, actor and
// cue; a candidate keeps its draw when an unrelated candidate is removed.
export function episodeRecallDraw(lineage:string,episode:string,ref:string):number {
  const seed=Number.parseInt(materialFingerprint([recallRandomEdition,lineage,episode,ref]).slice(-8),16);
  return new SeededRandom(seed).next();
}
export const sourceRoots=(source:RememberedSource)=>source.roots.map(r=>r.kind+"/"+r.id);
const storyOf=(ctx:Pick<SimulationContext,"getAttribute">)=>ctx.getAttribute(STORY) as StoryState;
const date=(t:number)=>new Date(t).toISOString().slice(0,16).replace("T"," ");
export const recollectionPolicy=(config:Pick<InteractionOptions,"memory"|"recallVocabulary">)=>config.recallVocabulary?
  {...config.memory,aliases:[...config.memory.aliases,...config.recallVocabulary.aliases.map(g=>[...g])]}:config.memory;

export function associationDisposition(config:Pick<InteractionOptions,"rSeriesRecall"|"rSeriesRecallBudget">,at:number,used:number,
  cooling:boolean):RecallEpisode["disposition"] {
  if(used>=recallLimits.autonomousPerDay)return "day_limit";
  if(cooling)return "cooldown";
  // Spend at most two chances before noon. The remaining chance can only
  // use a cue the character actually notices in an existing later wake.
  if(config.rSeriesRecallBudget==="afternoon_slot"&&used===recallLimits.autonomousPerDay-1&&at%DAY_MS<DAY_MS/2)return "reserved";
  return config.rSeriesRecall==="same_wake"?"same_wake":"sampled";
}

export function registerRecollection(reg:SimulationRegistry,life:LifeConfig) {
  reg.registerAttribute({id:recallBranchKey,initial:null,accepts:v=>v===null||typeof v==="string"&&/^life-[a-f0-9]{32}$/u.test(v)});
  reg.registerBehavior({id:recallBranchInput,run(ctx,input){ctx.setAttribute(recallBranchKey,identifier(input));}});
  for(const actor of Object.keys(life.actors))reg.registerAttribute({id:recallActorKey(actor),initial:json(initialPerception(actor)),
    accepts(v){
      const a=v as Perception|null;
      return Boolean(a?.actor===actor&&Number.isSafeInteger(a.day)&&a.day>=-1&&Number.isSafeInteger(a.used)&&
        a.used>=0&&a.used<=recallLimits.autonomousPerDay&&a.cueAt&&typeof a.cueAt==="object");
    }});
}
export function bindRecollectionBranch(engine:SimulationEngine,branch:string) {
  if(!engine.ended&&engine.attribute(recallBranchKey)!==branch)engine.runBehavior(recallBranchInput,branch);
}
export function readRecallEpisodes(rows:readonly HistoryEntry[]):RecallEpisode[] {
  return rows.filter(h=>h.id===recallNote&&h.kind==="note").map(h=>h.payload as RecallEpisode);
}
function episodeAt(ctx:SimulationContext,id:string,at:number):RecallEpisode|undefined {
  return readRecallEpisodes(ctx.historyBetween(at,at,recallNoteIds)).find(e=>e.id===id);
}
export function scopeSources(ctx:SimulationContext,s:InteractionState,life:LifeConfig,config:InteractionOptions,
  actor:string,purpose:MemoryScope["purpose"],at=ctx.nowMs,story=storyOf(ctx),
  cut?:Pick<MemoryScope,"observationCursor"|"memoryCursor">) {
  const branch=localBranch(ctx,s), scope={branch,actor,purpose,at,
    observationCursor:cut?.observationCursor??story.nextObservation,memoryCursor:cut?.memoryCursor??s.memories[actor]!.length};
  return {scope,index:authorizedSources({branch,now:ctx.nowMs,state:s,story,
    journal:ctx.historyBetween(0,at,sourceNotes)},scope,life,config)};
}

/** Clarity is not retrieval probability. The only verbatim text this can
 * return is an actually heard or delivered span from an authorized record. */
export function qualifyRecollection(source:RememberedSource,strength:number,relevance:number):Retrieved|null {
  const common={ref:source.ref.memory,learnedAt:source.learnedAt,roots:sourceRoots(source),
    ...(source.channel==="acted"&&source.concepts.action?{action:source.concepts.action}:{})};
  if(source.detail==="gist")return {...common,detail:"gist",content:source.text};
  if(source.utterance&&strength*(.72+.28*relevance)>=recallLimits.quoteClarity){
    const {speaker,spans,program}=source.utterance;
    return {...common,detail:"quote",content:(program?"以前确实送达的程序短答":speaker==="external-voice"?"以前确实听对方说过":"自己以前确实说过")+
      "："+spans.map(span=>"「"+span+"」").join("；")};
  }
  return source.gist?{...common,detail:"gist",content:source.gist}:null;
}
export function recalledEvidence(row:Retrieved,episode:RecallEpisode,use:"dialogue"|"diary"):Evidence {
  return {ref:row.ref,text:use==="diary"?date(episode.scope.at)+" 今天想起旧事（不是今天新发生）："+row.content:
    date(row.learnedAt)+" "+(row.detail==="gist"?"只记得大意：":"清楚记得原话：")+row.content};
}

function settleEpisode(ctx:SimulationContext,s:InteractionState,life:LifeConfig,config:InteractionOptions,
  scope:MemoryScope,cue:Cue,disposition:RecallEpisode["disposition"],omit:readonly string[]=[],reuse?:RecallEpisode,
  semantic?:{hint:SemanticHint|undefined}) {
  const id=recallEpisodeID(scope,cue.kind,cue.key), prior=episodeAt(ctx,id,scope.at);
  if(prior)return prior;
  const output:RecallEpisode={id,rules:recallEdition,scope,kind:cue.kind,key:cue.key,method:"concept",disposition,
    candidates:[],attempts:[],selected:[],reused:null};
  if(disposition==="sampled"||disposition==="same_wake"){
    const policy={...recollectionPolicy(config),candidates:Math.max(s.memories[scope.actor]!.length,config.memory.candidates)};
    const index=authorizedSources({branch:scope.branch,now:ctx.nowMs,state:s,story:storyOf(ctx),
      journal:ctx.historyBetween(0,scope.at,sourceNotes)},scope,life,config);
    const candidates=index.rank(cue.text,policy,omit,cue.concepts), cap=Math.min(recallLimits.candidates,config.memory.candidates);
    const unique=(rows:typeof candidates)=>{
      const seen=new Set<string>();
      return rows.filter(({source})=>{
        const roots=sourceRoots(source);
        if(roots.some(r=>seen.has(r)))return false;
        roots.forEach(r=>seen.add(r));
        return true;
      });
    };
    let ranked=unique(candidates).slice(0,cap);
    if(semantic){
      const hint=semantic.hint;
      if(!hint)output.semantic={status:"no_local_result"};
      else {
        const bound=semanticInput(index,omit,scope,cue.key,cue.text);
        const ids=new Set(bound.entries.map(row=>row.ref));
        if(hint.actor!==scope.actor||hint.branch!==scope.branch||hint.turn!==cue.key||hint.at>scope.at||hint.input!==bound.input||
          hint.matches.some(r=>!ids.has(r.ref)))output.semantic={status:"pool_changed"};
        else {
          const prefix=ranked.slice(0,2);
          const picked=semanticNeighbor(bound.sources,prefix.map(p=>p.source),hint);
          if(!picked||picked.source.ref.memory===ranked[prefix.length]?.source.ref.memory)output.semantic={status:"no_new_root"};
          else {
            const ref=picked.source.ref.memory,m=s.memories[scope.actor]![Number(ref.slice(2))]!;
            const relevance=picked.cosine,strength=strengthAt(m,scope.at,policy);
            const score=relevance*(1+policy.recentFraction*strength+policy.importanceWeight*m.importance);
            ranked=unique([...prefix,{source:picked.source,relevance,strength,score},...candidates]).slice(0,cap);
            output.semantic={status:"selected",ref,position:prefix.length,cosine:relevance,probeAt:hint.at,input:bound.input};
          }
        }
      }
    }
    for(const row of ranked){
      const source=row.source, proof=sourceRoots(source);
      const ref=source.ref.memory;
      output.candidates.push({ref,roots:proof,detail:source.detail,relevance:row.relevance,strength:row.strength,score:row.score});
      if(disposition==="sampled"&&output.selected.length<Math.min(recallLimits.items,config.memory.slots)){
        const cached=reuse?.selected.find(x=>x.ref===ref);
        if(cached&&reuse){
          output.selected.push(cached);
          output.reused=reuse.id;
        }else{
          const chance=recallChance(row.strength,row.relevance,config.memory);
          const draw=config.rSeriesRecallRandom==="episode"?episodeRecallDraw(s.timeline,id,ref):ctx.random();
          const selected=draw<chance?qualifyRecollection(source,row.strength,row.relevance):null;
          const after=selected?recalledStrength(row.strength,config.memory):null;
          output.attempts.push({ref,chance,draw,after});
          if(selected&&after!==null){
            const m=s.memories[scope.actor]![Number(ref.slice(2))]!;
            m.strength=after;
            m.lastRecall=scope.at;
            output.selected.push(selected);
          }
        }
      }
    }
  }
  ctx.note(recallNote,json(output));
  return output;
}

function liveScope(ctx:SimulationContext,s:InteractionState,actor:string,purpose:MemoryScope["purpose"]):MemoryScope {
  return {branch:localBranch(ctx,s),actor,purpose,at:ctx.nowMs,
    observationCursor:storyOf(ctx).nextObservation,memoryCursor:s.memories[actor]!.length};
}
function livingCue(config:InteractionOptions,w:ActionWorld,m:LocalMind,last:Perception,finished:readonly Fact[],story:StoryState):Cue|undefined {
  if(last.at===null||w.person.active.some(r=>w.config.actions[r.id]!.tags?.includes("sleep")))return undefined;
  const p=location(w.person), place=p?w.config.places[p]!.label:"", concepts=p?{place:p}:{};
  const focus=m.concerns.find(c=>c.ref===m.focus);
  if(focus&&last.focus!==m.focus)return {kind:"focus",key:focus.tag,text:config.claims[focus.tag]??focus.tag,
    concepts:{tag:focus.tag}};
  // Presence alone is not a cue about someone's private life. Attach another
  // person only if the activity just reported her as an actual counterpart.
  const finishedWith=finished.find(f=>f.phase==="complete"&&f.counterpart&&w.config.actors[f.counterpart]);
  if(finishedWith)return {kind:"company",key:finishedWith.counterpart!,text:w.config.actors[finishedWith.counterpart!]!.label,
    concepts:{peer:finishedWith.counterpart!}};
  if(p!==null&&last.place!==p)return {kind:"arrival",key:p,text:place,concepts};
  const deed=finished.find(f=>f.phase==="complete"&&Object.hasOwn(w.config.experience,f.action));
  if(deed)return {kind:"activity",key:deed.action,text:w.config.actions[deed.action]!.label+" "+place,
    concepts:{...concepts,action:deed.action}};
  const feeling=w.person.mood.immediate.ease??50, band=feeling<35?0:feeling<68?1:2;
  if(last.mood!==band&&m.focus){
    const o=story.observations.find(o=>o.id===m.focus&&o.observer===w.actor);
    if(o)return {kind:"mood",key:o.tag,text:config.claims[o.tag]??o.tag,concepts:{tag:o.tag,...concepts}};
  }
  const quiet=p!==null&&!m.nearby.length&&w.person.active.every(r=>!r.plan&&r.id===w.config.waitAction);
  if(quiet&&!last.quiet&&focus)return {kind:"quiet",key:focus.tag,text:config.claims[focus.tag]??focus.tag,
    concepts:{tag:focus.tag,...concepts}};
  return undefined;
}

export function settleAssociation(ctx:SimulationContext,w:ActionWorld,m:LocalMind,finished:readonly Fact[],story:StoryState,
  config:InteractionOptions):RecallBias|undefined {
  const key=recallActorKey(w.actor), a=ctx.getAttribute(key) as Perception;
  const day=Math.floor(w.now/DAY_MS), here=location(w.person), since=w.now-recallLimits.cooldownMs;
  if(a.day!==day){a.day=day;a.used=0;}
  for(const [key,t] of Object.entries(a.cueAt))if(t<=since)delete a.cueAt[key];
  const cue=livingCue(config,w,m,a,finished,story);
  const feeling=w.person.mood.immediate.ease??50;
  a.mood=feeling<35?0:feeling<68?1:2;
  a.place=here; a.focus=m.focus;
  a.quiet=here!==null&&!m.nearby.length&&w.person.active.every(r=>!r.plan&&r.id===w.config.waitAction);
  a.at=w.now;
  let bias:RecallBias|undefined;
  const s=cue?stateOf(ctx):undefined;
  if(cue&&s?.timeline){
    const scope=liveScope(ctx,s,w.actor,"association"), topic=cue.concepts.tag?"tag:"+cue.concepts.tag:cue.kind+":"+cue.key;
    const disposition=associationDisposition(config,w.now,a.used,Object.hasOwn(a.cueAt,topic));
    const duplicate=episodeAt(ctx,recallEpisodeID(scope,cue.kind,cue.key),scope.at);
    const e=duplicate??settleEpisode(ctx,s,w.config,config,scope,cue,disposition);
    if(!duplicate&&(e.disposition==="sampled"||e.disposition==="same_wake")){
      a.used++; a.cueAt[topic]=w.now;
      if(e.selected.length){
        a.last={id:e.id,at:w.now};
        storeState(ctx,s);
        // Only an already admitted personal concern or an actual action she
        // took may nudge the existing planner. Neither can execute an action.
        const pickedRoots=new Set(e.selected.flatMap(x=>x.roots)), concerns=m.concerns
          .filter(c=>pickedRoots.has("world/"+c.root)).map(c=>c.ref);
        const actions=e.selected.flatMap(x=>x.action?[x.action]:[]);
        const policy=config.rSeriesRecallBias;
        if(ordinaryRecall(policy)){
          const preference=recalledAction(ctx,w,story,e,policy);
          if(preference)bias={episode:e.id,concerns:[],actions:[],preference};
        }else if(concerns.length||actions.length){
          bias={episode:e.id,concerns,actions,...policy?{observeOnly:policy==="observe",finish(choices:readonly AttentionChoice[]){
            if(choices.some(r=>attentionCompeted(r.choice.reason)))ctx.note(attentionNote,json({actor:w.actor,
              branch:e.scope.branch,episode:e.id,at:w.now,policy,choices}));
          }}:{}};
        }
      }
    }
  }
  ctx.setAttribute(key,json(a));
  return bias;
}

export function dialogueRecollection(ctx:SimulationContext,life:LifeConfig,config:InteractionOptions,s:InteractionState,
  t:Turn,sceneText:string,concepts:MemoryConcepts,hint?:SemanticHint):{evidence:Evidence[];recalled:NonNullable<Frame["recalled"]>} {
  const scope=liveScope(ctx,s,t.actor,"dialogue");
  const heard=heardDialogue(t,scope.at), omit=dialogueOmit(config,s,t,scope.at);
  const a=ctx.getAttribute(recallActorKey(t.actor)) as Perception;
  const previous=a.last&&a.last.at>=scope.at-recallLimits.cooldownMs?episodeAt(ctx,a.last.id,a.last.at):undefined;
  // The current scene can prompt an unprompted opening. It should not make
  // unrelated local activity outrank the question she actually heard.
  const cue={kind:"conversation" as const,key:t.id,text:t.input!==null?heard:[t.topic,sceneText].join(" "),
    concepts:t.input!==null?{}:concepts};
  const semantic=config.rSeriesRecallSemantic&&heard&&t.receipt?.scope&&!t.choice?{hint}:undefined;
  const e=settleEpisode(ctx,s,life,config,scope,cue,"sampled",t.input!==null&&!heard?s.memories[t.actor]!.map(m=>m.ref):omit,previous,semantic);
  t.rolls=e.attempts.map(({ref,chance,draw})=>({ref,chance,draw}));
  const evidence=e.selected.map(row=>recalledEvidence(row,e,"dialogue"));
  return {evidence,recalled:{episodes:[e.id],refs:evidence.map(x=>x.ref)}};
}

export function diaryRecollection(ctx:SimulationContext,actor:string,day:number):{episode:RecallEpisode;item:Evidence}|undefined {
  const a=ctx.getAttribute(recallActorKey(actor)) as Perception, last=a.last;
  if(!last||Math.floor(last.at/DAY_MS)!==day)return undefined;
  const e=episodeAt(ctx,last.id,last.at);
  // A daily entry may note that she recalled an older event. The original
  // event is never presented as a new experience of this diary day.
  const row=e?.selected.find(r=>r.learnedAt<day*DAY_MS&&r.detail==="gist");
  return e&&row?{episode:e,item:recalledEvidence(row,e,"diary")}:undefined;
}
