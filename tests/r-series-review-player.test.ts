import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS,nextVirtualMidnight } from "../src/core/clock.ts";
import { evolutionEdition,evolutionStateKey,personaGrowthEdition,practiceTrialEdition } from "../src/interaction/evolution-ledger.ts";
import { recallBranchKey,recallRandomEdition } from "../src/interaction/recollection.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readManualRecord,readRuntimeCache,writeRuntimeCache } from "../src/storage/schemas.ts";

test("隔离试玩同时开启四人生活与有限演化，能真实交流、重开，正式入口仍用原存档",async()=>{
  let wall=Date.UTC(2026,11,6,18), raw:string|null=null;
  const store={read:()=>raw,write(value:string){raw=value;},readAuthority:async()=>raw,
    async compareAndWrite(expected:string|null,value:string){assert.equal(raw,expected);raw=value;}};
  const calls:string[]=[];
  const say="嗯，再开一点风就大了。";
  const service:TaskPort={async respond(request){
    calls.push(request.task);
    if(request.task==="understand")return {text:'{"scope":"personal","items":[],"social":{"signals":[],"links":[]}}'};
    assert.equal(request.task,"express");
    assert.notEqual(request.data.intentionCheck,1);
    return {text:JSON.stringify({say,refs:[],intention:{decision:"none",offerRef:null}})};
  }};
  const open=()=>playerRuntime(new Date(wall),()=>0,store,false,true,undefined,()=>wall,undefined,
    {turns:30,save:()=>true},{world:"r-series-review.v1",service});
  const baseline=playerRuntime(new Date(wall),()=>0,undefined,false,true);
  const normal=baseline.save();
  let rawTest:string;
  const preview=open();
  try {
    const before=readManualRecord(preview.save());
    const rules=before.snapshot.world.ruleset;
    for(const edition of [recallRandomEdition,evolutionEdition,personaGrowthEdition,practiceTrialEdition])
      assert.ok(rules.includes(edition),edition);
    for(const actor of ["lead","shiori","rina","chinatsu"])
      assert.deepEqual(before.snapshot.world.attributes[evolutionStateKey(actor)],{});
    assert.equal(before.snapshot.world.attributes[recallBranchKey],before.timeline?.id);
    assert.ok(!readManualRecord(normal).snapshot.world.ruleset.includes(evolutionEdition));
    assert.throws(()=>preview.load(normal),/独立存档/u);

    await preview.interact(game=>game.advance(3_600_000));
    const beforeReply=calls.length;
    const reply=await preview.interact(game=>game.say("我把窗开了一条缝。"));
    assert.equal(reply.text,say);
    assert.deepEqual(calls.slice(beforeReply),["understand","express"]);
    await preview.interact(game=>game.advance(2*DAY_MS));
    preview.submit({type:"pause",paused:true});
    rawTest=preview.save();
    const latest=readManualRecord(rawTest);
    assert.equal(latest.snapshot.world.nowMs,before.snapshot.world.nowMs+3_600_000+2*DAY_MS);
    const lived=new Set(latest.snapshot.journal.filter(r=>r.id==="life.action").map(r=>(r.payload as {actor:string}).actor));
    assert.deepEqual([...lived].sort(),["chinatsu","lead","rina","shiori"]);
    const history=latest.snapshot.world.attributes["interaction.world"] as InteractionState;
    assert.ok(Object.values(history.turns).some(r=>r.reply?.text===say));
    assert.throws(()=>baseline.load(rawTest),/另一个版本/u);
    baseline.load(normal);
    assert.equal(readManualRecord(baseline.save()).snapshot.world.ruleset,readManualRecord(normal).snapshot.world.ruleset);
  } finally {preview.close();baseline.close();}

  const previousCalls=calls.length;
  wall+=18*3_600_000;
  const reopen=open();
  try {
    assert.equal(reopen.catchingUp,false);
    reopen.tick();
    reopen.setTransparent(true);
    await new Promise<void>(resolve=>setImmediate(resolve));
    const restored=readManualRecord(reopen.save()), expected=readManualRecord(rawTest);
    assert.deepEqual(restored.timeline,expected.timeline);
    assert.equal(restored.snapshot.world.nowMs,expected.snapshot.world.nowMs);
    assert.deepEqual(restored.snapshot.journal,expected.snapshot.journal);
    assert.equal(calls.length,previousCalls);
  } finally {reopen.close();}
});

test("整合试玩保留前台恢复选择与已写日记，不把离线或等模型变成后台请求",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("离线不该发网络请求");});
  let wall=Date.UTC(2026,11,6,18), raw:string|null=null;
  const store={read:()=>raw,write(value:string){raw=value;}};
  let calls=0;
  const service:TaskPort={async respond(){calls++;throw Error("离线不该派发人物表达");}};
  const open=()=>playerRuntime(new Date(wall),()=>0,store,false,true,undefined,()=>wall,undefined,undefined,
    {world:"r-series-review.v1",service});
  const seed=open();
  try {
    await seed.interact(game=>game.advance(DAY_MS));
    seed.submit({type:"rate",channel:"offline",rate:1});
  } finally {seed.close();}
  assert.ok(raw);
  const prior=readRuntimeCache(raw), old=prior.snapshot.world.attributes["interaction.world"] as InteractionState;
  assert.equal(Object.values(old.pages).filter(page=>page.result).length,4);
  raw=writeRuntimeCache({...prior,offline:{mode:"model"}});
  wall+=DAY_MS;

  const waiting=open();
  try {
    await waiting.continueOffline();
    assert.equal(waiting.observe().time,nextVirtualMidnight(prior.snapshot.world.nowMs));
    assert.equal(waiting.waitingForModel,true);
  } finally {waiting.close();}
  const returning=open();
  try {
    await returning.continueOffline();
    assert.equal(returning.waitingForModel,true);
    await returning.useProgramOffline();
    const result=readManualRecord(returning.save()).snapshot, next=result.world.attributes["interaction.world"] as InteractionState;
    assert.equal(result.world.nowMs,prior.snapshot.world.nowMs+DAY_MS);
    for(const [id,page] of Object.entries(old.pages))assert.deepEqual(next.pages[id]?.result,page.result);
    assert.equal(Object.values(next.pages).filter(page=>page.result?.mode==="mock").length,8,
      JSON.stringify(Object.values(next.jobs).filter(j=>j.task==="daily").map(j=>[j.owner,j.status,j.error])));
    assert.deepEqual(readRuntimeCache(raw).offline,{mode:"program"});
    assert.equal(calls,0);
    assert.equal(network.mock.callCount(),0);
  } finally {returning.close();}
});
