import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../../src/core/clock.ts";
import { evolutionEdition,evolutionStateKey,personaGrowthEdition,practiceTrialEdition } from "../../src/interaction/evolution-ledger.ts";
import { recallBranchKey,recallRandomEdition } from "../../src/interaction/recollection.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import type { TaskPort } from "../../src/model/tasks.ts";
import { playerRuntime } from "../../src/player/runtime.ts";
import { readManualRecord,readRuntimeCache,writeRuntimeCache } from "../../src/storage/schemas.ts";

function client(){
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
  return {open,calls,say,wait(hours:number){wall+=hours*3_600_000;},wall};
}
test("独立审阅四人局与正式存档互斥，不改正式规则",()=>{
  const {open,wall}=client(),preview=open();
  const baseline=playerRuntime(new Date(wall),()=>0,undefined,false,true);
  const normal=baseline.save();
  try{
    const isolated=preview.save(),{snapshot,timeline}=readManualRecord(isolated);
    const {ruleset,attributes}=snapshot.world;
    for(const edition of [recallRandomEdition,evolutionEdition,personaGrowthEdition,practiceTrialEdition])
      assert.ok(ruleset.includes(edition),edition);
    for(const actor of ["lead","shiori","rina","chinatsu"])assert.deepEqual(attributes[evolutionStateKey(actor)],{});
    assert.equal(attributes[recallBranchKey],timeline?.id);
    const formal=readManualRecord(normal).snapshot.world.ruleset;
    assert.ok(!formal.includes(evolutionEdition));
    assert.throws(()=>preview.load(normal),/存档/);
    assert.throws(()=>baseline.load(isolated),/存档/);
    baseline.load(normal);
    assert.equal(readManualRecord(baseline.save()).snapshot.world.ruleset,formal);
  }finally{preview.close();baseline.close();}
});

test("对话后生活两天，暂停关窗十八小时不补走也不补请求",async()=>{
  const {open,calls,say,wait}=client(),p=open();
  const before=p.observe().time;
  let saved:ReturnType<typeof readManualRecord>;
  try{
    await p.interact(g=>g.advance(3_600_000));
    const from=calls.length,line=await p.interact(g=>g.say("我把窗开了一条缝。"));
    assert.equal(line.text,say);
    assert.deepEqual(calls.slice(from),["understand","express"]);
    await p.interact(g=>g.advance(2*DAY_MS));
    p.submit({type:"pause",paused:true});
    saved=readManualRecord(p.save());
    const {journal,world}=saved.snapshot;
    assert.equal(world.nowMs,before+2*DAY_MS+3_600_000);
    const actors=journal.filter(r=>r.id==="life.action").map(r=>(r.payload as {actor:string}).actor);
    assert.deepEqual(new Set(actors),new Set(["chinatsu","lead","rina","shiori"]));
    const history=world.attributes["interaction.world"] as InteractionState;
    assert.ok(Object.values(history.turns).some(r=>r.reply?.text===say));
  }finally{p.close();}
  const count=calls.length;
  wait(18);
  const restored=open();
  try{
    assert.equal(restored.busy,false);
    restored.tick();restored.setTransparent(true);
    await new Promise<void>(r=>setImmediate(r));
    const {snapshot,timeline}=readManualRecord(restored.save());
    assert.deepEqual([snapshot.world.nowMs,timeline,calls.length],[saved.snapshot.world.nowMs,saved.timeline,count]);
    assert.deepEqual(snapshot.journal,saved.snapshot.journal);
  }finally{restored.close();}
});

test("等待模型的标志不触发后台请求；重开由前台推进，八篇日记都可读",async t=>{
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
    assert.throws(()=>seed.submit({type:"rate",channel:"offline",rate:1}));
  } finally {seed.close();}
  assert.ok(raw);
  const prior=readRuntimeCache(raw), old=prior.snapshot.world.attributes["interaction.world"] as InteractionState;
  assert.equal(Object.values(old.pages).filter(page=>page.result).length,4);
  raw=writeRuntimeCache({...prior,offline:{mode:"model"}});
  wall+=DAY_MS;
  for(const action of ["wait","advance"]){
    const p=open();
    try{
      assert.equal(p.observe().time,prior.snapshot.world.nowMs);
      assert.equal(p.busy,false);
      if(action==="wait")continue;
      await p.advanceTime(DAY_MS);
      const {world}=readManualRecord(p.save()).snapshot;
      assert.equal(world.nowMs,prior.snapshot.world.nowMs+DAY_MS);
      const {pages}=world.attributes["interaction.world"] as InteractionState;
      for(const [id,page] of Object.entries(old.pages))assert.deepEqual(pages[id]?.result,page.result);
      assert.equal(Object.values(pages).filter(page=>page.result?.mode==="mock").length,8);
      assert.equal(readRuntimeCache(raw).offline,undefined);
    }finally{p.close();}
  }
  assert.deepEqual([calls,network.mock.callCount()],[0,0]);
});
