import assert from "node:assert/strict";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { officialTown } from "../../src/app/town-session.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { interactionView } from "../../src/interaction/state.ts";
import { storyView } from "../../src/story/runtime.ts";

export const at=(day:number,hour:number,minute=0)=>Date.UTC(2026,11,day,hour,minute);
export const town=officialTown();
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

// Normal public session inputs only. No insertion of a fact or appointment,
// no overrides of a trait, balance, location, reply, consent or calendar.
export async function playUntil(which:"sheet"|"book"|"lunch") {
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  const until=(when:number)=>s.advance(when-e.nowMs);
  if(which==="sheet"){
    await meetVoice(e,s);
    await until(at(7,18));
    assert.ok(moment(e,"campus-incident"));
    await s.say("要不找班主任单独聊聊分组吧？");
    assert.equal(latestTurn(e).reply?.takeIdea,true);
    await until(at(16,16,20));
    assert.ok(moment(e,"teacher-listened")&&moment(e,"sheet-agreed"));
    assert.ok(storyView(e).active["campus-crisis"]?.slot?.stage==="actual");
  }else if(which==="book"){
    await until(at(7,18,32));
    assert.equal(moment(e,"book-bought"),undefined);
  }else{
    await until(at(14,18));
    assert.equal((await s.submit("help-teacher","给她和班主任单独聊聊的机会")).status,"registered");
    await until(at(16,13,5));
    assert.equal(moment(e,"lunch-apart"),undefined);
  }
  return {e,s,until};
}
