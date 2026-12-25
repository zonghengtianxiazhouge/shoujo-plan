// Gemini v2.4b fixed dialogues. No user profile, model bypass or extra lines.
import {writeFile} from "node:fs/promises";
import {join} from "node:path";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {log} from "../src/interaction/mind/types.ts";
import {stage} from "../src/interaction/mind/review.ts";
import {meetingState} from "../src/player/narrator.ts";
import {modelJson} from "../src/model/language.ts";
import {firstEvening,openingMood,meetingPrompt} from "../src/content/town/first-contact.ts";
import {narrator} from "../src/player/narrator-copy.ts";

import { scripts } from "../tests/fixtures/first-meeting.ts";
export {scripts};

export async function trial24(out,send,cap,group,joinLast=false){
  assert(Number.isSafeInteger(cap)&&cap>0&&cap<=30);
  // Keep the old H2 CLI spelling for explicit cadence probes and archives.
  const choices={...scripts,H2:scripts["H2-privacy"]};
  if(joinLast)assert(group==="H2-privacy"||group==="H2");
  const ids=group?group.split(","):Object.keys(scripts);
  assert(ids.every(id=>Object.hasOwn(choices,id))&&new Set(ids).size===ids.length);
  let count=0,slots=0;
  const town=officialTown();
  for(const id of ids){
    const engine=town.start(undefined,"aoniwa-opening"),session=bindMioSession(engine,town);
    const requests=[],turns=[];
    let failure;
    try{
      session.ordinary({async respond(r){
        if(failure)throw failure;
        try{
          assert(slots++<cap,"已到本轮请求上限");
          assert.equal(r.actor,"lead");
          assert(["voice","judge"].includes(r.data.mind));
          assert(![...narrator.before,...narrator.after,narrator.reminder,narrator.farewell,narrator.subtitle]
            .some(t=>(r.prompt+r.system).includes(t)));
          if(!requests.length)assert(r.prompt.includes(openingMood.about));
          assert.equal(r.system.endsWith(meetingPrompt),r.data.mind==="voice");
          assert(!r.prompt.includes('"next":'));
          const slot={kind:r.data.mind,n:count+1};requests.push(slot);
          const result=await send(id+"-"+r.actor+"-"+r.data.mind,r);
          if(result.replayed){delete slot.n;slot.replayed=result.replayed;}else count++;
          if(slot.kind==="voice"){
            const raw=modelJson(result.text);
            if(!raw.tool)slot.next=["listen","end","unsure"].includes(raw.next)?raw.next:null;
          }
          return result;
        }catch(error){failure=error;throw error;}
      }});
      const script=choices[id];
      const batches=joinLast?[[script[0]],script.slice(1)]:script.map(text=>[text]);
      for(const lines of batches){
        const input=lines.join("\n");
        const before=log(engine).length,start=requests.length;
        const task=session.say(lines[0]);
        for(const next of lines.slice(1))assert(session.appendLine(next));
        await task;
        if(failure)throw failure;
        const entries=log(engine),latest=entries.slice(before);
        assert.deepEqual(engine.attribute("life.person.lead").active.map(a=>[a.id,a.serial]),[["idle",0]]);
        const reply=latest.find(e=>e.kind==="turn"&&e.cue.scene==="voice");
        assert(reply?.result&&reply.cue.incoming.join("\n")===input,"未取得对应来话的有效人物回执");
        const state=meetingState(engine);
        const calls=requests.slice(start);
        const turn={input,reply:reply.result.say,next:calls.find(r=>"next" in r)?.next??null,calls:calls.length,stages:Object.fromEntries(stage(entries).map(s=>[s.key,s.from])),
          judged:latest.some(e=>e.kind==="judge"),phase:state.completed?"unlock":state.remind?"remind":"opening",
          problem:session.pairProblem||undefined};
        turns.push(turn);
        console.log(id,turns.length,turn.reply||"（沉默）",turn.next,turn.stages.voice,turn.stages.privacy,turn.phase,turn.problem??"");
        if(state.completed)break;
      }
      const copy=town.restore(engine.snapshot());
      assert.equal(copy.nowMs,firstEvening);
      assert.deepEqual(log(copy),log(engine));
    }finally{
      session.close();
      await writeFile(join(out,id+".json"),JSON.stringify({id,joinLast,requests,turns},null,2),{flag:"wx"});
    }
  }
}
