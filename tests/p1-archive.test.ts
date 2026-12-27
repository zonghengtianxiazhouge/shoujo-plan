import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { portraitNote, type DailyPortraits } from "../src/content/town/portraits.ts";
import { interactionView } from "../src/interaction/state.ts";
import { log } from "../src/interaction/mind/types.ts";
import { townStart } from "../src/content/town/simulation.ts";
import { directPower } from "../src/divine/runtime.ts";
import { inspectTownPerson, inspectTownPersonDebug } from "../src/player/character-view.ts";
import { narratorNote } from "../src/player/narrator.ts";
import { publicBeats } from "../src/player/town-moments.ts";
import { scrapbookReader } from "../src/player/scrapbook.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { archiveFactTitle, crisisPoems,eventReceipts } from "../src/player/town-evidence.ts";
import { storyView } from "../src/story/runtime.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { timelineBook } from "../src/player/timeline-book.ts";
import { encodeTimeline,readArchive, readTimeline, visibleEntries } from "../src/storage/timeline.ts";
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
    // At 18:00 she is busy. The queue is not yet part of their shared history.
    await session.say("先排队的话");
    assert.ok(!reader.between(start,e.nowMs,true).some(r=>String(r.payload).includes("先排队的话")));
    await session.advance(55*60000);
    await session.say("我记得今天的晚霞。");
    await session.advance(DAY_MS);
    await session.say("password: fictitious-example-only");
    await session.advance(2*DAY_MS);
    directPower(e,"archive-gift",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:61}]});
    const before=e.snapshot(), observed=reader.between(start,e.nowMs), all=reader.between(start,e.nowMs,true);
    const kinds=new Set(observed.map(r=>r.id));
    for(const k of ["life.action","life.conversation","life.diary","life.intervention"])assert.ok(kinds.has(k),k);
    assert.equal(all.find(r=>String(r.payload).includes("先排队的话"))?.atMs,start+55*60000);
    assert.ok(observed.some(r=>String(r.payload).includes("我记得今天的晚霞")));
    assert.ok(observed.some(r=>String(r.payload).includes("61元")));
    assert.ok(observed.some(r=>String(r.payload).includes("已略去")));
    assert.doesNotMatch(JSON.stringify(all),/fictitious-example-only|"frame"|"refs"|"operations"|"identity"/);
    assert.ok(all.some(r=>r.visibility==="transparent" && r.id==="life.change"));
    assert.ok(all.some(r=>r.visibility==="transparent" && r.id==="life.experience"));
    assert.ok(all.some(r=>r.visibility==="transparent" && /洗澡|洗漱/.test(String(r.payload))));
    assert.ok(!observed.some(r=>r.id==="life.action" && /洗澡|洗漱/.test(String(r.payload))));
    assert.doesNotMatch(JSON.stringify(all),/学习积累|运动积累|阅读积累|依据：/);
    assert.ok(observed.some(r=>r.id==="life.experience" && String(r.payload).startsWith("忧心悄悄，愠于群小 · 班里再次分组时")));
    assert.deepEqual(visibleEntries(all,false),observed);
    const firstDay=reader.between(day*DAY_MS,(day+1)*DAY_MS-1);
    assert.ok(firstDay.some(r=>r.id==="life.diary"));assert.ok(firstDay.every(r=>Math.floor(r.atMs/DAY_MS)===day));
    assert.deepEqual(e.snapshot(),before);
  } finally {session.close();}
});

test("手账、现场与普通档案核对同一条回执，日后读回不把未来内容借给昨天",()=>{
  const town=officialTown(),e=town.start(19),reader=townChronicle(e,town.config.life),book=scrapbookReader(e);
  const midnight=(day+1)*DAY_MS;
  const through=midnight-60_000; // The midnight diary deliberately belongs to the last ms of its day.
  e.advanceVirtual(through-e.nowMs);
  const yesterday=publicBeats(e,start,e.nowMs),archive=reader.between(start,e.nowMs);
  book();
  e.advanceVirtual(2*DAY_MS);
  const snapshot=e.snapshot(),items=book().flatMap(leaf=>leaf.items);
  const beats=publicBeats(e,midnight,e.nowMs),rows=reader.between(midnight,e.nowMs);
  const story=storyView(e);
  const beat=beats.find(b=>b.point&&story.facts.some(f=>f.id===b.point&&f.actors.includes("lead")));
  assert.ok(beat?.point);
  assert.equal(items.find(i=>i.id===beat.point)?.line,beat.line);
  assert.ok(rows.some(r=>r.id==="life.experience"&&r.atMs===beat.at&&r.payload===beat.archive));
  const match=eventReceipts(story,e.nowMs,2);
  const note=e.historyBetween(beat.at,beat.at,new Set(["story.fact"])).find(entry=>match(entry)?.fact.id===beat.point);
  assert.ok(note);
  assert.equal(match({...note,atMs:note.atMs-1}),undefined);
  assert.equal(match({...note,payload:{id:beat.point,tag:"unrelated"}}),undefined);
  assert.equal(eventReceipts(story,midnight-1,2)(note),undefined);
  assert.deepEqual(publicBeats(e,start,through),yesterday);
  const all=reader.between(start,through,true);
  assert.deepEqual(visibleEntries(all,false),archive);
  assert.deepEqual(reader.between(start,through),archive);
  assert.deepEqual(e.snapshot(),snapshot);
});

test("同刻赠予后纸条与人物页显示同一余额；读回另一分支不借用该读数",()=>{
  const town=officialTown(),e=town.start(19),life=town.config.life;
  e.advanceVirtual(3*DAY_MS);
  const copy=town.restore(e.snapshot());
  const balance=(world:typeof e)=>{
    const rows=inspectTownPerson(world,life,"lead")!.sections.find(s=>s.title==="物品")!.rows;
    const value=Number(rows.find(r=>r.label==="现金（元）")!.value);
    assert.equal(narratorNote(world,life).rows.find(r=>r.label==="兜里余钱")!.value,value+" 元");
    return value;
  };
  const before=balance(e);
  directPower(e,"same-instant",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:61}]});
  assert.equal(e.nowMs,copy.nowMs);
  assert.equal(balance(e),before+61);
  assert.equal(balance(copy),before);
});

test("全知视角只展示已有事实；行动评分仍可在独立诊断查看",()=>{
  const town=officialTown(), e=town.start(19);
  e.advanceVirtual(DAY_MS);
  const before=e.snapshot();
  for (const id of ["lead","chinatsu","rina","shiori"]) {
    const result=inspectTownPerson(e,town.config.life,id)!;
    assert.ok(result.name && result.here);
    const group=(s:string)=>result.sections.find(g=>g.title===s)!.rows;
    for (const name of ["身心状态","人格","人际关系","心愿","经历"]) assert.ok(group(name).length,name);
    assert.ok(Array.isArray(group("正在经历")));
    assert.doesNotMatch(JSON.stringify(result),/行动选择|分组名单上的空位|愠于群小|积累|按生活条件结算|个不同的日子|得分|前因/);
    const decision=before.world.attributes["life.person."+id] as {decision:{candidates:unknown[]}};
    assert.equal(inspectTownPersonDebug(e,town.config.life,id)!.rows.length,1+decision.decision.candidates.length);
    assert.doesNotMatch(JSON.stringify(group("人际关系")),/对你的信任|依赖值/);
    if(id==="rina") assert.match(JSON.stringify(group("人际关系")),/水野莉奈对澪 .*澪对水野莉奈/);
  }
  assert.deepEqual(e.snapshot(),before);
  const w=runtime();try {
    assert.equal(w.transparent,false);assert.deepEqual(w.inspectorPeople(),[]);assert.equal(w.inspectPerson("rina"),null);
    w.setTransparent(true);assert.equal(w.inspectorPeople().length,4);assert.equal(w.inspectPerson("rina")?.name,"水野莉奈");
    w.setTransparent(false);assert.equal(w.inspectPerson("rina"),null);
  }finally{w.close();}
});

test("四个诗题仅映射已经发生的对应事实；出处有案可查",()=>{
  const e=officialTown().start(19);
  const baseline=storyView(e).facts.find(f=>f.tag==="exclusion-history")!;
  for (const [tag,id,title,source] of [
    ["campus-incident","campus-crisis","忧心悄悄，愠于群小","《诗经·邶风·柏舟》"],
    ["lunch-apart","friendship-crisis","同来望月人何处","赵嘏《江楼感旧》"],
    ["school-lag","study-crisis","欲渡黄河冰塞川","李白《行路难·其一》"],
    ["budget-tight","money-crisis","留得一钱看","杜甫《空囊》"],
  ] as const) {
    assert.equal(archiveFactTitle({...baseline,tag},"实际经过"),title+" · 实际经过");
    assert.equal(crisisPoems[id].source,source);
  }
  assert.equal(archiveFactTitle({...baseline,tag:"scheduled-event"}),undefined);
  assert.equal(archiveFactTitle({...baseline,tag:"book-gift"}),"同学把一本小说送给了澪");
});

test("手动读档从来源处分支，旧日期、交流和导入的阅读副本保留，刷新缓存继续当前分支",async()=>{
  const cache=memory(),endings=memory(),shelf=memory();
  const w=runtime(cache,endings,shelf);
  try {
    const original=w.save(), parent=readManualRecord(original).timeline!;
    await w.interact(g=>g.advance(55*60000)); // The branch needs a heard line, not a queued one.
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

test("拒绝旧版结局；当前结局保留私密经历；普通模式隐藏、通透可读，坏档不会覆盖本机原件",()=>{
  const entries=[{atMs:start,kind:"note",id:"life.experience",visibility:"transparent",payload:"只属于她的过去"},
    {atMs:start,kind:"note",id:"life.ending",payload:"GOOD END · 当时的记录"}];
  const raw=JSON.stringify({kind:"shoujo.history",version:2,data:{ruleset:"asakura-town.v1",endedAtMs:start,entries}});
  assert.throws(()=>readArchive(raw.replace('"version":2','"version":1')),/旧版本/);
  assert.equal(readArchive(raw).entries[0]!.visibility,"transparent");
  const endings=memory(JSON.stringify([raw])), badShelf=memory("broken original"),w=runtime(memory(),endings,badShelf);
  try {
    const data=w.save();
    assert.ok(!JSON.stringify(w.archives()).includes("只属于她的过去"));
    assert.ok(!w.archiveFile(w.archives()[0]!).includes("只属于她的过去"));
    w.setTransparent(true);assert.ok(w.archiveFile(w.archives()[0]!).includes("只属于她的过去"));
    assert.equal(w.openArchiveFile(raw),null);assert.equal(endings.value,JSON.stringify([raw]));
    w.load(data);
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
  assert.match(JSON.stringify(four),/朝仓澪.*饱腹.*长期心境.*对他人的关系/);assert.equal(read(false).length,0);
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


test("离线来话有回执但不产生人物判断，普通和全知档案均标明示例且不编造信任变化",async()=>{
  const town=officialTown(),e=town.start(19),session=bindMioSession(e,town);
  try {
    await session.say("晚安。你还好吗？");
    await session.advance(2*60*60_000); // Let the narrow reply window settle before jumping to later portraits.
    await session.advance(2*DAY_MS);
    const turn=Object.values(interactionView(e).turns).find(t=>t.input==="晚安。你还好吗？")!;
    const receipt=turn.receipt!;
    assert.equal(receipt.scope,"personal");
    assert.equal(receipt.trustChange,0);
    assert.equal(receipt.moodChange,0);
    assert.equal(turn.reply?.mode,"mock");
    assert.deepEqual(log(e).filter(entry=>entry.kind==="turn"||entry.kind==="judge"),[]);
    const archive=townChronicle(e,town.config.life);
    for(const all of [false,true]){
      const rows=archive.between(start,e.nowMs,all);
      assert.deepEqual(rows.filter(row=>row.id==="life.change"&&String(row.payload).startsWith("澪对你的信任")),[]);
      assert.deepEqual(rows.filter(row=>row.id==="life.conversation").map(row=>row.payload),[
        "你说："+turn.input,"澪（离线示例）说：这句我没接上。你换个说法？",
      ]);
    }
  }finally{session.close();}
});

test("双向人际关系以两份真实人物记录比较；单日和总档一致，且不补造缺失的前一天",()=>{
  const town=officialTown(),e=town.start(19);
  e.advanceVirtual(2*DAY_MS);
  const notes=e.historyBetween(start,e.nowMs,new Set([portraitNote]));
  const [before,after]=notes;
  assert.ok(before&&after);
  const old=before.payload as DailyPortraits,latest=after.payload as DailyPortraits;
  const delta=(Math.round(latest.people.lead!.relations.rina!*10)-Math.round(old.people.lead!.relations.rina!*10))/10;
  assert.ok(delta<0);
  const read=townChronicle(e,town.config.life);
  const expected={atMs:after.atMs,kind:"note",id:"life.change",visibility:"transparent",
    payload:"澪对水野莉奈的关系"+delta+"（与前次记录相比）"};
  const select=(entries:ReturnType<typeof read.between>)=>entries.filter(row=>row.id==="life.change"&&String(row.payload).includes("与前次记录相比"));
  assert.ok(select(read.between(start,e.nowMs,true)).some(row=>row.payload===expected.payload));
  const dateStart=Math.floor(after.atMs/DAY_MS)*DAY_MS,thatDay=select(read.between(dateStart,e.nowMs,true));
  assert.ok(thatDay.some(row=>row.payload===expected.payload&&row.atMs===expected.atMs&&row.visibility===expected.visibility));
  assert.ok(thatDay.some(row=>String(row.payload).startsWith("水野莉奈对澪的关系")));
  assert.deepEqual(select(read.between(dateStart,e.nowMs,false)),[]);
  const checkpoint=e.snapshot();
  const priorMissing=town.restore({...checkpoint,journal:checkpoint.journal.filter(note=>note.id!==portraitNote||note.atMs!==before.atMs)});
  assert.deepEqual(select(townChronicle(priorMissing,town.config.life).between(dateStart,e.nowMs,true)),[]);
  assert.deepEqual(e.snapshot(),checkpoint);
});

test("导入可单独阅读但二次转义超限的时间线，不挤掉原件或写坏集合",()=>{
  const t=officialTown(),e=t.start(19,"aoniwa-opening"),store=memory();
  const make=()=>timelineBook(e,()=>t.config.life,()=>true,undefined,store);
  const b=make();
  const line=(digit:string,payload:string,n:number)=>readTimeline(encodeTimeline({
    origin:{id:"life-"+digit.repeat(32),forkAt:null,parent:null},from:0,through:e.nowMs,
    entries:Array.from({length:n},(_,atMs)=>({id:"life.diary",atMs,kind:"note",payload}))}));
  const first=b.importTimeline(line("1","放学了",1)),original=store.value;
  const big=b.importTimeline(line("2",'她想了想，"嗯"。'.repeat(100),5300));
  assert.match(b.notice,/下载/);assert.equal(store.value,original);
  assert.equal(readTimeline(b.file(big)).entries.length,5300);
  assert.equal(make().choices()[1]?.key,first);
});
