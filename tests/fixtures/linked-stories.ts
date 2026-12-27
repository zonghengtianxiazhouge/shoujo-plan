import { officialTown } from "../../src/app/town-session.ts";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import type { Json } from "../../src/core/json.ts";
import { plannerClaims } from "../../src/interaction/story-planner.ts";
import { command } from "../../src/interaction/runtime.ts";
import { interactionView, WORK } from "../../src/interaction/state.ts";

export function withProposal(nodes:Json[], music=false) {
  const town=officialTown(),e=town.start(20261206,"aoniwa");
  const planner=town.options.storyPlanner!;
  if(music){
    // Extend the action catalogue only. No new episode, dialogue, assertion
    // or caption handler is installed for the name of this new proposal.
    const a=town.config.life.actions["listen-music"]!;
    planner.activities.mono={label:a.label,minutes:a.minutes,action:"listen-music",place:"room",
      scores:[{actor:"lead",trait:"sincere",weight:.75,base:7,threshold:20}],details:"在家戴上耳机，听完一段音乐。"};
    Object.assign(town.options.claims,plannerClaims(planner));
  }
  e.advanceVirtual(DAY_MS-e.nowMs%DAY_MS);
  const state=interactionView(e),job=Object.values(state.jobs).filter(j=>j.task==="story").at(-1)!;
  const ticket={timeline:state.timeline,id:job.id,task:job.task,attempt:job.attempt};
  command(e,WORK,{op:"claim",...ticket,refs:[]});
  command(e,WORK,{op:"result",...ticket,attempt:ticket.attempt+1,value:{candidate:{kind:"graph",nodes,causes:[]}},mode:"model"});
  const s=bindMioSession(e,town);
  return {town,e,s,until:(to:number)=>s.advance(to-e.nowMs)};
}
export const musicGraph=()=>withProposal([{id:"totally-new",kind:"activity",use:"mono",offerAt:970,window:[1091,1220],next:{done:"completed"}}],true);
export const budgetGraph=()=>withProposal([{id:"fold",kind:"activity",use:"budget",offerAt:971,window:[1090,1235],next:{done:"completed"}}]);
