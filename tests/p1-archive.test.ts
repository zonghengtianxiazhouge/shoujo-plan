import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { townStart } from "../src/content/town/simulation.ts";
import { directPower } from "../src/divine/runtime.ts";
import { inspectTownPerson } from "../src/player/character-view.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { readArchive, readTimeline, visibleEntries } from "../src/storage/timeline.ts";
import { readManualRecord, readManualSave, readRuntimeCache } from "../src/storage/schemas.ts";

function memory(initial:string|null=null) {
  return {value:initial,read(){return this.value;},write(s:string){this.value=s;}};
}
const start=townStart.startMs;
const day=Math.floor(start/DAY_MS);
const runtime=(cache=memory(),endings=memory(),shelf=memory())=>
  playerRuntime(new Date(start),()=>0,cache,false,true,endings,()=>start,shelf);

test("按实际日期回看公开行动、对话、日记和神权，不把模型材料或人物私有事实抄进普通档案",async()=>{
  const town=officialTown(), e=town.start(19), session=bindMioSession(e,town);
  try {
    const reader=townChronicle(e,town.config.life);
    const opening=reader.between(start,e.nowMs);
    assert.ok(opening.some(x=>x.id==="life.action"));
    assert.doesNotMatch(JSON.stringify(opening),/流言|campus-crisis|立场|分组名单|motive|decision/);
    await session.say("我记得今天的晚霞。");
    await session.advance(DAY_MS);
    await session.say("password: fictitious-example-only");
    await session.advance(2*DAY_MS);
    directPower(e,"archive-gift",{operations:[{op:"resource",actor:"lead",key:"cny",delta:61}]});
    const before=e.snapshot(), observed=reader.between(start,e.nowMs), all=reader.between(start,e.nowMs,true);
    const kinds=new Set(observed.map(r=>r.id));
    for(const k of ["life.action","life.conversation","life.diary","life.intervention"])assert.ok(kinds.has(k),k);
    assert.ok(observed.some(r=>String(r.payload).includes("我记得今天的晚霞")));
    assert.ok(observed.some(r=>String(r.payload).includes("61元")));
    assert.ok(observed.some(r=>String(r.payload).includes("已略去")));
    assert.doesNotMatch(JSON.stringify(all),/fictitious-example-only|"frame"|"refs"|"operations"|"identity"/);
    assert.ok(all.some(r=>r.visibility==="transparent" && r.id==="life.change"));
    assert.ok(all.some(r=>r.visibility==="transparent" && r.id==="life.experience"));
    assert.deepEqual(visibleEntries(all,false),observed);
    const firstDay=reader.between(day*DAY_MS,(day+1)*DAY_MS-1);
    assert.ok(firstDay.some(r=>r.id==="life.diary"));assert.ok(firstDay.every(r=>Math.floor(r.atMs/DAY_MS)===day));
    assert.deepEqual(e.snapshot(),before);
  } finally {session.close();}
});

test("通透只读查看四位角色的当前状态、人格、双向关系、目标、真实候选、事态与证据",()=>{
  const town=officialTown(), e=town.start(19);
  e.advanceVirtual(DAY_MS);
  const before=e.snapshot();
  for (const id of ["lead","chinatsu","rina","shiori"]) {
    const result=inspectTownPerson(e,town.config.life,id)!;
    assert.ok(result.name && result.here);
    const group=(s:string)=>result.sections.find(g=>g.title===s)!.rows;
    for (const name of ["身体与心情","性格、兴趣与习惯","关系","她的目标","事态与阶段","近期经历与前因"])
      assert.ok(group(name).length,name);
    const decision=before.world.attributes["life.person."+id] as {decision:{candidates:unknown[]}};
    assert.equal(group("最近一次行动选择").length,1+decision.decision.candidates.length);
    assert.match(JSON.stringify(group("关系")),/信任.*依赖/);
    assert.match(JSON.stringify(group("事态与阶段")),/分组名单上的空位/);
  }
  assert.deepEqual(e.snapshot(),before);
  const w=runtime();try {
    assert.equal(w.transparent,false);assert.deepEqual(w.inspectorPeople(),[]);assert.equal(w.inspectPerson("rina"),null);
    w.setTransparent(true);assert.equal(w.inspectorPeople().length,4);assert.equal(w.inspectPerson("rina")?.name,"水野莉奈");
    w.setTransparent(false);assert.equal(w.inspectPerson("rina"),null);
  }finally{w.close();}
});

test("手动读档从来源处分支，旧日期、交流和导入的阅读副本保留，刷新缓存继续当前分支",async()=>{
  const cache=memory(),endings=memory(),shelf=memory();
  const w=runtime(cache,endings,shelf);
  try {
    const original=w.save(), parent=readManualRecord(original).timeline!;
    await w.interact(g=>g.say("这句话留在第一条时间线。"));
    await w.interact(g=>g.advance(DAY_MS));
    const old=w.timelines!.choices()[0]!;
    const publicFile=w.timelines!.file(old.key);
    w.setTransparent(true);
    const fullFile=w.timelines!.file(old.key);
    assert.ok(readTimeline(fullFile).entries.length>readTimeline(publicFile).entries.length);
    w.setTransparent(false);w.load(original);
    const choices=w.timelines!.choices();
    assert.equal(choices.length,2);
    assert.notEqual(choices[0]!.origin.id,parent.id);assert.equal(choices[0]!.origin.parent,parent.id);
    assert.equal(choices[0]!.origin.forkAt,start);assert.equal(choices[1]!.origin.id,parent.id);
    const before=w.save();
    assert.equal(w.timelines!.file(choices[1]!.key),publicFile);
    assert.equal(w.openArchiveFile(publicFile),choices[1]!.key);
    assert.ok(w.timelines!.day(choices[1]!.key,day).some(r=>String(r.payload).includes("第一条时间线")));
    assert.ok(!w.timelines!.day(choices[0]!.key,day).some(r=>String(r.payload).includes("第一条时间线")));
    assert.equal(w.save(),before);
    assert.throws(()=>w.load(fullFile));assert.throws(()=>w.openArchiveFile(original));
    assert.throws(()=>w.openArchiveFile(publicFile.replace('"version":1','"version":78')));
    assert.equal(w.save(),before);assert.equal(w.timelines!.choices().length,2);
    w.setTransparent(true);assert.equal(w.timelines!.file(choices[1]!.key),fullFile);
    assert.equal(readRuntimeCache(cache.value!).timeline?.id,choices[0]!.origin.id);
    assert.equal(readManualSave(before).world.nowMs,start);
    const resumed=runtime(cache,endings,shelf);
    try {
      assert.deepEqual(resumed.timelines!.choices(),choices);
      assert.equal(resumed.transparent,false);
      assert.equal(resumed.timelines!.file(choices[1]!.key),publicFile);
    } finally {resumed.close();}
  } finally {w.close();}
});

test("旧结局迁移保留原件与私密经历；普通模式隐藏、通透可读，坏档不会覆盖本机原件",()=>{
  const entries=[{atMs:start,kind:"note",id:"life.experience",payload:"只属于她的过去"},
    {atMs:start,kind:"note",id:"life.ending",payload:"GOOD END · 当时的记录"}];
  const raw=JSON.stringify({kind:"shoujo.history",version:1,data:{ruleset:"asakura-town.v1",endedAtMs:start,entries}});
  assert.equal(readArchive(raw).entries[0]!.visibility,"transparent");
  const endings=memory(JSON.stringify([raw])), badShelf=memory("broken original"),w=runtime(memory(),endings,badShelf);
  try {
    const data=w.save();
    assert.ok(!JSON.stringify(w.archives()).includes("只属于她的过去"));
    assert.ok(!w.archiveFile(w.archives()[0]!).includes("只属于她的过去"));
    w.setTransparent(true);assert.ok(w.archiveFile(w.archives()[0]!).includes("只属于她的过去"));
    assert.equal(w.openArchiveFile(raw),null);assert.equal(endings.value,JSON.stringify([raw]));
    const legacy=JSON.parse(data);delete legacy.data.timeline;legacy.version=1;
    w.load(JSON.stringify(legacy));assert.equal(w.timelines!.choices()[0]!.origin.parent,null);
    assert.equal(badShelf.value,"broken original");assert.match(w.archiveNotice,/原文件已保留/);
  } finally {w.close();}
});

test("每天在实际 22:10 结算处才产生四人的数值摘录；跨日、恢复和普通阅读都不会补造",()=>{
  const town=officialTown(),engine=town.start(19),life=town.config.life;
  const review=start+250*60_000;
  engine.advanceVirtual(review-start-1);
  const read=(show:boolean)=>townChronicle(engine,life).between(start,engine.nowMs,show).filter(e=>e.id==="life.portrait");
  assert.equal(read(true).length,0);
  engine.advanceVirtual(1);
  const four=read(true);
  assert.equal(four.length,4);assert.ok(four.every(r=>r.atMs===review && r.visibility==="transparent"));
  assert.match(JSON.stringify(four),/朝仓澪.*饱腹.*对神明的信任/);assert.equal(read(false).length,0);
  const restored=town.restore(engine.snapshot());restored.advanceVirtual(DAY_MS);
  const records=townChronicle(restored,life).between(start,restored.nowMs,true).filter(r=>r.id==="life.portrait");
  assert.equal(records.length,8);
  assert.deepEqual(records.slice(0,4),four);
  const legacy={...engine.snapshot(),journal:engine.snapshot().journal.filter(e=>e.id!=="town.daily-portraits")};
  const old=town.restore(legacy);assert.equal(townChronicle(old,life).between(start,old.nowMs,true).filter(e=>e.id==="life.portrait").length,0);
});

test("导出继承的日期可早于本条分支；读取不同日期的公开副本不改变时间，本机分支有上限",async()=>{
  const w=runtime();
  try {
    await w.interact(g=>g.advance(2*DAY_MS));
    const saved=w.save();
    w.load(saved);
    const current=w.timelines!.choices()[0]!, snap=w.save(), exported=w.timelines!.file(current.key,day);
    const record=readTimeline(exported);
    assert.ok(record.through<record.origin.forkAt!);
    const id=w.openArchiveFile(exported)!;
    assert.ok(w.timelines!.choices().some(c=>c.key===id && !c.live));assert.equal(w.save(),snap);
    for(let i=0;i<13;i++)w.load(saved);
    assert.equal(w.timelines!.choices().length,13);
    assert.match(w.archiveNotice,/轮换/);
  } finally {w.close();}
});
