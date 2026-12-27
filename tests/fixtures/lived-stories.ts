import { mechanismTown } from "./mechanism-town.ts";
import {sendLifeInput} from "../../src/life/runtime.ts";
import assert from "node:assert/strict";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { officialTown } from "../../src/app/town-session.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { interactionView } from "../../src/interaction/state.ts";
import { storyView } from "../../src/story/runtime.ts";

export const at=(day:number,hour:number,minute=0)=>Date.UTC(2026,11,day,hour,minute);
export const town=officialTown();

// Component scenarios for uncommon purchases. Put the errand on an isolated
// calendar; never preload the object, receipt, scene, consent or dialogue.
// Current routes, opening times, interruptions, stock and checkout still apply.
export const scenarioTown=mechanismTown(),errands=mechanismTown();
for(const [id,action,day,start,place] of [
  ["book-shop","buy-novel",1,1109,"bookstore"],
  ["milk-tue","milk",2,784,"convenience"],
  ["milk-sat","milk",6,827,"convenience"],
] as const)errands.config.life.actors.lead!.weekly.push({
  id,action,days:[day],start,place,lead:15,window:30,weight:80,
});
export const moment=(e:SimulationEngine,tag:string)=>storyView(e).facts.find(f=>f.chain===null&&f.tag===tag);
export const latestTurn=(e:SimulationEngine)=>Object.values(interactionView(e).turns).filter(t=>t.input!==null).at(-1)!;
export const suggestion="你先把自己的那一栏写好，莉奈那栏留给她自己填吧。";

// Some old scenarios start with Mio bringing news to a listener. Meet her
// while she's free, without proposing a plan or inserting a relationship.
export async function meetVoice(e:SimulationEngine,session:{
  advance(ms:number):Promise<unknown>;say(line:string):Promise<unknown>;
},when=at(6,21)){
  await session.advance(when-e.nowMs);
  for(const line of ["喂？能听见我吗？","叫我晚风就好。"]){
    await session.say(line);
    const turn=latestTurn(e);
    assert.equal(turn.input,line);
    assert.equal(turn.receipt?.scope,"personal");
    assert.ok(turn.reply);
  }
}

// Test controls affect only the circumstances. Never insert a fact or a reply.
export async function playUntil(which:"sheet"|"book"|"lunch") {
  const scenario=which==="book"?errands:scenarioTown;
  const e=scenario.start(20261206),s=bindMioSession(e,scenario);
  const until=async(when:number)=>{
    if(which==="sheet"&&e.nowMs===at(16,16,20)&&when>=at(16,16,21)){
      // A short closure interrupts a real joint action, not its witnesses.
      sendLifeInput(e,{type:"environment",place:"classroom",closed:true});
      await s.advance(60_000);
      sendLifeInput(e,{type:"environment",place:"classroom",closed:false});
    }
    await s.advance(when-e.nowMs);
  };
  if(which==="sheet"){
    await meetVoice(e,s);
    await until(at(7,18));
    assert.ok(moment(e,"campus-incident"));
    await s.say("要不找班主任单独聊聊分组吧？");
    assert.equal(latestTurn(e).reply?.takeIdea,true);
    await until(at(16,16,20));
    assert.ok(moment(e,"teacher-listened")&&moment(e,"sheet-agreed"));
    assert.equal(storyView(e).active["campus-crisis"]?.slot?.stage,"actual");

  }else if(which==="book"){
    await until(at(7,18,32));
    assert.equal(moment(e,"book-bought"),undefined);
  }else{
    await until(at(7,12,20));
    assert.equal(moment(e,"lunch-apart"),undefined);
  }
  return {e,s,until};
}
