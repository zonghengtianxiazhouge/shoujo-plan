import assert from "node:assert/strict";
import test from "node:test";
import { commitRSeries, registerRSeriesReceipts } from "../src/adapters/r-series-commit.ts";
import type { BoundTicket } from "../src/adapters/r-series-commit.ts";
import { officialTown } from "../src/app/town-session.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { Json } from "../src/core/json.ts";
import { readRuntimeCache, writeRuntimeCache } from "../src/storage/schemas.ts";

const branch = "life-00000000000000000000000000000001";
function fixture(research=false) {
  const town = officialTown(research?{rSeriesContext:{recentTurns:30}}:{});
  registerRSeriesReceipts(town.registry);
  const who = "test.r-series-booking";
  town.registry.registerBehavior({ id:who, run(ctx, payload) {
    ctx.note("test.booking", payload);
  } });
  const engine = town.start(19);
  const save = (world: SimulationEngine) => writeRuntimeCache({ snapshot:world.snapshot(), checkpointWallMs:0,
    timeline:{ id:branch, parent:null, forkAt:null }, offline:{ mode:"model" } });
  const original = save(engine);
  const ticket: BoundTicket = {
    identity:{ branchId:branch, actorId:"lead", sourceId:"incoming-1", effect:"outbound" },
    attemptId:"attempt-1", expiresAt:engine.nowMs+1,
    basedOn:{ virtualTime:engine.nowMs, journalCursor:engine.historySize },
  };
  const command = { decision:"accept", location:"library" };
  const apply = (staged: SimulationEngine, proposal: Json) => {
    staged.runBehavior(who, proposal);
    return { text:"好，我有空就去看一会儿。", appointment:"booking-1" };
  };
  return { town, engine, save, original, ticket, command, apply };
}

function authority(research=false){
  const lab=fixture(research);
  let local=lab.original,current:string|null=local,writes=0;
  const store={
    read:()=>local,
    readAuthority:async()=>current,
    async compareAndWrite(expected:string|null,proposed:string){
      assert.equal(expected,current);
      local=current=proposed;
      writes++;
    }
  };
  return {...lab,store,replace:(value:string|null)=>{current=value;},writes:()=>writes,
    stage:(ticket=lab.ticket,payload=lab.command)=>commitRSeries(store,lab.town.restore,ticket,payload,123,lab.apply)};
}
function single(file:string){
  const ids=readRuntimeCache(file).snapshot.journal.map(r=>r.id);
  for(const id of ["test.booking","r-series.committed"])assert.equal(ids.filter(x=>x===id).length,1);
}

for(const research of [false,true])test("按分支、游标及内容重放同一回执；过期请求不可新排约："+(research?"实验":"正式"),async()=>{
  const db=authority(research),ticket=db.ticket;
  const wrong={...ticket,identity:{...ticket.identity,branchId:"sibling"}};
  const stale={...ticket,basedOn:{...ticket.basedOn,journalCursor:ticket.basedOn.journalCursor-1}};
  assert.equal((await db.stage(wrong)).status,"wrong_branch");
  assert.equal((await db.stage(stale)).status,"stale");
  assert.equal(db.writes(),0);
  const result=await db.stage();
  assert.ok(result.status==="committed");
  assert.equal(db.save(db.engine),db.original);
  const checkpoint=readRuntimeCache(db.store.read());
  assert.deepEqual([checkpoint.offline?.mode,checkpoint.checkpointWallMs],[research?"model":undefined,123]);
  if(!research)assert.equal(checkpoint.offline,undefined);
  const later=db.town.restore(checkpoint.snapshot);
  assert.deepEqual(later.snapshot(),result.engine.snapshot());
  later.advanceVirtual(2);
  const current=db.save(later);
  const store={read:()=>current,readAuthority:async()=>current,compareAndWrite:async()=>assert.fail("只允许读取")};
  const retry=(token:BoundTicket,body:Json)=>commitRSeries(store,db.town.restore,token,body,124,()=>assert.fail("不得再次排约"));
  const duplicate=await retry({...ticket,attemptId:"late-network-retry"},{location:"library",decision:"accept"});
  assert.deepEqual(duplicate,{status:"replayed",receipt:result.receipt});
  assert.equal((await retry(ticket,{...db.command,location:"bookstore"})).status,"idempotency_conflict");
  assert.equal((await retry({...ticket,identity:{...ticket.identity,sourceId:"new-1"}},db.command)).status,"expired");
  single(current);
  assert.equal(db.writes(),1);
});

for(const failure of ["preflight","quota","after"])test("故障边界，回执和业务只同时出现："+failure,async()=>{
  const db=authority();
  const store={...db.store,async compareAndWrite(expected:string|null,next:string){
    if(failure==="quota")throw Error(failure);
    await db.store.compareAndWrite(expected,next);
    throw Error("after");
  }};
  await assert.rejects(commitRSeries(store,db.town.restore,db.ticket,db.command,123,(e,command)=>{
    if(failure==="preflight")throw Error(failure);
    return db.apply(e,command);
  }),new RegExp(failure));
  assert.equal(db.save(db.engine),db.original);
  assert.equal(db.writes(),Number(failure==="after"));
  if(failure==="after"){
    assert.notEqual(db.store.read(),db.original);
    single(db.store.read());
  }else assert.equal(db.store.read(),db.original);
  assert.equal((await db.stage()).status,failure==="after"?"replayed":"committed");
  single(db.store.read());
  assert.equal(db.writes(),1);
});

test("旧页面保留同一个回执，授权检查点变化则不再交付",async()=>{
  const db=authority();
  assert.equal((await db.stage()).status,"committed");
  const saved=db.store.read(),other=writeRuntimeCache({...readRuntimeCache(db.original),
    timeline:{id:"life-00000000000000000000000000000002",parent:null,forkAt:null}});
  for(const [file,status] of [[saved,"replayed"],[db.original,"stale"],[other,"wrong_branch"],[null,"stale"]] as const){
    db.replace(file);
    assert.equal((await db.stage()).status,status);
    assert.equal(db.store.read(),saved);
    assert.equal(db.writes(),1);
  }
});
