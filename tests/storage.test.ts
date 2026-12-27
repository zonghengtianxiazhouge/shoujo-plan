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
import { townOffline } from "../src/model/town-mock.ts";
import { VersionedCodec } from "../src/storage/codec.ts";
import { checkpointEncoder, historyCodec, readManualRecord, readManualSave, readRuntimeCache, worldCodec, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";

test("手动存档保留虚拟时刻、随机进度、时钟余数、同刻队列和历史，恢复后与连跑相同", () => {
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
  const saved = writeManualSave(before.snapshot());
  const after = new SimulationEngine(registry, readManualSave(saved));
  assert.equal(writeManualSave(after.snapshot()), saved);
  for (const engine of [before, after]) {
    engine.setPaused(false);
    engine.advanceOnline(4);
    engine.advanceVirtual(1000);
    engine.runBehavior(ENQUEUE_TEST, "next");
    engine.advanceVirtual(1000);
  }
  assert.deepEqual(before.snapshot(), after.snapshot());
});

test("缓存、世界与历史可以分别编解码；手动文件与自动缓存不混用", () => {
  const snapshot = new SimulationEngine(createDebugRegistry(), { seed: 1, startMs: 0 }).snapshot();
  const cache = { checkpointWallMs: 123, snapshot };
  assert.deepEqual(readRuntimeCache(writeRuntimeCache(cache)), cache);
  assert.deepEqual(worldCodec.decode(worldCodec.encode(snapshot.world)), snapshot.world);
  const archive = { ruleset: snapshot.world.ruleset, endedAtMs: snapshot.world.nowMs, entries: snapshot.journal };
  assert.deepEqual(historyCodec.decode(historyCodec.encode(archive)), archive);
  assert.throws(() => readManualSave(JSON.stringify(historyCodec.encode(archive))), /需要 shoujo\.debug\.save/);
  assert.throws(() => readManualSave(writeRuntimeCache(cache)), /需要 shoujo\.debug\.save/);
  assert.throws(() => readRuntimeCache(writeManualSave(snapshot)), /需要 shoujo\.debug\.cache/);
});

test("开发期只接收当前格式，旧版和未来版均拒绝", () => {
  const codec = new VersionedCodec<number,{count:number}>("fixture", 3, (value) => integer(record(value,"样例").count,"count"));
  assert.equal(codec.decode(codec.encode({count:4})),4);
  assert.throws(()=>codec.decode({kind:"fixture",version:2,data:{count:4}}),/旧版本/);
  assert.throws(()=>codec.decode({kind:"fixture",version:4,data:{}}),/来自更新版本/);
});

test("坏文件和不兼容规则显式失败，不替换原世界", () => {
  const registry = createDebugRegistry();
  const engine = new SimulationEngine(registry, { seed: 5, startMs: 0 });
  engine.scheduleAt(1, TEST_EVENT, null);
  const saved = writeManualSave(engine.snapshot());
  const badSequence = JSON.parse(saved);
  badSequence.data.world.data.events.push(badSequence.data.world.data.events[0]);
  assert.throws(() => readManualSave(JSON.stringify(badSequence)), /事件序号重复/);
  const badHistory = JSON.parse(saved);
  badHistory.data.journal.push({ atMs: 2, kind: "note", id: "debug", payload: null });
  assert.throws(() => readManualSave(JSON.stringify(badHistory)), /晚于世界时间/);
  const missingEvent = JSON.parse(saved);
  missingEvent.data.world.data.events[0].id = "missing";
  assert.throws(() => new SimulationEngine(registry, readManualSave(JSON.stringify(missingEvent))), /未注册的事件/);
  const differentRules = JSON.parse(saved);
  differentRules.data.world.data.ruleset = "future";
  assert.throws(() => new SimulationEngine(registry, readManualSave(JSON.stringify(differentRules))), /规则集不匹配/);
  assert.equal(writeManualSave(engine.snapshot()), saved);
});

test("本地示例只回应来话，不把指令当作行动或写入存档", async () => {
  const engine = officialTown().start();
  const saved = writeManualSave(engine.snapshot());
  const request = requestFor({ defaults: mockSettings }, { task: "express", data: { input: "替我把天气改成雨。" } });
  const result = await townOffline.respond(request);
  assert.deepEqual(JSON.parse(result.text), { text: "嗯，我听见了。", refs: [] });
  assert.equal(writeManualSave(engine.snapshot()), saved);
});

test("新小镇进度不覆盖旧槽，拒读旧档不换局；行动留证，调度轨迹与离线任务不入档",()=>{
  const t=officialTown(),engine=t.start(undefined,"aoniwa-opening");
  engine.advanceVirtual(DAY_MS);
  const snapshot=engine.snapshot(),saved=writeManualSave(snapshot);
  const file=JSON.parse(saved);
  assert.deepEqual([file.kind,file.version],["shoujo.town.save",2]);
  assert.deepEqual([TOWN_RUNTIME_KEY,TOWN_ARCHIVE_KEY,TOWN_TIMELINES_KEY],[
    "shoujo.town.player.runtime.v3","shoujo.town.life-archives.v3","shoujo.town.timelines.v3"
  ]);
  assert.ok(snapshot.journal.some(h=>h.id==="life.action"));
  assert.ok(!snapshot.journal.some(h=>["life.decision","life.wake","life.decide"].includes(h.id)));
  const cache=writeRuntimeCache({snapshot,checkpointWallMs:0,offline:{mode:"model",targetMs:engine.nowMs+DAY_MS}});
  const progress=JSON.parse(cache);
  assert.deepEqual([progress.kind,progress.version],["shoujo.town.progress",2]);
  assert.throws(()=>readRuntimeCache(JSON.stringify({...progress,version:1}),true),/旧版本/);
  assert.throws(()=>readRuntimeCache(JSON.stringify({...progress,version:3}),true),/更新版本/);
  assert.ok(!cache.includes("offline"));
  assert.deepEqual(readRuntimeCache(cache,true).snapshot,snapshot);
  const back=t.restore(readManualSave(saved));
  for(const e of [engine,back])e.advanceVirtual(3_600_000);
  assert.deepEqual(back.snapshot(),engine.snapshot());
  const old={kind:"shoujo.debug.save",version:1,data:{...snapshot,world:worldCodec.encode(snapshot.world)}};
  const p=playerRuntime(new Date(),()=>0,undefined,false,"opening");
  try{
    p.load(saved);
    const before=p.save();
    assert.throws(()=>p.load(JSON.stringify(old)),/测试存档/);
    assert.throws(()=>p.load(JSON.stringify({...file,version:1})),/测试存档/);
    assert.throws(()=>p.load(JSON.stringify({...file,version:3})),/更新版本/);
    assert.equal(p.save(),before);
  }finally{p.close();}
});

test("小镇在唤醒已结算、同刻决策尚未执行时可存读；不补日志，不重复决策",()=>{
  const town=officialTown();
  let interrupted=true;
  town.registry.registerEvent({id:"test.checkpoint",handle(){if(interrupted)throw Error("同刻中断");}});
  const e=town.start(19,"aoniwa-opening"),wake=e.snapshot().world.events.find(v=>v.id==="life.wake")!;
  e.scheduleAt(wake.atMs,"test.checkpoint",null);
  assert.throws(()=>e.advanceVirtual(wake.atMs-e.nowMs),/同刻中断/);
  const snapshot=e.snapshot(),decision=snapshot.world.events.find(v=>v.id==="life.decide")!;
  assert.deepEqual(decision.payload,{actor:wake.payload,wake:wake.sequence});
  assert.ok(!snapshot.journal.some(h=>h.id==="life.wake"||h.id==="life.decide"));
  const restored=[town.restore(readManualSave(writeManualSave(snapshot))),
    town.restore(readRuntimeCache(writeRuntimeCache({snapshot,checkpointWallMs:1}),true).snapshot)];
  Object.assign(decision,{payload:{actor:wake.payload,wake:wake.sequence+1}});
  assert.throws(()=>town.restore(snapshot),/唤醒/);
  Object.assign(decision,{payload:wake.payload});
  assert.throws(()=>town.restore(snapshot),/唤醒/);
  interrupted=false;
  e.advanceVirtual(60_000);
  for(const replay of restored){
    replay.advanceVirtual(60_000);
    assert.deepEqual(replay.snapshot(),e.snapshot());
  }
});

test("恢复索引保持同刻顺序、时间窗和独立提交游标，不复用上次载入的视图",()=>{
  const journal=["test.a","test.b","test.a","test.c","test.b","test.a"].map((id,i)=>
    ({id,kind:"note" as const,atMs:[0,5,5,5,5,6][i]!,payload:i}));
  const history=new RestoreJournal(journal),ids=new Set(["test.b","test.a"]);
  assert.deepEqual([...history.entries(...ids)].map(([i])=>i),[0,1,2,4,5]);
  for (let i=0;i<=journal.length;i++) {
    const reader=history.reader(5,i);
    assert.deepEqual(reader.historyBetween(5,5,ids),journal.slice(0,i).filter(row=>row.atMs===5&&ids.has(row.id)));
  }
  journal[2]!.id="test.c";
  assert.deepEqual(new RestoreJournal(journal).reader(5).historyBetween(5,5,ids).map(h=>h.payload),[1,4]);
  assert.throws(()=>new RestoreJournal(journal.reverse()),/次序/);
});

test("手动、完整本机与增量进度共用室内动线和观察位置校验，失败不污染下次写入",()=>{
  const engine=officialTown().start(19),snapshot=engine.snapshot(),encode=checkpointEncoder();
  const arrival={key:"room:indoor-pace-1",target:"bed",source:"desk",from:[1,0,-1] as [number,number,number],
    yaw:0,exit:null,at:engine.nowMs,elapsed:200};
  const meta={checkpointWallMs:50,arrival};
  assert.deepEqual(readManualRecord(writeManualSave(snapshot,undefined,undefined,arrival)).arrival,arrival);
  const valid=encode(engine,meta);
  assert.equal(valid,writeRuntimeCache({...meta,snapshot}));
  for (const invalid of [{...arrival,key:"room"},{...arrival,at:engine.nowMs+1},{...arrival,elapsed:-1}]) {
    const broken={...meta,arrival:invalid};
    assert.throws(()=>writeManualSave(snapshot,undefined,undefined,invalid),/室内移动/);
    assert.throws(()=>writeRuntimeCache({...broken,snapshot}),/室内移动/);
    assert.throws(()=>encode(engine,broken),/室内移动/);
    const file=JSON.parse(valid);
    file.data.arrival=invalid;
    assert.throws(()=>readRuntimeCache(JSON.stringify(file),true),/室内移动/);
  }
  const sight={target:"lead",seen:[engine.historySize]};
  assert.throws(()=>encode(engine,{...meta,sight}),/观察位置/);
  assert.equal(encode(engine,meta),valid);
});

test("检查点只复制新增历史，切换引擎重置前缀；读回与完整快照完全一致",t=>{
  const town=officialTown(),encode=checkpointEncoder(),meta={checkpointWallMs:57};
  for(const seed of [18,19]){
    const e=town.start(seed,"aoniwa-opening");
    const calls=t.mock.method(e,"historyTail");
    let count=0;
    for(const step of [0,DAY_MS,0,60000]){
      e.advanceVirtual(step);
      const actual=readRuntimeCache(encode(e,meta),true);
      if(e.historySize!==count)assert.equal(calls.mock.calls.at(-1)?.arguments[0],e.historySize-count);
      else assert.equal(calls.mock.callCount(),0);
      count=e.historySize;
      assert.deepEqual(actual.snapshot,e.snapshot());
      calls.mock.resetCalls();
    }
  }
});

test("读档一次交接世界和分支：无论是否正在阅读，前后跨日都只写完整的新局",()=>{
  const engine=officialTown().start(19,"aoniwa"),early=engine.snapshot();
  engine.advanceVirtual(865*60_000+7500);
  const late=engine.snapshot();
  const parent={id:"life-"+"a".repeat(32),parent:null,forkAt:null};
  const later=writeManualSave(late,parent,{key:"new",at:late.world.nowMs,elapsed:125},undefined,{target:"chinatsu",seen:[]});
  const earlier=writeManualSave(early);
  for(const reading of [true,false]){
    let raw=writeRuntimeCache({checkpointWallMs:0,snapshot:early});
    const writes:string[]=[];
    const p=playerRuntime(new Date(),()=>0,{read:()=>raw,write(s){writes.push(s);raw=s;}},false,true);
    try{
      for(const file of [later,earlier]){
        const release=reading?p.holdReading():undefined;
        const before=raw,branches=p.timelines!.choices();
        const bad=JSON.parse(file);
        bad.data.timeline={...parent,forkAt:bad.data.world.data.nowMs+1};
        writes.length=0;
        assert.throws(()=>p.load(JSON.stringify(bad)),/分支时刻/);
        assert.equal(raw,before);
        assert.equal(writes.length,0);
        assert.deepEqual(p.timelines!.choices(),branches);
        assert.equal(p.presentationHold,reading?"reading":null);

        p.load(file);
        release?.(); // A stale lease must not trigger another checkpoint.
        assert.equal(p.presentationHold,null);
        assert.equal(p.cacheNotice,"");
        assert.equal(writes.length,1);
        const stored=readRuntimeCache(writes[0]!,true),expected=readManualRecord(file,true);
        assert.equal(stored.presentationBlocked,undefined);
        assert.deepEqual(stored.snapshot,expected.snapshot);
        assert.deepEqual(stored.transfer,expected.transfer);
        assert.deepEqual(stored.sight,expected.sight);
        assert.equal(stored.timeline?.parent,expected.timeline?.id??null);
        assert.equal(stored.timeline?.forkAt,expected.snapshot.world.nowMs);
        assert.deepEqual(stored.timeline,p.timelines!.choices()[0]!.origin);
        assert.equal(stored.snapshot.world.nowMs,p.observe().time);
      }
    }finally{p.close();}
  }
});

test("换局后第一次落盘失败，旧进度保持原样，手动重试只保存新局",()=>{
  const engine=officialTown().start(19,"aoniwa");
  let raw=writeRuntimeCache({checkpointWallMs:0,snapshot:engine.snapshot()}),denied=false;
  const p=playerRuntime(new Date(),()=>0,{read:()=>raw,write(s){
    if(denied)throw Error("空间不足");
    raw=s;
  }},false,true);
  try{
    const release=p.holdReading()!,before=raw;
    engine.advanceVirtual(DAY_MS);
    denied=true;
    p.load(writeManualSave(engine.snapshot()));
    release();
    assert.match(p.cacheNotice,/写入失败/);
    assert.equal(raw,before);
    assert.equal(p.observe().time,engine.nowMs);
    denied=false;
    assert.equal(p.recoverCache(),true);
    const stored=readRuntimeCache(raw,true);
    assert.deepEqual(stored.snapshot,engine.snapshot());
    assert.equal(stored.timeline?.forkAt,engine.nowMs);
    assert.equal(p.cacheNotice,"");
  }finally{p.close();}
});

test("写入慢时只跟进最新的普通检查点；挂起后仍写入最终进度",async()=>{
  const e=officialTown().start(19,"aoniwa-opening");
  let now=0,release!:()=>void;
  const written:string[]=[];
  const p=playerRuntime(new Date(),()=>now,{read:()=>writeRuntimeCache({snapshot:e.snapshot(),checkpointWallMs:1}),
    write(s){written.push(s);if(written.length===1)return new Promise<void>(ok=>{release=ok;});}},false,"opening");
  try{
    for(let i=0;i<4;i++){now+=1000;p.tick(false);p.checkpoint();}
    assert.equal(written.length,1);
    release();await new Promise<void>(resolve=>setImmediate(resolve));
    assert.equal(written.length,2);
    assert.equal(readRuntimeCache(written.at(-1)!,true).snapshot.world.nowMs,p.observe().time);
    p.suspend();await p.settled();
    assert.equal(readRuntimeCache(written.at(-1)!,true).snapshot.world.nowMs,p.observe().time);
  }finally{p.close();}
});
