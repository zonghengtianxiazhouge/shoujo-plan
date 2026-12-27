import assert from "node:assert/strict";
import { officialTown } from "../../src/app/town-session.ts";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import type { Json } from "../../src/core/json.ts";
import { plannerClaims } from "../../src/interaction/story-planner.ts";
import { command } from "../../src/interaction/runtime.ts";
import { interactionView, WORK } from "../../src/interaction/state.ts";
import { storyLifeAction, storyLifeEffects } from "../../src/life/runtime.ts";
import { at } from "./lived-stories.ts";

export function withProposal(nodes:Json[], town=officialTown()) {
  const e=town.start(20261206,"aoniwa");
  e.advanceVirtual(DAY_MS-e.nowMs%DAY_MS);
  const state=interactionView(e),job=Object.values(state.jobs).filter(j=>j.task==="story").at(-1)!;
  const ticket={timeline:state.timeline,id:job.id,task:job.task,attempt:job.attempt};
  command(e,WORK,{op:"claim",...ticket,refs:[]});
  command(e,WORK,{op:"result",...ticket,attempt:ticket.attempt+1,value:{candidate:{kind:"graph",nodes,causes:[]}},mode:"model"});
  const s=bindMioSession(e,town);
  return {town,e,s,until:(to:number)=>s.advance(to-e.nowMs)};
}
export function musicGraph(gear:"absent"|"kept"|"lost"="lost"){
  const town=officialTown(),life=town.config.life,planner=town.options.storyPlanner!;
  // Extend only the catalogue. The engine chooses, adjusts and records the outcome.
  const a=life.actions["listen-music"]!;
  planner.activities.mono={label:a.label,minutes:a.minutes,action:"listen-music",place:"room",
    scores:[{actor:"lead",trait:"sincere",weight:.75,base:7,threshold:20}],details:"在家戴上耳机，听完一段音乐。"};
  Object.assign(town.options.claims,plannerClaims(planner));
  // Change only the circumstances: actual inventory before the offer, and
  // in the interrupted evening, a real wash followed by loss of the headphones.
  town.registry.registerEvent({id:"test.headphones",handle(ctx,delta){
    storyLifeEffects(life,ctx,"lead","test.headphones",{resources:{headphones:Number(delta)}});
  }});
  town.registry.registerEvent({id:"test.wash",handle(ctx){
    assert.equal(storyLifeAction(life,ctx,"lead","wash","test.wash",true),null);
  }});
  town.registry.registerBehavior({id:"test.evening",run(ctx){
    if(gear!=="absent")ctx.scheduleAt(at(7,16,8),"test.headphones",1);
    if(gear==="lost"){
      ctx.scheduleAt(at(7,18,10),"test.wash",null);
      ctx.scheduleAt(at(7,18,16),"test.headphones",-1);
    }
  }});
  const game=withProposal([{id:"totally-new",kind:"activity",use:"mono",offerAt:970,window:[1091,1220],next:{done:"completed"}}],town);
  command(game.e,"test.evening",null);
  return game;
}
export const budgetGraph=()=>withProposal([{id:"fold",kind:"activity",use:"budget",offerAt:971,window:[1090,1235],next:{done:"completed"}}]);
