import type { NarrativeFact, Observation, StoryState } from "../story/types.ts";
import type { Turn } from "./types.ts";

// This field is authored on a world fact, never on a player claim or model draft.
export function ownerOnly(fact: NarrativeFact | undefined) {
  const data=fact?.data;
  return data&&typeof data==="object"&&!Array.isArray(data)&&data.dialogueVisibility==="owner_only" ? data : undefined;
}

export function protectedObservation(story:StoryState, observation:Observation|undefined) {
  while(observation?.source){
    const older=story.observations[Number(observation.source.slice(2))];
    if(!older||older.id!==observation.source||older.order>=observation.order)return false;
    observation=older;
  }
  return Boolean(observation?.fact&&ownerOnly(story.facts[Number(observation.fact.slice(2))]));
}

/** Export only a permission cue, never the subject, claim, original or a ref.
 * A question about someone else's hidden fact yields no cue at all. */
export function actorKeepsTopic(turn:Turn,story:StoryState,heard:string) {
  const cut=turn.frame?.dossier?.observationCursor;
  return Boolean(heard&&cut!==undefined&&story.observations.some(o=>{
    if(o.observer!==turn.actor||o.channel!=="experienced"||o.order>=cut||!o.fact)return false;
    const f=story.facts[Number(o.fact.slice(2))], restriction=ownerOnly(f);
    return f?.actors.includes(turn.actor)&&typeof restriction?.subject==="string"&&
      restriction.subject.length>=2&&heard.includes(restriction.subject);
  }));
}
