import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { personal } from "../src/interaction/mind/memory.ts";
import { judgment,judge,stage } from "../src/interaction/mind/review.ts";
import { COMMIT,NOTE,log,type Entry,type Source } from "../src/interaction/mind/types.ts";
import type { Decision } from "../src/interaction/mind/runtime.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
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

test("同一份日结：两名同学与两组独处各唤起一次；沉默、旧键和读档都不丢下一组",async()=>{
  const concerns=[{remind:"evening",text:"七点半"},{remind:"evening",text:"饭钱"},
    {remind:"tomorrow",text:"习题"},{remind:"chinatsu",text:"分组"},{remind:"rina",text:"署名"}];
  const frames:string[][]=[];
  const port:TaskPort={async respond(r){
    const kind=r.data.mind;
    if(kind==="solo")frames.push(JSON.parse(r.prompt).挂念.map((c:{text:string})=>c.text));
    return {text:JSON.stringify(kind==="review"?{diary:"日记",memory_cards:[],friend_updates:[],growth_clues:[],
      mood_and_concerns:{drop_moods:[],keep_concerns:concerns}}:kind==="judge"?{changes:[]}:
      {mind:"",say:kind==="voice"?"嗯":"",mood:null,do:null})};
  }};
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  const save=(engine:typeof e)=>readManualSave(writeManualSave(engine.snapshot()));
  const reminders=(engine:typeof e)=>log(engine).filter(t=>t.kind==="turn")
    .filter(t=>t.actor==="lead"&&t.cue.remind);
  try{
    s.ordinary(port);
    e.advanceVirtual(at(6,18,50)-e.nowMs);
    await s.say("喂");
    e.advanceVirtual(at(7,0)-e.nowMs);
    await s.settleOfflineDay(e.nowMs);
    e.advanceVirtual(at(7,7,53)-e.nowMs);
    s.enablePairs();
    await s.advance(4*60000);
    assert.deepEqual(reminders(e).map(t=>t.cue.peer),["chinatsu","rina"]);
    e.advanceVirtual(at(7,18,5)-e.nowMs);
    await s.drain();
    assert.deepEqual(frames,[["七点半","饭钱","习题"]]);
    assert.deepEqual(personal(log(e),"lead",e.nowMs).concerns.map(c=>c.remind),["tomorrow"]);
    const first=reminders(e).at(-1)!;
    assert.equal(first.cue.remind,"evening");
    assert.equal(first.result?.say,"");
    for(const legacy of [false,true]){
      const snapshot=save(e);
      if(legacy)for(const h of snapshot.journal){
        if(h.id!==NOTE&&h.id!==COMMIT)continue;
        const d=h.payload as Entry|Decision;
        if(d.kind==="turn"&&d.cue.remind==="evening")d.cue.key=d.cue.key.split(":")[0]!;
      }
      const back=town.restore(snapshot),session=bindMioSession(back,town);
      frames.length=0;
      try{
        session.ordinary(port);
        await session.advance(60000);
        assert.equal(frames.length,0);
        await session.advance(5*60000);
        assert.deepEqual(frames,[["习题"]]);
        const done=town.restore(save(back)),turns=reminders(done);
        assert.deepEqual(turns.map(t=>t.cue.remind),["chinatsu","rina","evening","tomorrow"]);
        assert.equal(turns.at(-1)?.result?.say,"");
        if(!legacy)assert.equal(new Set(turns.map(t=>t.cue.key)).size,4);
        assert.deepEqual(personal(log(done),"lead",done.nowMs).concerns,[]);
        const again=bindMioSession(done,town);
        try{
          again.ordinary(port);
          await again.advance(30*60000);
          assert.deepEqual(frames,[["习题"]]);
        }finally{again.close();}
      }finally{session.close();}
    }
  }finally{s.close();}
});
