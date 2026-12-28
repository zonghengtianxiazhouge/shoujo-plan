import assert from "node:assert/strict";
import test from "node:test";
import {bindMioSession} from "../src/app/mio-session.ts";
import {playerRuntime} from "../src/player/runtime.ts";
import { TownResume } from "../src/player/model-entry.ts";
import {destination,presetRates} from "../src/player/pace.ts";
import {readManualSave,writeManualSave,writeRuntimeCache} from "../src/storage/schemas.ts";
import {officialTown} from "../src/app/town-session.ts";
import {log,type Concern} from "../src/interaction/mind/types.ts";
import {MINUTE} from "../src/life/types.ts";
import type {TaskPort,TaskRequest} from "../src/model/tasks.ts";

const town=officialTown();
const monday=Date.UTC(2026,11,7);

function model({lookUp=false,keepLead=true}={}){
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
  return {calls,port};
}

async function schoolDay(step:number,settings?:Parameters<typeof model>[0]){
  const engine=town.start(undefined,"aoniwa-opening"),session=bindMioSession(engine,town);
  const {calls,port}=model(settings);
  try{
    session.ordinary(port);
    assert.equal(session.schoolLife.active,false);
    session.enablePairs();
    assert.equal(session.schoolLife.active,true);
    await session.say("你好");
    for(const end of [monday,monday+1080*MINUTE]){
      while(engine.nowMs<end)await session.advance(Math.min(step*MINUTE,end-engine.nowMs));
    }
    const night=log(engine).find(e=>e.kind==="review"&&e.actor==="chinatsu"&&e.at<=monday);
    assert.ok(night?.kind==="review");
    assert.equal(night.value.mood_and_concerns.keep_concerns.some(c=>c.remind==="lead"),settings?.keepLead??true);
    const turns=log(engine).filter(e=>e.kind==="turn"&&e.cue.scene==="peer"&&e.at>=monday&&e.result);
    const choices=session.schoolLife.decisions();
    const schedule=turns.filter(row=>row.actor==="chinatsu").map(row=>new Date(row.at).toISOString().slice(11,16));
    const packets=calls.filter(r=>r.data.mind==="peer");
    assert.equal(packets.length,turns.length+Number(!!settings?.lookUp));
    await session.schoolLife.setActive(false);
    assert.equal(session.schoolLife.active,false);
    const stop=calls.length;
    await session.advance(monday+1440*MINUTE-engine.nowMs);
    assert.equal(session.schoolLife.decisions().size,0);
    for(const r of calls.slice(stop)){
      assert.equal(r.actor,"lead");
      assert.ok(!["peer","notice"].includes(String(r.data.mind)));
    }
    assert.ok(calls.every(r=>r.task!=="story"));
    const saved=readManualSave(writeManualSave(engine.snapshot()));
    assert.equal(saved.journal.some(h=>["school.review","school.direction","pair.record","pair.consider","pair.decide"].includes(h.id)),false);
    const loaded=town.restore(saved);
    assert.deepEqual(log(loaded),log(engine));
    return {schedule,choices,turns,packets};
  }finally{session.close();}
}
const morning=["07:51","07:53","07:55","07:57"], afternoon=["16:38","16:40","16:42","16:44"];

test("周一逐刻和整天两次独立推进：同学决定及送达时间不受推进步长影响",async()=>{
  const chunked=await schoolDay(15),whole=await schoolDay(1440);
  assert.deepEqual(chunked.turns,whole.turns);
  assert.deepEqual(chunked.choices,whole.choices);
  assert.deepEqual(chunked.schedule,[...morning,...afternoon]);
  assert.equal(chunked.turns.length,16);
  assert.deepEqual(["chinatsu","lead","rina"].map(id=>whole.choices.get(id)),[8,4,4]);
});

test("千夏放下挂念，早晨不再主动开口，仍有放学后的交谈",async()=>{
  const day=await schoolDay(1440,{keepLead:false});
  assert.deepEqual(day.schedule,afternoon);
  assert.equal(day.choices.get("lead")??0,0);
});

test("翻书只增加一次实际请求，不能多记一轮决定",async()=>{
  const day=await schoolDay(1440,{lookUp:true});
  assert.equal(day.choices.get("chinatsu"),8);
  const packets=day.packets.filter(r=>r.actor==="chinatsu");
  assert.equal(packets.length,9);
  assert.equal(packets.filter(r=>JSON.parse(r.prompt).翻书结果).length,1);
  assert.deepEqual(day.schedule,[...morning,...afternoon]);
});

function schoolGate(){
  const start=monday+990*MINUTE;
  const engine=town.start(20261206,"aoniwa-opening");
  engine.advanceVirtual(start-engine.nowMs);
  const raw=writeRuntimeCache({checkpointWallMs:0,snapshot:engine.snapshot()});
  assert.ok(destination(start,"school").passed);
  assert.equal(destination(start,"evening").time,monday+1080*MINUTE);
  assert.equal(destination(start,"morning").time,monday+1860*MINUTE);
  return {raw,start};
}
for(const rate of [0,...presetRates])test("放学邀约：第三轮提议，第四轮答应，网络延时不走时，速率="+rate,async t=>{
  const {raw,start}=schoolGate();
  let mono=0,count=0,calls=0;
  const port:TaskPort={async respond(r){
    mono+=3000;calls++;
    const n=r.data.mind==="peer"?++count:0;
    const action=n===3?"send_invite_lunch-seat":n===4?"accept_invite":null;
    return {text:JSON.stringify({mind:"嗯。",say:n===3?"明天一起吃饭？":n?"好啊。":"",do:{beat:n&&n<4?"open":"drop",action,...n===4?{confirm:"accept"}:{}}})};
  }};
  const player=playerRuntime(new Date(),()=>mono,{read:()=>raw,write(){}},false,{opening:false,resume:new TownResume(raw,false),
    connection:{model:"受控回复",attach(session){session.ordinary(port);session.enablePairs();return undefined;}}});
  t.after(()=>player.close());
  const wall=rate?60*MINUTE/rate:0;
  if(!rate)await player.advanceTime(60*MINUTE);
  else{
    player.submit({type:"rate",channel:"online",rate});
    mono+=wall;
    for(let n=0;n<20;n++){
      player.tick();
      if(!player.busy)break;
      while(player.busy)await new Promise(r=>setImmediate(r));
    }
  }
  const world=town.restore(readManualSave(player.save())),records=log(world);
  assert.deepEqual([world.nowMs,mono],[start+60*MINUTE,wall+calls*3000]);
  const exchanges=records.filter(r=>r.kind==="turn"&&r.cue.scene==="peer");
  assert.deepEqual(exchanges.map(x=>(x.at-start)/MINUTE),[8,9,10,11]);
  assert.equal(records.filter(x=>x.kind==="heard"&&x.booking).length,1);
});
