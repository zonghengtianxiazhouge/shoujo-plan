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

test("试验局独立推进 2/12/40 小时，玩家恢复只处理当前意愿；多一次唤醒不是多一次动机",async()=>{
  const {normal,extra,scheduled,app}=start();
  const rows=[];
  for(const hours of [2,12,40])for(const [control,initial] of [[false,normal],[true,extra]] as const){
    const calls:(Pick<TaskRequest,"task"|"prompt"|"system">&{history:TaskRequest["history"]|null})[]=[];
    const p=app(initial,hours,{async respond(req){
      calls.push({task:req.task,prompt:req.prompt,system:req.system,history:req.history??null});
      return {text:JSON.stringify({say:text,refs:[],intention:{decision:"none",offerRef:null}})};
    }});
    try {
      await p.wakeAfter(hours);
      const before=p.read();
      assert.equal(calls.length,0);
      assert.deepEqual(state(before).turns,{});
      const pending=state(before).intents.lead;
      assert.equal(pending?.at,scheduled+(hours===40?DAY_MS:0));
      await p.world.interact(g=>g.drain()); // Explicit return to the foreground, not a timer in the closed interval.
      const after=p.read(), turns=Object.values(state(after).turns);
      assert.deepEqual(calls.map(c=>c.task),hours===2?["express"]:[]);
      assert.equal(turns.length,hours===2?1:0);
      assert.ok(Object.values(state(after).memories).flat().every(m=>m.source!=="heard"),"没有替玩家补来话");
      if(hours===2){
        assert.equal(turns[0]!.input,null);
        assert.equal(turns[0]!.reply?.text,text);
        assert.equal(turns[0]!.reply?.at,scheduled+hours*HOUR);
      }else assert.ok(!Object.values(state(after).jobs).some(j=>j.task==="express"),"当前无联系意愿不是表达失败");
      rows.push({hours,oneExtraWake:control,pending,initial,offlineBeforeForeground:before,afterForeground:after,calls});
    } finally {p.world.close();}
  }
  await record("return",{scope:"program time and deterministic dialogue port; not real model",seed:19,scheduled,rows,externalModelRequests:0});
});

test("同一可联系回合：本人可以沉默，玩家提前关闭则迟到草稿不可送达",async()=>{
  const {normal,app}=start();
  const silent=app(normal,2,{async respond(){return {text:'{"silence":true}'};}});
  let silence:EngineSnapshot;
  try {
    await silent.wakeAfter(2);
    await silent.world.interact(g=>g.drain());
    silence=silent.read();
    const [t]=Object.values(state(silence).turns);
    assert.equal(t?.input,null);
    assert.equal(t?.reply,null);
    assert.ok(t?.silence);
  } finally {silent.world.close();}

  let signal:AbortSignal|undefined;
  let enter!:()=>void, release!:(result:{text:string})=>void;
  const ready=new Promise<void>(resolve=>{enter=resolve;}), delayed=new Promise<{text:string}>(resolve=>{release=resolve;});
  const closing=app(normal,2,{async respond(r){signal=r.signal;enter();return delayed;}});
  try {
    await closing.wakeAfter(2);
    const work=closing.world.interact(g=>g.drain());
    await Promise.race([ready,work.then(()=>{throw Error("关闭夹具未到达可联系机会");})]);
    const waiting=closing.world.game!.journal().conversation.at(-1);
    assert.ok(waiting?.id.startsWith("initiative-")&&!waiting.reply);
    closing.world.close();
    assert.ok(signal?.aborted);
    release({text:JSON.stringify({say:text,refs:[],intention:{decision:"none",offerRef:null}})});
    await work;
    const closed=closing.read();
    assert.ok(Object.values(state(closed).turns).every(t=>t.input===null&&t.reply===null&&!t.silence));
    assert.doesNotMatch(writeRuntimeCache({snapshot:closed,checkpointWallMs:0}),/有件事想跟你聊聊/u);
    await record("silence-and-close",{scope:"controlled silence and delayed local draft",externalModelRequests:0,
      silence,waiting,closed,providerSignalAborted:signal.aborted,lateDraft:text});
  } finally {closing.world.close();}
});
