import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import type { officialTown } from "../src/app/town-session.ts";
import { firstEvening } from "../src/content/town/first-contact.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { date, log, person, type Concern, type Source } from "../src/interaction/mind/types.ts";
import { meetingState } from "../src/player/narrator.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { scripts } from "../tests/fixtures/first-meeting.ts";

type Session = ReturnType<typeof bindMioSession>;
type Request = {kind:string; actor:string; at:number; system:string; prompt:string; response:string};

function review(today:Source[],concerns:Concern[]) {
  // Do not manufacture a conversation: a card can only quote a delivered line.
  const quote=today.find(item=>item.channel==="heard_direct"&&item.kind==="speech"&&item.peer);
  const keep=concerns.filter(item=>person(item.remind)).map(({text,remind})=>({text,remind}));
  return {
    diary:quote?"记下了今天听到的那句话。":"今天到这里。",
    memory_cards:quote?[{text:"今天碰面时聊了几句。",source_ids:[quote.id],quote_id:quote.id}]:[],
    friend_updates:[], mood_and_concerns:{drop_moods:[],keep_concerns:keep}, growth_clues:[]
  };
}

function answer(kind:string,at:number,prompt:string) {
  const input=JSON.parse(prompt);
  switch(kind) {
    case "judge": return {changes:[]};
    case "voice":
      if(at===firstEvening)return {mind:"？",say:"嗯。",next:"listen"};
      return input.翻书结果 ? {mind:"想起来了。",say:"记得。"} :
        {tool:"query_own_record",kind:"speech",date:date(at-DAY_MS)};
    case "peer": return {mind:"",say:input.缘由.includes("听到")?"带了。":"今天带笔记本了吗？",do:{beat:"drop"}};
    case "notice":
    case "solo": return {mind:"",say:""};
    case "review": return review(input.today,input.concerns);
    default: throw Error("未预期的心智请求："+kind);
  }
}

// Only the model transport is substituted. Guard against the game handling a
// fixture error as a provider failure and silently supplying a program page.
export function unifiedFixture() {
  const requests:Request[]=[], errors:unknown[]=[];
  const port:TaskPort={async respond({actor,at,system,prompt,data}) {
    try {
      assert.ok(actor&&at!==undefined&&typeof data.mind==="string");
      const kind=data.mind,response=JSON.stringify(answer(kind,at,prompt));
      requests.push({actor,at,system,prompt,kind,response});
      return {text:response};
    } catch(error) {
      errors.push(error);
      throw error;
    }
  }};
  return {port,requests,verify(){if(errors.length)throw errors[0];}};
}

export async function meet(session:Session,fixture:ReturnType<typeof unifiedFixture>,lines:readonly string[]) {
  const {engine}=session;
  assert.ok(session.aoniwa&&session.living&&!meetingState(engine).completed);
  assert.equal(engine.nowMs,firstEvening);
  for(const line of lines) {
    if(meetingState(engine).completed)break;
    await session.say(line);
    fixture.verify();
    assert.equal(engine.nowMs,firstEvening);
  }
  assert.ok(meetingState(engine).completed);
  assert.ok(fixture.requests.every(r=>r.actor==="lead"&&r.at===firstEvening&&["voice","judge"].includes(r.kind)));
  const voice=fixture.requests.filter(r=>r.kind==="voice");
  assert.equal(voice.length,2);
  assert.deepEqual(voice.map(r=>JSON.parse(r.prompt).incoming_messages),lines.slice(0,2).map(line=>[line]));
  const replies=log(engine).filter(entry=>entry.kind==="turn"&&entry.cue.scene==="voice");
  assert.equal(replies.length,voice.length);
  assert.ok(replies.every(entry=>entry.kind==="turn"&&entry.result?.say));
}

// Return a live *program* session, not a bare world with no day-end consumer.
// Only the short overnight control keeps the model and classmate consent on.
export async function opening(town:ReturnType<typeof officialTown>,seed:number,lines:readonly string[]=scripts.H1) {
  const session=bindMioSession(town.start(seed,"aoniwa-opening"),town);
  const fixture=unifiedFixture();
  try {
    session.ordinary(fixture.port);
    assert.ok(!session.schoolLife.active);
    await meet(session,fixture,lines);
    session.ordinary();
    assert.ok(!session.living&&!session.schoolLife.active);
    return {session,requests:fixture.requests};
  } catch(error) {
    session.close();
    throw error;
  }
}
