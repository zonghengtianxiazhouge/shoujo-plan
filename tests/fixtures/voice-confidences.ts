// Isolated policy: lower the threshold for asking to talk. The engine still
// checks contact, time, availability and permission before making an offer.
import assert from "node:assert/strict";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { confideTopic } from "../../src/interaction/relationship.ts";
import { command } from "../../src/interaction/runtime.ts";
import { WORK } from "../../src/interaction/state.ts";
import { at } from "./lived-stories.ts";
import { latest, voiceTown as town } from "./voice-line.ts";
import { type TownEngine, view } from "./voice-reviews.ts";

export async function hardEvening(){
  town.options.dependency={...town.options.dependency,needBelowEase:100,initiativeThreshold:18};
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  try{
    for(let day=7;day<=28;day++){
      e.advanceVirtual(at(day,0)-e.nowMs);
      await s.settleOfflineDay(e.nowMs,new Set(),"program");
    }
  }finally{s.close();}
  e.advanceVirtual(at(28,16,48)-e.nowMs);
  return e;
}
export function opening(e:TownEngine){
  if(e.nowMs<at(28,17,10))e.advanceVirtual(at(28,17,10)-e.nowMs);
  assert.equal(view(e).intents.lead?.topic,confideTopic,"No request to confide");
  command(e,WORK,{op:"contact",actor:"lead",timeline:view(e).timeline});
  assert.equal(latest(e).topic,confideTopic);
  return latest(e).id;
}
