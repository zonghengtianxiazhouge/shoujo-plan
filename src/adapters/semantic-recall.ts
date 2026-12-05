import type { SimulationEngine } from "../core/engine.ts";
import { json } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { memorySources } from "../interaction/memory-sources.ts";
import type { MemoryScope } from "../interaction/memory-sources.ts";
import { heardText } from "../interaction/recent-dialogue.ts";
import { recallBranchKey } from "../interaction/recollection.ts";
import { dialogueOmit,readSemanticHint,semanticInput } from "../interaction/semantic-recall.ts";
import type { SemanticMatch,SemanticPool } from "../interaction/semantic-recall.ts";
import { interactionView } from "../interaction/state.ts";
import type { InteractionOptions } from "../interaction/types.ts";
import type { LifeConfig } from "../life/types.ts";
import { recordedHearing } from "../model/speech-scope.ts";
import { readSubjectiveHearing } from "../model/social-hearing.ts";
import { storyView } from "../story/runtime.ts";

export type SemanticTrialPort=Readonly<{life:LifeConfig;rank(pool:SemanticPool,signal:AbortSignal):Promise<readonly SemanticMatch[]>}>;

// Never hand a world, sibling actor, or unsent draft to the local encoder.
// The output is re-admitted by the engine after hearing has settled.
export async function probeSemanticRecall(e:SimulationEngine,config:InteractionOptions,port:SemanticTrialPort,
  owner:string,hearing:Json,signal:AbortSignal) {
  const s=interactionView(e), t=s.turns[owner];
  if(!config.rSeriesRecallSemantic||!t?.input||t.choice||!hearing||typeof hearing!=="object"||!Object.hasOwn(hearing,"scope"))return;
  const valid=t.hearing?readSubjectiveHearing(hearing,t.input,t.hearing.offer,true):recordedHearing(hearing,t.input);
  const cue=heardText(t.input,valid.scope);
  if(!cue.trim())return;
  const at=e.nowMs, branch=(e.attribute(recallBranchKey) as string|null)??s.timeline;
  const scope:MemoryScope={actor:t.actor,branch,at,purpose:"dialogue",memoryCursor:s.memories[t.actor]!.length,observationCursor:storyView(e).nextObservation};
  const index=memorySources({snapshot:e.snapshot(),timeline:{id:branch,parent:null,forkAt:null}},scope,port.life,config);
  const {input,entries}=semanticInput(index,dialogueOmit(config,s,t,at),scope,t.id,cue);
  if(!entries.length)return;
  const deadline=AbortSignal.any([signal,AbortSignal.timeout(1500)]);
  let cancel=()=>{};
  try {
    deadline.throwIfAborted();
    const stop=new Promise<never>((_,reject)=>{
      cancel=()=>reject(deadline.reason);
      deadline.addEventListener("abort",cancel,{once:true});
    });
    const matches=await Promise.race([port.rank({cue,entries},deadline),stop]);
    deadline.throwIfAborted();
    return readSemanticHint(json({actor:t.actor,branch,turn:t.id,at,input,matches}));
  } catch {return undefined;} // The saved episode marks that no local result was used.
  finally {deadline.removeEventListener("abort",cancel);}
}
