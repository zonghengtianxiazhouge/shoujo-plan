import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { officialTown } from "../../src/app/town-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import type { EngineSnapshot } from "../../src/core/world.ts";
import { interactionView,STATE } from "../../src/interaction/state.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import { reconsiderLife } from "../../src/life/runtime.ts";
import { HOUR,MINUTE } from "../../src/life/types.ts";
import type { TaskPort,TaskRequest } from "../../src/model/tasks.ts";
import { playerRuntime } from "../../src/player/runtime.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readRuntimeCache,writeRuntimeCache } from "../../src/storage/schemas.ts";
import {heldResponse} from "./held-response.ts";

const text="有件事想跟你聊聊。";
const branch={id:"life-00000000000000000000000000000019",parent:null,forkAt:null};
const state=(snapshot:EngineSnapshot)=>snapshot.world.attributes[STATE] as InteractionState;
async function record(name:string,value:unknown){
  const dir=process.env.SHOUJO_R3_RECONTACT_EVIDENCE;
  if(dir)await writeFile(join(dir,name+".json"),JSON.stringify(value,null,2)+"\n",{flag:"wx"});
}

function start() {
  const t=officialTown({rSeriesAppraisal:true,rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesHearing:true,
    rSeriesIntents:true,rSeriesLife:localLifeMechanisms,rSeriesSocial:"rebooking"});
  t.registry.registerBehavior({id:"test.additional-wake",run(ctx){reconsiderLife(ctx,"lead","fixture one extra wake");}});
  const e=t.start(19,"aoniwa");
  const scheduled=(Math.floor(e.nowMs/DAY_MS)+1)*DAY_MS+t.options.initiativeMinute*MINUTE;
  e.advanceVirtual(scheduled-e.nowMs);
  assert.equal(interactionView(e).intents.lead?.at,scheduled);
  assert.deepEqual(interactionView(e).turns,{});
  e.setRate("offline",1);
  e.setRate("online",0);
  const normal=e.snapshot(), control=t.restore(normal);
  control.runBehavior("test.additional-wake",null);
  control.advanceVirtual(0);
  const extra=control.snapshot();
  assert.equal(extra.journal.slice(normal.journal.length).filter(e=>e.id==="life.wake"&&e.payload==="lead").length,1);
  assert.deepEqual(state(normal).intents,state(extra).intents);
  // Age the intention in the standalone R-series simulation. The player
  // receives this checkpoint and must not advance it a second time on wake.
  function app(initial:EngineSnapshot,hours:number,service:TaskPort){
    const sim=t.restore(initial);
    assert.equal(sim.catchUp(hours*HOUR).advancedMs,hours*HOUR);
    assert.equal(sim.nowMs,initial.world.nowMs+hours*HOUR);
    return foreground(sim.snapshot(),service);
  }
  return {normal,extra,scheduled,app};
}

function foreground(snapshot:EngineSnapshot,service:TaskPort) {
  let wall=10*DAY_MS;
  let cache=writeRuntimeCache({snapshot,checkpointWallMs:wall,timeline:branch});
  const store={read:()=>cache,readAuthority:async()=>cache,write(next:string){cache=next;},async compareAndWrite(from:string|null,next:string){
    assert.equal(from,cache);
    cache=next;
  }};
  const world=playerRuntime(new Date(wall),()=>0,store,false,true,undefined,()=>wall,undefined,{turns:30,save:()=>true},
    {socialRevisions:"rebooking",service});
  assert.equal(world.notice,"");
  return {world,read:()=>readRuntimeCache(cache).snapshot,async wakeAfter(hours:number){
    world.suspend();
    wall+=hours*HOUR;
    await world.resume();
    assert.equal(world.observe().time,snapshot.world.nowMs,"挂起和唤醒不推进已结算的试验时间");
  }};
}

const line={text:JSON.stringify({say:text,refs:[],intention:{decision:"none",offerRef:null}})};
test("前台恢复：仿真已推进的小时不再补时，每次额外唤醒都和原轨对照",async t=>{
  const {normal,extra,scheduled,app}=start();
  const probe=async(initial:EngineSnapshot,hours:number)=>{
    const calls:Pick<TaskRequest,"task"|"prompt"|"system"|"history">[]=[];
    const p=app(initial,hours,{async respond(r){
      const {task,prompt,system,history}=r;
      calls.push({task,prompt,system,...(history?{history}:{})});
      return line;
    }});
    try{
      await p.wakeAfter(hours);
      const before=p.read(),pending=state(before).intents.lead;
      assert.deepEqual([calls.length,state(before).turns],[0,{}]);
      assert.equal(pending?.at,scheduled+(hours===40?DAY_MS:0));
      await p.world.interact(g=>g.drain());
      const after=p.read(),{turns,jobs,memories}=state(after);
      assert.ok(Object.values(memories).flat().every(m=>m.source!=="heard"));
      assert.deepEqual(calls.map(r=>r.task),hours===2?["express"]:[]);
      assert.deepEqual(Object.values(turns).map(r=>[r.input,r.reply?.text,r.reply?.at]),
        hours===2?[[null,text,scheduled+hours*HOUR]]:[]);
      if(hours>2)assert.ok(!Object.values(jobs).some(j=>j.task==="express"));
      return {hours,oneExtraWake:initial===extra,pending,initial,offlineBeforeForeground:before,afterForeground:after,calls};
    }finally{p.world.close();}
  };
  const rows=[];
  for(const hours of [2,12,40]){
    const baseline=await probe(normal,hours),duplicate=await probe(extra,hours);
    assert.deepEqual(baseline.pending,duplicate.pending);
    assert.deepEqual(baseline.calls.map(c=>c.task),duplicate.calls.map(c=>c.task));
    t.diagnostic(hours+" h: "+baseline.calls.length+" 次前台机会");
    rows.push(baseline,duplicate);
  }
  await record("return",{scope:"program time and deterministic dialogue port; not real model",seed:19,scheduled,rows,externalModelRequests:0});
});

test("沉默是本人选择，关闭中的回答则不能成为沉默或对话",async()=>{
  const {normal,app}=start();
  const silent=app(normal,2,{async respond(){return {text:'{"silence":true}'};}});
  let silence:EngineSnapshot;
  try{
    await silent.wakeAfter(2);await silent.world.interact(g=>g.drain());
    silence=silent.read();
    assert.deepEqual(Object.values(state(silence).turns).map(v=>[v.input,v.reply,!!v.silence]),[[null,null,true]]);
  }finally{silent.world.close();}
  const gate=heldResponse<typeof line>(),closing=app(normal,2,gate);
  try{
    await closing.wakeAfter(2);
    const work=closing.world.interact(g=>g.drain());
    const {signal}=await gate.reached(work);
    const waiting=closing.world.game!.journal().conversation.at(-1);
    assert.ok(waiting?.id.startsWith("initiative-")&&!waiting.reply);
    closing.world.close();assert.ok(signal?.aborted);
    gate.answer(line);await work;
    const closed=closing.read();
    assert.ok(Object.values(state(closed).turns).every(r=>r.input===null&&r.reply===null&&!r.silence));
    assert.ok(!writeRuntimeCache({snapshot:closed,checkpointWallMs:0}).includes(text));
    await record("silence-and-close",{scope:"controlled silence and delayed local draft",externalModelRequests:0,
      silence,waiting,closed,providerSignalAborted:signal.aborted,lateDraft:text});
  } finally {closing.world.close();}
});
