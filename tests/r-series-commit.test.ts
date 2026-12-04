import assert from "node:assert/strict";
import test from "node:test";
import { commitRSeries, registerRSeriesReceipts } from "../src/adapters/r-series-commit.ts";
import type { BoundTicket } from "../src/adapters/r-series-commit.ts";
import { officialTown } from "../src/app/town-session.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { Json } from "../src/core/json.ts";
import { readRuntimeCache, writeRuntimeCache } from "../src/storage/schemas.ts";

const branch = "life-00000000000000000000000000000001";
function fixture() {
  const town = officialTown();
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

test("先核验分支和旧业务收据；过期的重试不再排约，规范载荷按内容比较", async () => {
  const { town, engine, save, original, ticket, command, apply } = fixture();
  let source = original, writes = 0;
  const store = { read:()=>source, async compareAndWrite(expected:string|null, next:string) {
    assert.equal(expected, source); writes++; source = next;
  } };
  const commit = (t = ticket, c = command) => commitRSeries(store, town.restore, t, c, 123, apply);
  assert.deepEqual(await commit({ ...ticket, identity:{ ...ticket.identity, branchId:"sibling" } }), { status:"wrong_branch" });
  assert.deepEqual(await commit({ ...ticket, basedOn:{ ...ticket.basedOn, journalCursor:ticket.basedOn.journalCursor-1 } }), { status:"stale" });
  assert.equal(writes, 0);
  const first = await commit();
  assert.equal(first.status, "committed");
  if (first.status !== "committed") assert.fail();
  assert.equal(save(engine), original);
  const saved = readRuntimeCache(source);
  assert.equal(saved.offline?.mode, "model");
  assert.equal(saved.checkpointWallMs, 123);
  assert.deepEqual(town.restore(saved.snapshot).snapshot(), first.engine.snapshot());
  const next = town.restore(saved.snapshot);
  next.advanceVirtual(2);
  source = save(next);
  const replay = await commit({ ...ticket, attemptId:"late-network-retry" }, { location:"library", decision:"accept" });
  assert.deepEqual(replay, { status:"replayed", receipt:first.receipt });
  assert.deepEqual(await commit(ticket, { ...command, location:"bookstore" }), { status:"idempotency_conflict" });
  assert.deepEqual(await commit({ ...ticket, identity:{ ...ticket.identity, sourceId:"new-1" } }), { status:"expired" });
  assert.equal(writes, 1);
  assert.equal(readRuntimeCache(source).snapshot.journal.filter((e) => e.id === "test.booking").length, 1);
});

test("写入失败或提交前崩溃不泄漏对白和世界变化；写完未展示能从权威检查点读回", async () => {
  const { town, engine, save, original, ticket, command, apply } = fixture();
  let source = original, failure = "";
  const store = { read:()=>source, async compareAndWrite(expected:string|null, next:string) {
    assert.equal(source, expected);
    if (failure === "quota") throw Error("quota");
    source = next;
    if (failure === "after") throw Error("crash before UI");
  } };
  await assert.rejects(commitRSeries(store, town.restore, ticket, command, 123, () => { throw Error("preflight"); }), /preflight/);
  assert.equal(source, original);
  failure = "quota";
  await assert.rejects(commitRSeries(store, town.restore, ticket, command, 123, apply), /quota/);
  assert.equal(source, original);
  assert.equal(save(engine), original);
  failure = "after";
  await assert.rejects(commitRSeries(store, town.restore, ticket, command, 123, apply), /crash before UI/);
  assert.notEqual(source, original);
  failure = "";
  const reopened = await commitRSeries(store, town.restore, ticket, command, 124, () => assert.fail("不可重复执行"));
  assert.equal(reopened.status, "replayed");
  const state = readRuntimeCache(source).snapshot;
  assert.equal(state.journal.filter((e) => e.id === "test.booking").length, 1);
  assert.equal(state.journal.filter((e) => e.id === "r-series.committed").length, 1);
});
