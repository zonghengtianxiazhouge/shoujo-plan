import type {ResolvedScene} from "./types.ts";

/** The authoritative caller supplies *current* observable facts. History is not a queue for
 * missed scenes. A read-only predicate, not a conversation/message count, authorizes an outcome. */
export type CurrentOutcome=(timelineId:string,factIds:readonly string[])=>boolean;
export function isLiveOutcome(scene:ResolvedScene,current:CurrentOutcome,shown:ReadonlySet<string>){
  return scene.mode==="live" && scene.sourceFactIds.length>0 && !shown.has(sceneIdentity(scene)) &&
    current(scene.timelineId,scene.sourceFactIds);
}
export const sceneIdentity=(s:ResolvedScene)=>s.timelineId+"\u0000"+s.sceneInstanceId;
