import { MINUTE } from "../life/types.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import type { Turn } from "./types.ts";
import { gestureNames, motifNames, pickLine, trialOf } from "./voice-scenes.ts";

export const voiceWindowHours=6;
export const voiceWindowMs=voiceWindowHours*60*MINUTE;
export type VoiceExchange={
  at:number;input:string|null;heardAt?:number;
  say?:string;silent?:true;action?:string;impression?:true;heardBefore?:string;
};
const gestures={...gestureNames,heart:"比了个心",look:"四下看了看"};
// This is a derived projection, not another transcript or a buffer attached
// to the session. Start with the actor's prior turns in the current branch.
export function dialogueWindow(prior:Turn[],at:number,withdrawn:ReadonlySet<string>,attributions?:ReadonlyMap<string,string>){
  const exchanges:VoiceExchange[]=[];
  for(const t of prior){
    const row=exchangeAt(t,at,at-voiceWindowMs,withdrawn,attributions);
    if(row)exchanges.push(row);
  }
  return exchanges;
}

// Review and live dialogue use the same evidence: no unseen clauses,
// still-hidden hand or prose describing an action that was never delivered.
export function exchangeAt(t:Turn,at:number,since:number,withdrawn:ReadonlySet<string>,attributions?:ReadonlyMap<string,string>){
  const reply=t.reply&&t.reply.at<=at?t.reply:undefined;
  const silent=t.silence&&t.silence.at<=at;
  const done=reply?.at??(silent?t.silence!.at:t.receipt?.at);
  if(done===undefined||done>at||done<since||withdrawn.has(t.id))return;
  const heard=heardDialogue(t,at);
  if(t.input!==null&&!heard||!heard&&!reply&&!silent)return;
  const row:VoiceExchange={at:done,input:heard||null};
  if(heard&&t.receipt!.at!==done)row.heardAt=t.receipt!.at;
  if(reply){
    row.say=reply.text;
    const said=attributions?.get(t.id);
    if(said)row.heardBefore=said;
    if(reply.perspective)row.impression=true;
  }else if(silent)row.silent=true;
  const scene=t.encounter, details=[];
  if(scene?.pick&&t.receipt&&t.receipt.at<=at)details.push(pickLine(scene.pick,true));
  if(scene?.cancel)details.push("这次说好不见了。");
  if(reply||silent){
    const r=t.reaction, test=trialOf(t);
    if(test)details.push("我"+gestures[test]+"，让那头猜。");
    else if(r?.move&&Object.hasOwn(gestures,r.move))details.push("我"+gestures[r.move as keyof typeof gestures]+"。");
    if(r?.show&&scene?.picture)details.push("我给那头看了画的"+motifNames[scene.picture.motif]+"。");
  }
  if(details.length)row.action=details.join("");
  return row;
}
