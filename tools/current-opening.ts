import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import type { officialTown } from "../src/app/town-session.ts";
import { firstEvening } from "../src/content/town/first-contact.ts";
import { meetingState } from "../src/player/narrator.ts";
import { scripts } from "../tests/fixtures/first-meeting.ts";

// Actual opening and consent flow. Only the remote responses are substituted.
export async function opening(town:ReturnType<typeof officialTown>,seed:number,lines:readonly string[]=scripts.H1){
  const engine=town.start(seed,"aoniwa-opening"),session=bindMioSession(engine,town);
  const requests:{kind:string;actor:string;prompt:string}[]=[];
  assert.equal(engine.nowMs,firstEvening);
  assert.equal(session.aoniwa,true);
  session.ordinary({async respond(r){
    const kind=String(r.data.mind);
    assert.equal(r.actor,"lead");
    requests.push({kind,actor:r.actor,prompt:r.prompt});
    if(kind==="judge")return {text:'{"changes":[]}'};
    assert.equal(kind,"voice");
    return {text:'{"mind":"？","say":"嗯。","next":"listen"}'};
  }});
  try{
    for(const line of lines){
      if(meetingState(engine).completed)break;
      await session.say(line);
    }
    assert.equal(meetingState(engine).completed,true);
    assert.equal(requests.filter(r=>r.kind==="voice").length,2);
    assert.equal(engine.nowMs,firstEvening);
  }finally{session.close();}
  return {engine,requests};
}
