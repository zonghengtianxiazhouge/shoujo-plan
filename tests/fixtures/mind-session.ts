import assert from "node:assert/strict";
import { town,at,latestTurn } from "./lived-stories.ts";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { view } from "../../src/adapters/mind-runner.ts";
import type { EngineSnapshot } from "../../src/core/world.ts";
import { json } from "../../src/core/json.ts";
import { ledger } from "../../src/interaction/mind/memory.ts";
import { COMMIT,MODE,log,type Cue,type PersonId,type Update } from "../../src/interaction/mind/types.ts";
import { ticket } from "../../src/interaction/mind/runtime.ts";
import { command } from "../../src/interaction/runtime.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";

export type Engine=ReturnType<typeof town.start>;
export const life=town.config.life;
export const voice:Cue={actor:"lead",scene:"voice",key:"voice",reason:"来话"};
export const ordinary={mind:"有点怪。",say:"啊？",mood:null,do:null};
export const page={diary:"今天又翻了一会儿书。",memory_cards:[],friend_updates:[],mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[]};
export const answer=(raw:unknown)=>({text:JSON.stringify(raw)});
export const reply=(say:string,action:string|null=null,confirm?:string)=>answer({mind:"",say,mood:null,do:{action,confirm,beat:"open"}});
export const own=(e:Engine,actor:PersonId="lead",until=e.nowMs)=>ledger(view(e),life,actor,log(e),until);
export const saved=(e:Engine)=>readManualSave(writeManualSave(e.snapshot()));
export const reload=(e:Engine)=>town.restore(saved(e));
export function rejectEdit(snapshot:EngineSnapshot,edit:(copy:EngineSnapshot)=>void){
  const copy=structuredClone(snapshot);
  edit(copy);
  assert.notDeepEqual(copy,snapshot);
  assert.throws(()=>town.restore(copy));
}

export function arrive(when=at(6,18,50)){
  const e=town.start();
  e.advanceVirtual(when-e.nowMs);
  return e;
}
export function start(when?:number){
  const e=arrive(when);
  e.runBehavior(MODE,true);
  return e;
}
// Use COMMIT directly only for the historical evidence and cursor scenarios:
// they require several independently accepted receipts in one millisecond.
export function say(e:Engine,line:string,recalled?:string[]){
  command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"turn",cue:{...voice,incoming:[line]},
    value:{mind:"",say:"我知道了。",mood:null,do:null},...recalled?{recalled}:{}}));
  return latestTurn(e).id;
}
export function decide(e:Engine,changes:Update[]=[]){
  command(e,COMMIT,json({...ticket(view(e),"lead"),kind:"judge",night:true,value:{changes}}));
}
export async function within(e:Engine,play:(s:ReturnType<typeof bindMioSession>)=>Promise<unknown>){
  const s=bindMioSession(e,town);
  try{await play(s);}finally{s.close();}
}
