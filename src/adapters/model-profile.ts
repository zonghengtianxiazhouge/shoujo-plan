// A remembered credential is an opaque authorization to request one exact
// configured route, never the persisted API key. Main validates the same scope.
export type ModelLane = "ordinary" | "wish";
export type ModelProfileTask = "understand" | "express" | "daily" | "story" | "plan" | "verify" | "autonomy" | "social" | "growth" | "oracle";
export type SavedModelCredential = { lane:ModelLane; profile:string; slot:"root"|ModelProfileTask };
export type ModelCredential = string | SavedModelCredential;
export type RememberVerifiedModel = () => Promise<SavedModelCredential|undefined>;
import type { ModelProtocol, ModelEffort } from "./provider-api.ts";

type Row = { model:string; using?:ModelProfileTask; effort?:ModelEffort; provider?:{preset:string; protocol:ModelProtocol; baseURL:string} };
export type ModelFields = { root:Row; tasks:Partial<Record<ModelProfileTask,Row>> };
export type ModelProfileInput = { root:Row & { key:string }; tasks:Partial<Record<ModelProfileTask,Row & { key?:string }>> };
export type ModelProfile = { id:string; root:Row & { hasKey:boolean }; tasks:Partial<Record<ModelProfileTask,Row & { hasKey?:boolean }>> };
export type ModelProfiles = { available:boolean; profiles:Partial<Record<ModelLane,ModelProfile>>; unreadable:ModelLane[] };
/** Carry only public form values over the title → game boundary. */
export function displayFields(input:ModelProfileInput):ModelFields {
  const publicRow=({model,provider,effort,using}:Row)=>({model,...using?{using}:{},...provider?{provider}:{},...effort?{effort}:{}});
  return {root:publicRow(input.root),tasks:Object.fromEntries(Object.entries(input.tasks).map(([task,row])=>[task,publicRow(row)]))};
}
export function savedModelCredential(lane:ModelLane,profile:ModelProfile,slot:SavedModelCredential["slot"]):SavedModelCredential {
  return {lane,profile:profile.id,slot};
}

export function matchesModelProfile(input:ModelProfileInput,saved:ModelProfile):boolean {
  function same(a:Row|undefined,b:Row|undefined) {
    if(!a || !b)return a===b;
    return a.using===b.using && a.model===b.model && a.effort===b.effort && a.provider?.preset===b.provider?.preset &&
      a.provider?.protocol===b.provider?.protocol && a.provider?.baseURL===b.provider?.baseURL;
  }
  if(!same(input.root,saved.root))return false;
  const tasks=Object.keys(input.tasks) as ModelProfileTask[];
  return tasks.length===Object.keys(saved.tasks).length && tasks.every(task=>same(input.tasks[task],saved.tasks[task]));
}
