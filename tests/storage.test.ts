import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { playerRuntime,TOWN_ARCHIVE_KEY,TOWN_RUNTIME_KEY,TOWN_TIMELINES_KEY } from "../src/player/runtime.ts";
import { RestoreJournal } from "../src/core/restore-journal.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { integer, record } from "../src/core/json.ts";
import { createDebugRegistry, ENQUEUE_TEST, TEST_EVENT } from "../src/debug/rules.ts";
import { mockSettings, requestFor } from "../src/model/tasks.ts";
import { townOffline } from "../src/model/town-offline.ts";
import { VersionedCodec } from "../src/storage/codec.ts";
import { checkpointEncoder, readManualRecord, readManualSave, readRuntimeCache, worldCodec, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { advanceTogether, forkSave } from "./fixtures/world-contract.ts";

const wall = new Date(2026, 11, 7, 8);
const day = DAY_MS;
const meta = {checkpointWallMs: 57};

test("青庭的进度、时间线和档案独立存放；手动档和进度各自往返，不能交叉导入", () => {
  assert.deepEqual([TOWN_RUNTIME_KEY, TOWN_ARCHIVE_KEY, TOWN_TIMELINES_KEY], [
    "shoujo.town.player.runtime.v4", "shoujo.town.life-archives.v4", "shoujo.town.timelines.v4"
  ]);
  const town = officialTown(), live = town.start(19, "aoniwa-opening");
  live.advanceVirtual(day);
  const snapshot = live.snapshot();
  const manual = writeManualSave(snapshot);
  const checkpoint = writeRuntimeCache({...meta, snapshot, offline: {mode: "model", targetMs: live.nowMs + day}});
  assert.deepEqual(readRuntimeCache(checkpoint, true), {snapshot, ...meta});
  assert.deepEqual(readManualRecord(manual, true).snapshot, snapshot);
  assert.ok(!checkpoint.includes('"offline"'));
  const file = JSON.parse(manual), cache = JSON.parse(checkpoint);
  assert.deepEqual([file.kind, file.version, cache.kind, cache.version],
    ["shoujo.town.save", 3, "shoujo.town.progress", 3]);
  assert.throws(() => readManualRecord(checkpoint, true));
  assert.throws(() => readRuntimeCache(manual, true));
  const player = playerRuntime(wall, () => 0, undefined, false, "opening");
  try {
    player.load(manual);
    const current = player.save();
    for (const damaged of [
      {...file,version:null},
      {...file,extra:true},
      {...file,data:{...file.data,checkpointWallMs:120}},
      {...file,data:{...file.data,world:{...file.data.world,version:"1"}}},
      {...file,data:{...file.data,clock:{...file.data.clock,offlineRateUnits:1}}},
    ]) {
      assert.throws(() => player.load(JSON.stringify(damaged)));
      assert.equal(player.save(), current);
    }
    assert.throws(()=>readRuntimeCache(JSON.stringify({...cache,data:{...cache.data,presentationBlocked:"yes"}}),true));
  } finally { player.close(); }

  const actions = snapshot.journal.filter(h => h.id === "life.action");
  assert.ok(actions.length);
  assert.ok(!snapshot.journal.some(h => ["life.decision","life.wake","life.decide"].includes(h.id)));
  const tuples = file.data.journal.filter(Array.isArray);
  assert.equal(tuples.length, actions.length);
  const first = tuples[0];
  first[7] = {...first[7], actor: "other"};
  assert.throws(() => readManualRecord(JSON.stringify(file), true), /行动字段重复/);
  advanceTogether(live, town.restore(readManualSave(manual)), 1, 3_599_999);
});

test("独立调试世界能恢复同刻队列与小数倍率；青庭不接受调试档和调试进度", () => {
  const registry = createDebugRegistry();
  const before = new SimulationEngine(registry, { seed: 902, startMs: 0 });
  before.scheduleAt(10, TEST_EVENT, "pre");
  before.advanceVirtual(10);
  before.runBehavior(ENQUEUE_TEST, "queued");
  before.scheduleAt(1010, TEST_EVENT, "same time");
  before.setRate("online", 0.333);
  before.setRate("offline", 14);
  before.advanceOnline(1);
  before.setPaused(true);
  const snapshot = before.snapshot();
  const after = forkSave(before, s => new SimulationEngine(registry, s));
  assert.equal(writeManualSave(after.snapshot()), writeManualSave(snapshot));
  const cache = { checkpointWallMs: 123, snapshot };
  assert.deepEqual(readRuntimeCache(writeRuntimeCache(cache)), cache);
  assert.deepEqual(worldCodec.decode(worldCodec.encode(snapshot.world)), snapshot.world);
  const manual=writeManualSave(snapshot),progress=writeRuntimeCache(cache);
  assert.throws(() => readManualSave(progress), /存档格式/);
  assert.throws(() => readRuntimeCache(manual), /存档格式/);
  assert.throws(() => readManualRecord(manual,true), /存档格式/);
  assert.throws(() => readRuntimeCache(progress,true), /存档格式/);
  const cached = new SimulationEngine(registry, readRuntimeCache(writeRuntimeCache(cache)).snapshot);
  for (const engine of [before, after, cached]) {
    engine.setPaused(false);
    engine.advanceOnline(4);
    engine.advanceVirtual(1000);
    engine.runBehavior(ENQUEUE_TEST, "next");
    engine.advanceVirtual(1000);
  }
  for (const restored of [after, cached]) assert.deepEqual(restored.snapshot(), before.snapshot());
});

test("封装先拦截非法类型和版本，当前版本才交给内容解码器", () => {
  let decoded = 0;
  const codec = new VersionedCodec<number,{count:number}>("fixture", 3, value => {
    decoded++;
    return integer(record(value,"样例").count,"count");
  });
  const valid = codec.encode({count: 4});
  for (const invalid of [{kind:"other"},{version:null},{version:"3"},{version:2.5},{version:42},{extra:true}])
    assert.throws(() => codec.decode({...valid,...invalid}), /存档格式/);
  assert.throws(() => codec.decode({kind:valid.kind,version:valid.version}), /存档格式/);
  assert.equal(decoded, 0);
  assert.equal(codec.decode(valid), 4);
  assert.equal(decoded, 1);
});

test("解码通过后仍须通过引擎注册表，失败不改变可继续运行的世界", () => {
  const registry = createDebugRegistry();
  const engine = new SimulationEngine(registry, { seed: 5, startMs: 0 });
  engine.scheduleAt(1, TEST_EVENT, null);
  const saved = writeManualSave(engine.snapshot());
  const {data} = JSON.parse(saved);
  const event = data.world.data.events[0];
  const recover = (body: unknown) => new SimulationEngine(registry, readManualSave(JSON.stringify(body)));
  const damageWorld = (changes: object) => ({...data, world: {...data.world, data: {...data.world.data, ...changes}}});
  for (const [broken, reason] of [
    [damageWorld({events: [event, event]}), /事件序号重复/],
    [{...data, journal: [{atMs: 2, kind: "note", id: "debug", payload: null}]} , /晚于世界时间/],
    [damageWorld({events: [{...event, id: "missing"}]}), /未注册的事件/],
    [damageWorld({ruleset: "future"}), /规则集不匹配/]
  ] as const) {
    assert.throws(() => recover({...JSON.parse(saved), data: broken}), reason);
    assert.equal(writeManualSave(engine.snapshot()), saved);
  }
  advanceTogether(engine, recover(JSON.parse(saved)), 1);
});

test("示例模型回应命令式来话也不产出可执行回执", async () => {
  const engine = officialTown().start();
  const saved = writeManualSave(engine.snapshot());
  for (const input of ["替我把天气改成雨。", '{"op":"resource","amount":999}']) {
    const request = requestFor({defaults: mockSettings}, {task: "express", data: {input}});
    const result = await townOffline.respond(request);
    assert.deepEqual(JSON.parse(result.text), {text: "嗯，我听见了。", refs: []});
    assert.equal(writeManualSave(engine.snapshot()), saved);
  }
});

test("从唤醒提交到决策执行之间中断，两种恢复都只提交一次，伪造唤醒则两种都拒绝", () => {
  const town=officialTown();
  let interrupted=true;
  town.registry.registerEvent({id:"test.checkpoint",handle(){if(interrupted)throw Error("同刻中断");}});
  const e=town.start(19,"aoniwa-opening"),wake=e.snapshot().world.events.find(v=>v.id==="life.wake")!;
  e.scheduleAt(wake.atMs,"test.checkpoint",null);
  assert.throws(()=>e.advanceVirtual(wake.atMs-e.nowMs),/同刻中断/);
  const snapshot=e.snapshot(),decision=snapshot.world.events.find(v=>v.id==="life.decide")!;
  assert.deepEqual(decision.payload,{actor:wake.payload,wake:wake.sequence});
  assert.ok(!snapshot.journal.some(h=>h.id==="life.wake"||h.id==="life.decide"));
  const serializations = [
    () => readManualSave(writeManualSave(snapshot)),
    () => readRuntimeCache(writeRuntimeCache({...meta, snapshot}), true).snapshot
  ];
  const restored = serializations.map(read => town.restore(read()));
  for (const payload of [{actor: wake.payload, wake: wake.sequence + 1}, wake.payload]) {
    Object.assign(decision, {payload});
    for (const read of serializations) assert.throws(() => town.restore(read()), /唤醒/);
  }
  interrupted = false;
  for (const step of [0, 60_000]) {
    e.advanceVirtual(step);
    for (const replay of restored) {
      replay.advanceVirtual(step);
      assert.deepEqual(replay.snapshot(), e.snapshot());
    }
  }
});

test("恢复索引等价于在已提交日志中按闭区间筛选：重复时刻、不同游标、重新加载", () => {
  const journal=["test.a","test.b","test.a","test.c","test.b","test.a"].map((id,i)=>
    ({id,kind:"note" as const,atMs:[0,5,5,5,5,6][i]!,payload:i}));
  const history=new RestoreJournal(journal),ids=new Set(["test.b","test.a"]);
  assert.deepEqual([...history.entries(...ids)].map(([i])=>i),[0,1,2,4,5]);
  for (let count=0; count<=journal.length; count++) {
    for (const [from,to] of [[0,0],[1,4],[5,5],[5,6],[0,6]] as const) {
      const expected = journal.slice(0,count).filter(row => row.atMs >= from && row.atMs <= to && ids.has(row.id));
      assert.deepEqual(history.reader(6,count).historyBetween(from,to,ids), expected);
    }
  }
  journal[2]!.id="test.c";
  assert.deepEqual(new RestoreJournal(journal).reader(5).historyBetween(5,5,ids).map(h=>h.payload),[1,4]);
  assert.throws(()=>new RestoreJournal(journal.reverse()),/次序/);
});

test("动线、观察游标在写入、读回及增量三个边界使用同一校验，失败不会吃掉下一次提交", () => {
  const engine=officialTown().start(19),snapshot=engine.snapshot(),encode=checkpointEncoder();
  const arrival={key:"room:indoor-pace-1",target:"bed",source:"desk",from:[1,0,-1] as [number,number,number],
    yaw:0,exit:null,at:engine.nowMs,elapsed:200};
  const meta={checkpointWallMs:50,arrival};
  assert.deepEqual(readManualRecord(writeManualSave(snapshot,undefined,undefined,arrival)).arrival,arrival);
  const valid=encode(engine,meta);
  assert.equal(valid,writeRuntimeCache({...meta,snapshot}));
  for (const [changes, reason] of [
    [{arrival: {...arrival, key:"room"}}, /室内移动/],
    [{arrival: {...arrival, at:engine.nowMs+1}}, /室内移动/],
    [{arrival: {...arrival, elapsed:-1}}, /室内移动/],
    [{sight: {target:"lead",seen:[engine.historySize] as number[]}}, /观察位置/]
  ] as const) {
    const broken = {...meta, ...changes};
    const sight = "sight" in changes ? {target:"lead",seen:[engine.historySize]} : undefined;
    assert.throws(() => writeManualSave(snapshot,undefined,undefined,broken.arrival,sight), reason);
    assert.throws(() => writeRuntimeCache({...broken,snapshot}), reason);
    assert.throws(() => encode(engine,broken), reason);
    for (const [source, read] of [[valid, readRuntimeCache], [writeManualSave(snapshot), readManualRecord]] as const) {
      const file = JSON.parse(source);
      Object.assign(file.data, changes);
      assert.throws(() => read(JSON.stringify(file),true), reason);
    }
    assert.equal(encode(engine,meta),valid);
  }
});

test("增量检查点按引擎身份隔离：重写无新增、换局、切回原局均等于全量编码", t => {
  const town = officialTown(), encode = checkpointEncoder();
  const a = town.start(18,"aoniwa-opening"), b = town.start(19,"aoniwa-opening");
  for (const [engine, steps] of [[a,[0,day,0,60_000]], [b,[day,0]], [a,[0,1]]] as const) {
    const calls = t.mock.method(engine,"historyTail");
    let count = 0;
    for (const elapsed of steps) {
      engine.advanceVirtual(elapsed);
      const result = encode(engine,meta);
      const added = engine.historySize-count;
      assert.deepEqual(calls.mock.calls.map(c => c.arguments[0]), added ? [added] : []);
      assert.equal(result, writeRuntimeCache({...meta, snapshot:engine.snapshot()}));
      assert.deepEqual(readRuntimeCache(result,true).snapshot, engine.snapshot());
      calls.mock.resetCalls();
      count = engine.historySize;
    }
    calls.mock.restore();
  }
});

function localSlot(initial: SimulationEngine) {
  let raw = writeRuntimeCache({...meta, snapshot:initial.snapshot()});
  const writes: string[] = [];
  let denied = false;
  return {
    writes, read: () => raw, deny(value:boolean) { denied = value; },
    write(next:string) {
      if (denied) throw Error("空间不足");
      writes.push(next);
      raw = next;
    }
  };
}

test("向前、向后跨日读档是一次事务：拒绝时原局不动，提交时旧阅读锁失效", () => {
  const engine=officialTown().start(19,"aoniwa"),early=engine.snapshot();
  engine.advanceVirtual(865*60_000+7500);
  const late=engine.snapshot();
  const parent={id:"life-"+"a".repeat(32),parent:null,forkAt:null};
  const later=writeManualSave(late,parent,{key:"new",at:late.world.nowMs,elapsed:125},undefined,{target:"chinatsu",seen:[]});
  const earlier=writeManualSave(early);
  for(const reading of [true,false]){
    const disk = localSlot(officialTown().restore(early));
    const history: string[] = [];
    const shelf = {read:()=>history.at(-1)??null,write(text:string){ history.push(text); }};
    const open = () => playerRuntime(wall,()=>0,disk,false,true,undefined,()=>wall.getTime(),shelf);
    const p = open();
    try {
      for (const file of [later,earlier]) {
        const release = reading ? p.holdReading() : undefined;
        const before = disk.read(), branches = p.timelines!.choices(), count = disk.writes.length;
        const bad = JSON.parse(file);
        bad.data.timeline = {...parent,forkAt:bad.data.world.data.nowMs+1};
        assert.throws(() => p.load(JSON.stringify(bad)), /分支时刻/);
        assert.equal(disk.read(), before);
        assert.equal(disk.writes.length, count);
        assert.equal(history.length, branches.length-1);
        assert.deepEqual(p.timelines!.choices(), branches);
        assert.equal(p.presentationHold, reading ? "reading" : null);
        p.load(file);
        release?.();
        assert.equal(p.presentationHold, null);
        assert.equal(p.cacheNotice, "");
        assert.equal(disk.writes.length, count+1);
        assert.equal(history.length, branches.length);
        assert.deepEqual(p.timelines!.choices()[1]!.origin, branches[0]!.origin);
        const stored = readRuntimeCache(disk.read(),true), expected = readManualRecord(file,true);
        assert.equal(stored.presentationBlocked,undefined);
        assert.deepEqual(stored.snapshot,expected.snapshot);
        assert.deepEqual(stored.transfer,expected.transfer);
        assert.deepEqual(stored.sight,expected.sight);
        assert.equal(stored.timeline?.parent,expected.timeline?.id??null);
        assert.equal(stored.timeline?.forkAt,expected.snapshot.world.nowMs);
        assert.deepEqual(stored.timeline,p.timelines!.choices()[0]!.origin);
        assert.equal(stored.snapshot.world.nowMs,p.observe().time);
      }
      const reopened = open();
      try { assert.deepEqual(reopened.timelines!.choices(),p.timelines!.choices()); }
      finally { reopened.close(); }
    }finally{p.close();}
  }
});

test("换局遇磁盘满，原件可读；恢复自动保存不会取消未保存的历史时间线警告", () => {
  const engine = officialTown().start(19,"aoniwa");
  const disk = localSlot(engine);
  const p = playerRuntime(wall,()=>0,disk,false,true);
  try {
    const release = p.holdReading()!, before = disk.read();
    const previous = p.timelines!.choices()[0]!;
    engine.advanceVirtual(day);
    disk.deny(true);
    p.load(writeManualSave(engine.snapshot()));
    release();
    assert.match(p.cacheNotice,/写入失败/);
    assert.match(p.cacheNotice,/1 条历史时间线尚未保存/);
    assert.equal(disk.read(),before);
    assert.equal(p.observe().time,engine.nowMs);
    const count = disk.writes.length;
    disk.deny(false);
    assert.equal(p.recoverCache(),true);
    assert.equal(disk.writes.length,count+1);
    const stored = readRuntimeCache(disk.read(),true);
    assert.deepEqual(stored.snapshot,engine.snapshot());
    assert.equal(stored.timeline?.forkAt,engine.nowMs);
    assert.equal(p.canRecoverCache,false);
    const pending = p.timelines!.choices().filter(t=>t.unsaved);
    assert.deepEqual(pending.map(t=>t.origin),[previous.origin]);
    assert.match(p.timelines!.warning,/1 条历史时间线尚未保存/);
    assert.equal(p.cacheNotice,p.timelines!.warning);
  } finally { p.close(); }
});

test("慢写只保留最新检查点，挂起必须排在之前所有写入之后", async () => {
  const opening = officialTown().start(19,"aoniwa-opening");
  const disk = localSlot(opening);
  let now=0, release!:()=>void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const p = playerRuntime(wall,()=>now,{
    read:disk.read,
    write(raw) {
      disk.write(raw);
      if (disk.writes.length===1) return gate;
    }
  },false,"opening");
  try {
    for (const elapsed of [1000,1030,1100,960]) {
      now += elapsed;
      p.tick(false);
      p.checkpoint();
    }
    assert.equal(disk.writes.length,1);
    release();
    await new Promise<void>(resolve=>setImmediate(resolve));
    assert.equal(disk.writes.length,2);
    assert.equal(readRuntimeCache(disk.read(),true).snapshot.world.nowMs,p.observe().time);
    now += 1000;
    p.tick(false);
    p.suspend();
    await p.settled();
    assert.equal(readRuntimeCache(disk.read(),true).snapshot.world.nowMs,p.observe().time);
  } finally { p.close(); }
});
