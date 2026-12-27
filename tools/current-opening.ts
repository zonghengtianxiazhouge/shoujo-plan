import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import type { officialTown } from "../src/app/town-session.ts";
import { firstEvening } from "../src/content/town/first-contact.ts";
import { meetingState } from "../src/player/narrator.ts";
import { scripts } from "../tests/fixtures/first-meeting.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { date,person,type Concern,type Source } from "../src/interaction/mind/types.ts";
import { DAY_MS } from "../src/core/clock.ts";

export function unifiedFixture(){
  const requests:{kind:string;actor:string;at:number;system:string;prompt:string;response:string}[]=[];
  const port:TaskPort={async respond(r){
    const {actor,at,prompt,system}=r,kind=String(r.data.mind);
    assert.ok(actor&&at!==undefined);
    const p=JSON.parse(prompt);
    const reply=(data:unknown)=>{
      const response=JSON.stringify(data);
      requests.push({kind,actor,at,system,prompt,response});
      return {text:response};
    };
    switch(kind){
      case "judge":return reply({changes:[]});
      case "voice":
        if(at===firstEvening)return reply({mind:"？",say:"嗯。",next:"listen"});
        if(!p.翻书结果)return reply({tool:"query_own_record",kind:"speech",date:date(at-DAY_MS)});
        return reply({mind:"想起来了。",say:"记得。"});
      case "peer":
        return reply({mind:"",say:p.缘由.includes("听到")?"带了。":"今天带笔记本了吗？",do:{beat:"drop"}});
      case "notice":
      case "solo":return reply({mind:"",say:""});
      case "review":{
        // Carry existing concerns, never inject an encounter or a story outcome.
        const keep=p.concerns.filter((c:Concern)=>person(c.remind)).map(({text,remind}:Concern)=>({text,remind}));
        const heard=p.today.find((s:Source)=>s.channel==="heard_direct"&&s.kind==="speech"&&s.peer);
        return reply({diary:heard?"记下了今天听到的那句话。":"今天到这里。",
          memory_cards:heard?[{text:"今天碰面时聊了几句。",source_ids:[heard.id],quote_id:heard.id}]:[],
          friend_updates:[],mood_and_concerns:{drop_moods:[],keep_concerns:keep},growth_clues:[]});
      }
      default:throw Error("Unexpected fixture request: "+kind);
    }
  }};
  return {port,requests};
}

export async function meet(session:ReturnType<typeof bindMioSession>,lines:readonly string[]){
  assert.equal(session.engine.nowMs,firstEvening);
  assert.equal(session.aoniwa,true);
  assert.equal(meetingState(session.engine).completed,false);
  for(const line of lines){
    if(meetingState(session.engine).completed)break;
    await session.say(line);
  }
  assert.equal(meetingState(session.engine).completed,true);
  assert.equal(session.engine.nowMs,firstEvening);
}

// Actual opening and consent flow. Only the remote responses are substituted.
export async function opening(town:ReturnType<typeof officialTown>,seed:number,lines:readonly string[]=scripts.H1){
  const engine=town.start(seed,"aoniwa-opening"),session=bindMioSession(engine,town);
  const {port,requests}=unifiedFixture();
  session.ordinary(port);
  try{
    await meet(session,lines);
    assert.ok(requests.every(r=>r.actor==="lead"&&(r.kind==="voice"||r.kind==="judge")));
    assert.equal(requests.filter(r=>r.kind==="voice").length,2);
  }finally{session.close();}
  return {engine,requests};
}
