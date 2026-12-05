import { DAY_MS } from "../core/clock.ts";
import type { EngineSnapshot,HistoryEntry } from "../core/world.ts";
import type { Fact,LifeConfig } from "../life/types.ts";
import type { TimelineOrigin } from "../storage/timeline.ts";
import { STORY } from "../story/runtime.ts";
import type { NarrativeFact,Observation,StoryState } from "../story/types.ts";
import { rank } from "./memory.ts";
import { memoryAppointment, memoryRevisionNote } from "./memory-revisions.ts";
import type { MemoryRevision } from "./memory-revisions.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import { ownerOnly } from "./private-dialogue.ts";
import { claimLabel } from "./appointment-notice.ts";
import { STATE } from "./state.ts";
import type { InteractionOptions,InteractionState,Memory,MemoryPolicy } from "./types.ts";

export const memorySourceEdition="r4-memory-source.v1";
export const replyGistEdition="r4-reply-gist.v1";
export type MemoryPurpose="dialogue"|"diary"|"reflection"|"association"|"practice";
export type MemoryScope=Readonly<{branch:string;actor:string;at:number;observationCursor:number;memoryCursor:number;purpose:MemoryPurpose}>;
type SourceRef=Readonly<{branch:string;actor:string;memory:string}>;
type Channel=Observation["channel"]|"acted"|"heard"|"spoken"|"derived";
type EventRoot=Readonly<{branch:string;lineage:string;id:string;happenedAt:number;kind:"world"|"activity"|"utterance"}>;
export type RememberedSource=Readonly<{
  ref:SourceRef; roots:readonly EventRoot[]; learnedAt:number; channel:Channel;
  detail:"gist"|"quote_source"; text:string; gist?:string;
  concepts:MemoryConcepts;
  appointment?:"arranged"|"replacement"|"withdrawal";
  utterance?:Readonly<{turn:string;speaker:string;to:string;at:number;spans:readonly string[];program?:true}>;
}>;
export type MemoryConcepts=Readonly<{tag?:string;place?:string;action?:string;peer?:string}>;
type BoundSource=Readonly<{snapshot:EngineSnapshot; timeline:TimelineOrigin}>;
type Labels=Pick<InteractionOptions,"claims"|"actorClaimView"|"rSeriesMemoryRevisions"|"rSeriesReplyGist">;
type SourceMaterial=Readonly<{branch:string;now:number;state:InteractionState;story:StoryState;journal:readonly HistoryEntry[]}>;
const player="external-voice";
export const sourceNotes:ReadonlySet<string>=new Set(["life.action","story.fact",memoryRevisionNote]);
export const appointmentMemoryEvidence=(source:RememberedSource)=>source.appointment?
  {ref:source.ref.memory,text:new Date(source.learnedAt).toISOString().slice(0,16).replace("T"," ")+" "+source.text}:undefined;

/** Read an admitted snapshot, not a collection of records supplied to a model.
 * The current branch carries its actual ancestral prefix. No parent or sibling
 * file is loaded, even when it has the same world clock or local IDs. */
export function memorySources(bound:BoundSource,scope:MemoryScope,life:LifeConfig,labels:Labels) {
  const {snapshot,timeline}=bound;
  return authorizedSources({branch:timeline.id,now:snapshot.world.nowMs,state:snapshot.world.attributes[STATE] as InteractionState,
    story:snapshot.world.attributes[STORY] as StoryState,journal:snapshot.journal},scope,life,labels);
}

/** Transactional callers give the same reader only the state and the permitted journal columns. */
export function authorizedSources(material:SourceMaterial,scope:MemoryScope,life:LifeConfig,labels:Labels) {
  const {state:s,story,journal}=material;
  const own=s?.memories[scope.actor];
  const integer=(n:number,upper:number)=>Number.isSafeInteger(n)&&n>=0&&n<=upper;
  if(material.branch!==scope.branch||!own||!Object.hasOwn(life.actors,scope.actor)||!integer(scope.at,material.now)||
    !integer(scope.observationCursor,story.nextObservation)||!integer(scope.memoryCursor,own.length))
    throw Error("记忆资格须绑定当前分支、本人和冻结游标");

  const items:RememberedSource[]=[], byLocal=new Map<string,RememberedSource>(), indexes:Memory[]=[];
  const rootScope={branch:scope.branch,lineage:s.timeline};
  // Index by observer before assigning their k-* references. An observation
  // elsewhere (even a deliberately marked public fact) cannot fill this array.
  const ownObservations=story.observations.filter(o=>o.order<scope.observationCursor&&o.observer===scope.actor&&o.at<=scope.at);
  const memoryByObservation=new Map<string,string>(), notices=new Map<string,MemoryRevision>();
  const currentByRoot=new Map<string,string>(), updatedFacts=new Map<string,string>();
  if(labels.rSeriesMemoryRevisions)for(const m of own.slice(0,scope.memoryCursor)){
    const o=m.source==="claim"&&ownObservations[Number(m.original.slice(2))];
    if(o&&m.actor===scope.actor&&m.timeline===s.timeline&&m.at===o.at)memoryByObservation.set(o.id,m.ref);
  }
  const completions=new Map<string,{fact:Fact;at:number}>();
  const sleeping=new Set<string>(), asleepAtFact=new Map<string,Set<string>>();
  for(const row of journal){
    if(row.atMs>scope.at)break;
    if(row.kind!=="note")continue;
    if(labels.rSeriesMemoryRevisions&&row.id===memoryRevisionNote){
      const n=row.payload as MemoryRevision;
      const ref=n.actor===scope.actor&&n.lineage===s.timeline&&memoryByObservation.get(n.previous)&&memoryByObservation.get(n.observation);
      if(ref){
        notices.set(n.observation,n);
        currentByRoot.set(n.root,ref);
        const o=story.observations[Number(n.observation.slice(2))];
        if(o?.fact)updatedFacts.set(o.fact,n.root);
      }
    }
    if(row.id==="story.fact")asleepAtFact.set((row.payload as {id:string}).id,new Set(sleeping));
    if(row.id!=="life.action")continue;
    const fact=row.payload as Fact;
    if(fact.actor===scope.actor&&fact.phase==="complete")completions.set("a-"+fact.serial,{fact,at:row.atMs});
    if(life.actions[fact.action]?.tags?.includes("sleep")&&fact.phase!=="progress"){
      if(fact.phase==="start"||fact.phase==="resume")sleeping.add(fact.actor);
      else sleeping.delete(fact.actor);
    }
  }
  function observation(id:string):Observation|undefined {
    const i=Number(id.slice(2)), o=story.observations[i];
    return o?.id===id&&o.order===i&&o.order<scope.observationCursor&&o.at<=scope.at?o:undefined;
  }
  function worldFact(id:string|null):NarrativeFact|undefined {
    if(id===null)return undefined;
    const i=Number(id.slice(2)),f=story.facts[i];
    return f?.id===id&&f.order===i&&f.at<=scope.at?f:undefined;
  }
  function factBehind(o:Observation) {
    let earliest=o;
    while(earliest.channel==="told"){
      const ancestor=earliest.source&&observation(earliest.source);
      if(!ancestor||ancestor.observer!==earliest.from||ancestor.order>=earliest.order||ancestor.at>earliest.at||
        ancestor.tag!==earliest.tag||earliest.fact!==null)return undefined;
      earliest=ancestor;
    }
    if(earliest.source!==null||earliest.from!==null)return undefined;
    const f=worldFact(earliest.fact);
    return f?.at===earliest.at?{root:earliest,fact:f}:undefined;
  }
  function awakeWitness(o:Observation,f:NarrativeFact):boolean {
    if(o.channel!=="witnessed")return false;
    if(f.kind==="intervention"||f.kind==="history")return true; // given by the authorized intervention or author
    const actors=asleepAtFact.get(f.id);
    return !!actors&&!actors.has(o.observer);
  }
  // A completed joint action and its actor-specific account have one root.
  // Do not collapse arbitrary cause chains (which can be separate attempts).
  const eventRoot=(f:NarrativeFact):EventRoot=>{
    const cause=f.tag==="r3-social-lived"&&f.causes.length===1?worldFact(f.causes[0]!.id):undefined;
    const origin=cause&&cause.tag==="r3-social-done"?cause:f;
    return {...rootScope,id:origin.id,happenedAt:origin.at,kind:"world"};
  };
  const forPractice=scope.purpose==="practice";
  const retired=new Set<string>();
  for(let i=0;i<scope.memoryCursor;i++){
    const m=own[i]!;
    if(m.actor!==scope.actor||m.timeline!==s.timeline||m.at>scope.at||m.ref!=="m-"+i)continue;
    const ref={actor:scope.actor,branch:scope.branch,memory:m.ref}, common={ref,learnedAt:m.at,detail:"gist" as const};
    let picked:RememberedSource|undefined;
    if(m.source==="claim"){
      const o=ownObservations[Number(m.original.slice(2))];
      const base=o&&factBehind(o);
      if(!o||m.original!=="k-"+Number(m.original.slice(2))||o.at!==m.at||!base||ownerOnly(base.fact)||
        base.root.channel==="witnessed"&&!awakeWitness(base.root,base.fact)||forPractice&&(o.channel!=="experienced"||
          !base.fact.actors.includes(scope.actor)))continue;
      const label=claimLabel(story,o,labels.claims);
      const projected=labels.actorClaimView&&Object.hasOwn(labels.actorClaimView,label)?labels.actorClaimView[label]:undefined;
      if(!projected&&label.startsWith("divine-")||projected?.witness&&!awakeWitness(base.root,base.fact))continue;
      const text=projected?.text??label;
      const lead=o.channel==="told"?life.actors[o.from!]?.label+"转述":
        ({experienced:"亲历",witnessed:"目击",notified:"收到通知"} as const)[o.channel];
      const place=o.channel==="experienced"||o.channel==="witnessed"?base.fact.place:null;
      const plan=labels.rSeriesMemoryRevisions?memoryAppointment(story,life,o,notices.get(o.id)):undefined;
      const root=plan?.root??worldFact(updatedFacts.get(base.fact.id)??null)??base.fact;
      const canonical=currentByRoot.get(root.id);
      if(canonical&&canonical!==m.ref)retired.add(m.ref);
      picked={...common,channel:o.channel,text:plan?.text??lead+"："+text,roots:[eventRoot(root)],
        concepts:{tag:o.tag,...(plan?{place:plan.place}:place?{place}:{}),...(o.from?{peer:o.from}:{})},
        ...(plan?{appointment:plan.change??"arranged"}:{})};
    }else if(m.source==="activity"){
      const done=completions.get(m.original), label=done&&life.actions[done.fact.action]?.label;
      if(!done||!label||done.at!==m.at)continue;
      picked={...common,channel:"acted",text:"亲历：完成了"+label,concepts:{action:done.fact.action,place:done.fact.place,
        ...(done.fact.counterpart?{peer:done.fact.counterpart}:{})},
        roots:[{...rootScope,id:scope.actor+"/"+m.original,happenedAt:done.at,kind:"activity"}]};
    }else if(m.source==="heard"||m.source==="reply"){
      if(forPractice)continue;
      const turn=s.turns[m.original], hearing=m.source==="heard";
      if(!turn||turn.id!==m.original||turn.actor!==scope.actor||turn.at>scope.at||
        turn.reply?.perspective&&turn.reply.at<=scope.at)continue;
      const at=hearing?turn.receipt?.at:turn.reply?.at;
      if(at!==m.at)continue;
      const source=turn.receipt?.appraisal?.source;
      if(!hearing&&turn.reply?.mode==="mock"&&source&&source!=="program"&&source!=="model")continue;
      const scopeOfSpeech=turn.receipt?.scope;
      const text=hearing?heardDialogue(turn,scope.at):turn.reply?.text;
      if(!text||labels.rSeriesReplyGist&&!hearing&&turn.input!==null&&!heardDialogue(turn,scope.at))continue;
      const spans=hearing&&scopeOfSpeech&&typeof scopeOfSpeech!=="string"?
        [...scopeOfSpeech.personal,...(scopeOfSpeech.past??[])].sort((a,b)=>turn.input!.indexOf(a)-turn.input!.indexOf(b)):[text];
      // A clause-limited receipt proves those separate spans, not a single
      // quote assembled across ignored material.
      const kinds=new Set(turn.receipt?.meanings.map(m=>m.kind));
      const program=!hearing&&Boolean(turn.reply?.programVoice);
      const gist=hearing?kinds.has("share")?"对方谈过自己的近况，具体原话已模糊":kinds.has("care")?
        "对方以前表达过关心，具体原话已模糊":kinds.has("ask")?"对方问过一件事，具体原话已模糊":undefined:undefined;
      // Remembering that I responded is weaker than remembering what I said.
      // No summary of the old draft or its world claims can supply that basis.
      const replyGist=labels.rSeriesReplyGist&&!hearing ? program?"当时送达过一条程序短答，内容已模糊":
        turn.input===null?"自己以前主动开过口，具体原话已模糊":kinds.has("ask")?"自己以前回应过对方的一个问题，具体原话已模糊":
        "自己以前回过对方一段话，具体原话已模糊":undefined;
      picked={...common,channel:hearing?"heard":"spoken",detail:"quote_source",concepts:{peer:player},
        ...(gist||replyGist?{gist:gist??replyGist!}:{}),
        text:(hearing?"当时听到对方说：":"自己当时说过：")+text,
        utterance:{turn:turn.id,speaker:hearing?player:scope.actor,to:hearing?scope.actor:player,at,spans,
          ...(labels.rSeriesReplyGist&&program?{program:true as const}:{})},
        roots:[{...rootScope,id:turn.id+"/"+m.source,happenedAt:at,kind:"utterance"}]};
    }else if(m.source==="summary"){
      if(forPractice)continue;
      const match=/^(.+)\.([0-9]+)$/u.exec(m.original);
      const page=match?s.pages[match[1]!]:undefined, summary=page?.result?.summaries[Number(match?.[2])];
      const last=(page?.day??0)*DAY_MS+DAY_MS-1;
      if(!summary||page?.actor!==scope.actor||m.at<=last)continue;
      const anchors=summary.refs.flatMap(key=>{
        const p=byLocal.get(key);
        return p&&p.channel!=="derived"&&p.learnedAt<=last&&page.frame.evidence.some(e=>e.ref===key)&&
          !p.roots.some(r=>r.kind==="world"&&currentByRoot.has(r.id))&&
          (p.detail!=="quote_source"||p.gist)?[p]:[];
      });
      if(!anchors.length)continue;
      picked={...common,channel:"derived",text:"日记回想提到："+anchors.map(p=>p.gist??p.text).join("；"),concepts:{},
        roots:[...new Map(anchors.flatMap(p=>p.roots.map(r=>[r.kind+"/"+r.id,r] as const))).values()]};
    }
    if(picked){items.push(picked);byLocal.set(m.ref,picked);if(!retired.has(m.ref))indexes.push({...m,text:picked.text});}
  }
  return {version:memorySourceEdition,items:items as readonly RememberedSource[],retired:(ref:string)=>retired.has(ref),
    resolve(ref:SourceRef){return ref.branch===scope.branch&&ref.actor===scope.actor?byLocal.get(ref.memory):undefined;},
    rank(cue:string,policy:MemoryPolicy,omit:readonly string[]=[],concepts?:MemoryConcepts){
      const matches=(m:Memory)=>{
        const keys=byLocal.get(m.ref)!.concepts;
        return Math.min(.76,(concepts?.tag&&concepts.tag===keys.tag? .54 : 0)+
          (concepts?.action&&concepts.action===keys.action? .40 : 0)+
          (concepts?.place&&concepts.place===keys.place? .15 : 0)+
          (concepts?.peer&&concepts.peer===keys.peer? .25 : 0));
      };
      return rank(indexes,{actor:scope.actor,timeline:s.timeline,at:scope.at},cue,policy,omit,concepts?matches:undefined)
        .map(({m,...scores})=>({source:byLocal.get(m.ref)!,...scores}));
    }};
}
