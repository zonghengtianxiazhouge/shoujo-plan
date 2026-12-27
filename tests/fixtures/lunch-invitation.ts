import { given } from "./mind-facts.ts";
import { at,town } from "./lived-stories.ts";
import { bindMioSession } from "../../src/app/mio-session.ts";
import type { Source } from "../../src/interaction/mind/types.ts";
import type { TaskPort,TaskRequest } from "../../src/model/tasks.ts";

export const as=(result:unknown)=>({text:JSON.stringify(result)});
export const speech=(say:string,action:string|null=null,beat="drop",mind="")=>({say,mind,do:{beat,action},mood:null});
export function lunchInvitation(accept=true){
  const e=town.start(undefined,"aoniwa");
  e.advanceVirtual(at(7,13,5)-e.nowMs);
  given(e,"friend-heard");
  const s=bindMioSession(e,town),calls:TaskRequest[]=[];
  const port:TaskPort={async respond(r){
    calls.push(r);
    const p=JSON.parse(r.prompt);
    switch(r.data.mind){
      case "voice":return p.incoming_messages?.[0]==="昨天呢？"?as({tool:"query_own_record",kind:"appointment",date:"2026-12-08"}):
        p.翻书结果?as(speech("我记得。")):as({...speech("碰到她再说。","intend_invite","drop","私下有点想问。"),
          mood:{feeling:"发毛",about:"刚才的声音",intensity:"high",delta:-1},do:{action:"intend_invite",concern:{text:"想问千夏午休能不能一起坐",remind:"chinatsu"}}});
      case "judge":return as({changes:[]});
      case "peer":
        if(p.candidates.some((c:{candidateId:string})=>c.candidateId==="send_invite"))return as(speech("明天午休去食堂一起坐吗？","send_invite","open"));
        if(p.candidates.some((c:{candidateId:string})=>c.candidateId==="accept_invite"))return as(accept?{...speech("行，我先去。"),do:{action:"accept_invite",confirm:"accept"}}:speech("我不去。","decline_invite"));
        if(p.缘由.includes("刚一起开始"))return as(speech("今天人好多。",null,"open"));
        if(p.缘由.includes("听到"))return as(speech("是啊。"));
        return as(speech(""));
      case "review":{
        const source=p.today.find((x:Source)=>x.kind==="speech"&&x.channel==="heard_direct"&&x.peer);
        return as({diary:"今天的事先记在这里。",memory_cards:source?[{text:"那句话。",source_ids:[source.id],scene_tag:"canteen"}]:[],
          friend_updates:source?[{peer:source.peer,episode_slice:"还是说上话了。",impression:"好像没那么尴尬了。",source_ids:[source.id]}]:[],
          mood_and_concerns:{drop_moods:[],keep_concerns:[]},growth_clues:[]});
      }
      default:return as(speech(""));
    }
  }};
  s.ordinary(port);s.enablePairs();
  return {e,s,calls,port,until:(time:number)=>s.advance(time-e.nowMs)};
}
