import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { personal } from "../src/interaction/mind/memory.ts";
import { judgment,judge,stage } from "../src/interaction/mind/review.ts";
import { COMMIT,NOTE,log,type Entry,type Source } from "../src/interaction/mind/types.ts";
import type { Decision } from "../src/interaction/mind/runtime.ts";
import { at,town } from "./fixtures/lived-stories.ts";

const pair=(day:number,id:string):Source[]=>[
  {id:id+"-in",at:at(day,19,35),channel:"player_claim",kind:"speech",text:"是我"},
  {id:id+"-out",at:at(day,19,35),channel:"lived",kind:"speech",text:"我说：嗯"}
];
const guard={dimension:"guard" as const,from:"closed_polite",to:"cracked_wary",reason:"测试",evidence_ids:["b-in","b-out"]};
const privacy={dimension:"privacy" as const,from:"guarded_rules",to:"respected_space",reason:"测试",evidence_ids:["b-in"]};

test("同日重复来话、仅澪跨日出声都不能卸防或放松隐私；两个来话日只开放候选",()=>{
  const ruled:Entry={v:3,actor:"lead",timeline:"t",id:"j",at:at(6,19,35),kind:"judge",dayGate:true,through:"a-out",
    changes:[{...privacy,from:"untested",to:"guarded_rules",evidence_ids:["a-in"]}]};
  const ask=(day:number)=>judgment([ruled],[...pair(6,"a"),...pair(day,"b")],true)!;
  for(const packet of [ask(6),judgment([ruled],[...pair(6,"a"),...pair(6,"b"),pair(7,"c")[1]!],true)!]){
    for(const change of [guard,privacy])assert.throws(()=>judge({changes:[change]},packet));
    assert.equal(judge({changes:[{...guard,to:"re_closed"}]},packet)[0]?.to,"re_closed");
  }
  const next=ask(7);
  assert.deepEqual(judge({changes:[]},next),[]);
  assert.throws(()=>judge({changes:[{...guard,to:"thawed_honest"}]},next));
  assert.throws(()=>judge({changes:[{...guard,evidence_ids:["b-in"]}]},next));
  assert.deepEqual(judge({changes:[guard,privacy]},next),[guard,privacy]);
  const cracked:Entry={...ruled,id:"j2",at:at(7,19,35),through:next.through,changes:[guard,privacy]};
  const later=judgment([ruled,cracked],[...next.evidence,...pair(8,"c")],true)!;
  const thaw={...guard,from:"cracked_wary",to:"thawed_honest",evidence_ids:["c-in","c-out"]};
  assert.deepEqual(judge({changes:[thaw]},later),[thaw]);
});

test("v3 首晚旧裁决可读，同样的首晚变更写进新版快照则拒绝恢复",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  let ids:string[]=[];
  try{
    s.ordinary({async respond(r){
      if(r.data.mind==="judge"){
        ids=JSON.parse(r.prompt).recent_evidence.map((v:Source)=>v.id);
        return {text:'{"changes":[]}'};
      }
      return {text:JSON.stringify({mind:"",say:"嗯",do:null,mood:null})};
    }});
    e.advanceVirtual(at(6,18,50)-e.nowMs);
    await s.say("喂");await s.say("是我");
    const save=e.snapshot();
    const note=save.journal.find(h=>h.id===NOTE&&(h.payload as Entry).kind==="judge")!.payload as Entry;
    const decision=save.journal.find(h=>h.id===COMMIT&&(h.payload as Decision).kind==="judge")!.payload as Decision;
    assert.ok(note.kind==="judge"&&note.dayGate);
    note.changes=[{...guard,evidence_ids:ids}];
    decision.value={changes:[{...guard,evidence_ids:ids}]};
    assert.throws(()=>town.restore(save));
    delete note.dayGate;
    const copy=town.restore(save);
    assert.equal(stage(log(copy)).find(x=>x.key==="guard")?.from,"cracked_wary");
  }finally{s.close();}
});

test("日结的同一提醒时机可以有几件事；合并重复项，只触发一次，不波及其他时机",()=>{
  const call={remind:"evening",text:"七点半"},budget={remind:"evening",text:"饭钱"};
  const work={remind:"next_free",text:"习题"};
  const entry:Entry={v:3,actor:"lead",timeline:"t",at:at(11,0),id:"review",kind:"review",
    day:Math.floor(at(10,0)/86400000),value:{diary:"日记",memory_cards:[],growth_clues:[],friend_updates:[],
      mood_and_concerns:{drop_moods:[],keep_concerns:[call,budget,work,call]}}};
  const entries:Entry[]=[entry];
  const waiting=()=>personal(entries,"lead",at(11,19,35)).concerns.map(c=>c.text);
  assert.deepEqual(waiting(),[call.text,budget.text,work.text]);
  assert.deepEqual(personal(entries,"chinatsu",at(11,19,35)),personal([],"chinatsu",at(11,19,35),entry.at));
  const turn:Entry={v:3,actor:"lead",timeline:"t",at:at(11,19,35),id:"t",kind:"turn",place:"room",
    cue:{actor:"lead",scene:"solo",key:"solo-review",reason:call.text,remind:"evening"},
    result:{say:"",mind:"",mood:null,do:{action:null,volume:"normal",beat:"drop",concern:null}}};
  entries.push(turn);
  assert.deepEqual(waiting(),[work.text]);
  turn.result!.do.concern=budget;
  assert.deepEqual(waiting(),[work.text,budget.text]);
});
