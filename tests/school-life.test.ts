import assert from "node:assert/strict";
import test from "node:test";
import {bindMioSession} from "../src/app/mio-session.ts";
import {playerRuntime} from "../src/player/runtime.ts";
import { TownResume } from "../src/player/model-entry.ts";
import {destination,presetRates} from "../src/player/pace.ts";
import {readManualSave,writeRuntimeCache} from "../src/storage/schemas.ts";
import {officialTown} from "../src/app/town-session.ts";
import {log,type Concern} from "../src/interaction/mind/types.ts";
import {MINUTE} from "../src/life/types.ts";
import type {TaskPort,TaskRequest} from "../src/model/tasks.ts";

const town=officialTown();
const monday=Date.UTC(2026,11,7);

async function schoolDay(step:number,{lookUp=false,keepLead=true}={}){
  const engine=town.start(undefined,"aoniwa-opening"),session=bindMioSession(engine,town);
  const calls:TaskRequest[]=[];
  const port:TaskPort={async respond(r){
    calls.push(r);
    const kind=r.data.mind;
    if(lookUp&&kind==="peer"&&r.actor==="chinatsu"){
      lookUp=false;
      return {text:JSON.stringify({tool:"query_own_record",kind:"appointment",date:"2026-12-07"})};
    }
    // Quiet classmates now review their own evening too. A morning conversation
    // depends on what Chinatsu chooses to carry into Monday, not the clock rate.
    const keep_concerns=kind==="review"&&r.actor==="chinatsu"&&keepLead?
      (JSON.parse(r.prompt).concerns as Concern[]).filter(c=>c.remind==="lead").map(({text,remind})=>({text,remind})):[];
    const out=kind==="review"?{diary:"今天先记到这里。",memory_cards:[],friend_updates:[],
      mood_and_concerns:{drop_moods:[],keep_concerns},growth_clues:[]}:
      kind==="judge"?{changes:[]}:kind==="peer"?{mind:"嗯。",say:"嗯。",do:{beat:"open"}}:
      kind==="voice"?{mind:"？",say:"你好。",next:"unsure"}:{mind:"",say:""};
    return {text:JSON.stringify(out)};
  }};
  try{
    session.ordinary(port);session.enablePairs();
    await session.say("你好");
    for(const until of [monday,monday+18*60*MINUTE]){
      while(engine.nowMs<until)await session.advance(Math.min(step,until-engine.nowMs));
    }
    const night=log(engine).find(e=>e.kind==="review"&&e.actor==="chinatsu"&&e.at<=monday);
    assert.ok(night?.kind==="review");
    assert.equal(night.value.mood_and_concerns.keep_concerns.some(c=>c.remind==="lead"),keepLead);
    const choices=log(engine).filter(e=>e.kind==="turn"&&e.cue.scene==="peer"&&e.at>=monday&&e.result);
    const counts=session.schoolLife.decisions();
    await session.schoolLife.setActive(false);
    const last=calls.length;
    await session.advance(monday+24*60*MINUTE-engine.nowMs);
    assert.equal(session.schoolLife.decisions().size,0);
    assert.ok(calls.slice(last).every(r=>r.actor==="lead"&&r.data.mind!=="peer"&&r.data.mind!=="notice"));
    const saved=engine.snapshot();
    assert.ok(!saved.journal.some(h=>["school.review","school.direction","pair.record","pair.consider","pair.decide"].includes(h.id)));
    assert.ok(!calls.some(r=>r.task==="story"));
    assert.deepEqual(log(town.restore(saved)),log(engine));
    return {choices,calls:calls.slice(0,last),counts};
  }finally{session.close();}
}

test("同一周一：分段和整段推进的决定时刻、轮数相同，允许超过七次决定",async()=>{
  for(const step of [15,24*60]){
    const {choices,calls,counts}=await schoolDay(step*MINUTE);
    const times=choices.filter(e=>e.actor==="chinatsu").map(e=>new Date(e.at).toISOString().slice(11,16));
    assert.deepEqual(times,["07:51","07:53","07:55","07:57","16:38","16:40","16:42","16:44"]);
    assert.equal(choices.length,16);
    assert.equal(counts.get("chinatsu"),times.length);
    assert.equal(counts.get("lead"),times.length/2);
    assert.equal(counts.get("rina"),times.length/2);
    assert.equal(calls.filter(r=>r.data.mind==="peer").length,choices.length);
  }
});

test("千夏在日结放下对澪的挂念：不强制早晨开口，也不影响放学后的交谈",async()=>{
  const {choices,counts}=await schoolDay(24*60*MINUTE,{keepLead:false});
  const times=choices.filter(e=>e.actor==="chinatsu").map(e=>new Date(e.at).toISOString().slice(11,16));
  assert.deepEqual(times,["16:38","16:40","16:42","16:44"]);
  assert.equal(counts.get("lead")??0,0);
});

test("千夏多翻查一次就多一次请求，不多结算一句话",async()=>{
  const {counts,calls}=await schoolDay(24*60*MINUTE,{lookUp:true});
  assert.equal(counts.get("chinatsu"),8);
  const peer=calls.filter(r=>r.actor==="chinatsu"&&r.data.mind==="peer");
  assert.equal(peer.length,9);
  assert.equal(peer.filter(r=>JSON.parse(r.prompt).翻书结果).length,1);
});

test("放学后同一小时：四档时钟和节点推进都在第三轮邀请、第四轮答应；慢回复不计时",async()=>{
  const start=monday+990*MINUTE;
  const engine=town.start(20261206,"aoniwa-opening");
  engine.advanceVirtual(start-engine.nowMs);
  const raw=writeRuntimeCache({checkpointWallMs:0,snapshot:engine.snapshot()});
  assert.ok(destination(start,"school").passed);
  assert.equal(destination(start,"evening").time,monday+1080*MINUTE);
  assert.equal(destination(start,"morning").time,monday+1860*MINUTE);
  for(const rate of [0,...presetRates]){
    let mono=0,count=0,calls=0;
    const port:TaskPort={async respond(r){
      mono+=3000;calls++;
      const n=r.data.mind==="peer"?++count:0;
      const action=n===3?"send_invite_lunch-seat":n===4?"accept_invite":null;
      return {text:JSON.stringify({mind:"嗯。",say:n===3?"明天一起吃饭？":n?"好啊。":"",do:{beat:n&&n<4?"open":"drop",action,...n===4?{confirm:"accept"}:{}}})};
    }};
    const player=playerRuntime(new Date(),()=>mono,{read:()=>raw,write(){}},false,{opening:false,resume:new TownResume(raw,false),
      connection:{model:"受控回复",attach(session){session.ordinary(port);session.enablePairs();return undefined;}}});
    try{
      if(rate){
        player.submit({type:"rate",channel:"online",rate});
        // Sparse ticks straddle the 16:38 encounter, with no fresh action log.
        mono+=60*MINUTE/rate;
        for(let n=0;n<20;n++){
          player.tick();
          if(!player.busy)break;
          while(player.busy)await new Promise(r=>setImmediate(r));
        }
      }else await player.advanceTime(60*MINUTE);
      const restored=town.restore(readManualSave(player.save())),entries=log(restored);
      assert.equal(restored.nowMs,start+60*MINUTE);
      assert.equal(mono,(rate?60*MINUTE/rate:0)+calls*3000);
      assert.deepEqual(entries.filter(e=>e.kind==="turn"&&e.cue.scene==="peer").map(t=>(t.at-start)/MINUTE),[8,9,10,11]);
      assert.equal(entries.filter(e=>e.kind==="heard"&&e.booking).length,1);
    }finally{player.close();}
  }
});
