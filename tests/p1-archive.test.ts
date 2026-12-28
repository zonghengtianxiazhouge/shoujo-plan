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
import { encodeArchive, encodeTimeline, readArchive, readTimeline, visibleEntries } from "../src/storage/timeline.ts";
import { readManualRecord, readManualSave, readRuntimeCache } from "../src/storage/schemas.ts";

function memory(initial:string|null=null) {
  return {value:initial,read(){return this.value;},write(s:string){this.value=s;}};
}
const start=townStart.startMs;
const day=Math.floor(start/DAY_MS);
const runtime=(cache=memory(),endings=memory(),shelf=memory())=>
  playerRuntime(new Date(start),()=>0,cache,false,true,endings,()=>start,shelf);

type Shelf=Parameters<typeof playerRuntime>[7];
test("切档前的 68 秒：时间线写入、关闭握手、导出与重开分开验证",async t=>{
  for(const mode of ["saved","absent","corrupt","read-throw","write-throw","rejected"]){
    await t.test(mode,async()=>{
      let now=0,writes=0;
      const cache=memory(),source=memory(mode==="corrupt"?"broken original":null);
      const shelf:Shelf=mode==="absent"?undefined:{
        read(){if(mode==="read-throw")throw Error("read");return source.read();},
        write(text){
          writes++;
          if(mode==="write-throw")throw Error("full");
          if(mode==="rejected")return Promise.reject(Error("blocked"));
          return Promise.resolve().then(()=>source.write(text));
        }};
      const open=()=>playerRuntime(new Date(start),()=>now,cache,false,true,memory(),()=>start+now,shelf);
      const w=open();
      try {
        const save=w.save(),book=w.timelines!,first=book.choices()[0]!;
        now+=68_000;w.tick(false);
        assert.equal(w.observe().time,first.through+68_000);
        w.load(save);
        const past=book.choices()[1]!;
        assert.equal(past.through,first.through+68_000);
        assert.equal(past.origin.id,first.origin.id);
        assert.equal(w.observe().time,first.through);
        w.suspend();
        if(mode==="saved"){
          await w.settled();assert.equal(book.choices()[1]!.unsaved,false);
        }else{
          await assert.rejects(w.settled(),/时间线尚未保存/);
          assert.match(w.cacheNotice,/导出/);
          assert.match(w.archiveNotice,/关闭后会丢失/);
          if(mode==="corrupt"||mode==="read-throw")assert.match(w.cacheNotice,/原文件已保留/);
          if(mode==="corrupt")assert.equal(source.value,"broken original");
          if(["absent","corrupt","read-throw"].includes(mode))assert.equal(writes,0);
          const original=book.file(past.key);
          assert.equal(await book.exportFile(past.key,undefined,async()=>false),false);
          await assert.rejects(book.exportFile(past.key,undefined,async()=>{throw Error("cancel");}));
          await assert.rejects(w.settled(),/时间线/);
          let exported="";
          assert.ok(await book.exportFile(past.key,undefined,async text=>{exported=text;return true;}));
          assert.equal(exported,original);
          assert.equal(readTimeline(exported).through,past.through);
          await w.settled();
          assert.equal(w.cacheNotice,"");
        }
        const reopened=open();
        try{
          assert.equal(reopened.timelines!.choices().length,mode==="saved"?2:1);
          assert.equal(reopened.timelines!.choices()[0]!.origin.id,book.choices()[0]!.origin.id);
          if(mode==="saved")assert.equal(reopened.timelines!.file(past.key),book.file(past.key));
        }finally{reopened.close();}
      }finally{w.close();}
    });
  }
});

test("同一坏架反复读档，导出半条或另一条都不能清除未保存提示",async()=>{
  const broken=memory("not JSON"),w=runtime(memory(),memory(),broken);
  try{
    const original=w.save(),book=w.timelines!;
    await w.interact(g=>g.advance(DAY_MS));
    w.load(original);w.load(original);
    const branches=book.choices().filter(x=>x.unsaved);
    assert.equal(branches.length,2);
    const longer=branches.find(x=>x.through>start)!,shorter=branches.find(x=>x!==longer)!;
    const accept=async()=>true;
    await book.exportFile(longer.key,day,accept);await book.exportFile(shorter.key,undefined,accept);
    assert.deepEqual(book.choices().filter(x=>x.unsaved),[longer]);
    w.suspend();await assert.rejects(w.settled(),/时间线/);
    await book.exportFile(longer.key,day+1,accept);
    await w.settled();
    assert.equal(broken.value,"not JSON");
  }finally{w.close();}
});

test("手动档继续产生新支线；只读副本无法冒充进度，公开导入不会冲掉原记录",async()=>{
  const cache=memory(),shelf=memory(),w=runtime(cache,memory(),shelf),book=w.timelines!;
  try{
    const original=w.save(),parent=readManualRecord(original).timeline!;
    const words="这一晚的话留在这里。";
    await w.interact(g=>g.advance(55*60_000));await w.interact(g=>g.say(words));
    await w.interact(g=>g.advance(DAY_MS));
    const shared=book.file(parent.id);
    w.setTransparent(true);const full=book.file(parent.id);w.setTransparent(false);
    assert.ok(readTimeline(full).entries.length>readTimeline(shared).entries.length);
    w.load(original);
    const choices=book.choices(),live=choices[0]!,prior=choices[1]!;
    assert.equal(choices.length,2);
    assert.notEqual(live.origin.id,parent.id);
    assert.deepEqual([live.origin.parent,live.origin.forkAt,prior.origin.id],[parent.id,start,parent.id]);
    const active=w.save();
    assert.equal(readManualSave(active).world.nowMs,start);
    assert.equal(readRuntimeCache(cache.value!).timeline?.id,live.origin.id);
    assert.equal(w.openArchiveFile(shared),prior.key);
    for(const branch of choices)
      assert.equal(book.day(branch.key,day).some(x=>String(x.payload).includes(words)),!branch.live);
    const invalid=JSON.stringify({...JSON.parse(shared),version:null});
    for(const misuse of [()=>w.openArchiveFile(original),()=>w.openArchiveFile(invalid),()=>w.load(full)]){
      assert.throws(misuse);assert.equal(w.save(),active);assert.deepEqual(book.choices(),choices);
    }
    w.setTransparent(true);assert.equal(book.file(prior.key),full);
    const resumed=runtime(cache,memory(),shelf);
    try{
      assert.equal(resumed.transparent,false);
      assert.deepEqual(resumed.timelines!.choices(),choices);
      assert.equal(resumed.timelines!.file(prior.key),shared);
    }finally{resumed.close();}
  }finally{w.close();}
});

test("看昨天的现场、手账和档案只凭当天凭据，跨天后不得重写",()=>{
  const town=officialTown(),e=town.start(19),reader=townChronicle(e,town.config.life),book=scrapbookReader(e);
  const tomorrow=(day+1)*DAY_MS,through=tomorrow-60_000;
  e.advanceVirtual(through-start);
  const previous=()=>({beats:publicBeats(e,start,through),archive:reader.between(start,through)});
  const dayOne=previous();book();
  e.advanceVirtual(2*DAY_MS);
  const snap=e.snapshot(),items=book().flatMap(leaf=>leaf.items),story=storyView(e);
  const beat=publicBeats(e,tomorrow,e.nowMs).find(b=>b.point&&story.facts.some(f=>f.id===b.point&&f.actors.includes("lead")));
  assert.ok(beat?.point);
  assert.equal(items.find(item=>item.id===beat.point)?.line,beat.line);
  assert.ok(reader.between(tomorrow,e.nowMs).some(r=>r.atMs===beat.at&&r.id==="life.experience"&&r.payload===beat.archive));
  const receipt=eventReceipts(story,e.nowMs,2);
  const note=e.historyBetween(beat.at,beat.at,new Set(["story.fact"])).find(row=>receipt(row)?.fact.id===beat.point);
  assert.ok(note);
  for(const altered of [{...note,atMs:note.atMs-1},{...note,payload:{id:beat.point,tag:"unrelated"}}])
    assert.equal(receipt(altered),undefined);
  assert.equal(eventReceipts(story,tomorrow-1,2)(note),undefined);
  assert.deepEqual(previous(),dayOne);
  assert.deepEqual(visibleEntries(reader.between(start,through,true),false),dayOne.archive);
  assert.deepEqual(e.snapshot(),snap);
});

test("排队到真正传达才入档；离线回话、日记、隐私内容与干预各归其位",async()=>{
  const town=officialTown(),e=town.start(19),session=bindMioSession(e,town),reader=townChronicle(e,town.config.life);
  const read=(full=false)=>reader.between(start,e.nowMs,full);
  const phrase="晚安。你还好吗？";
  try{
    assert.ok(read().some(row=>row.id==="life.action"));
    assert.doesNotMatch(JSON.stringify(read()),/流言|campus-crisis|立场|分组名单|motive|decision/);
    await session.say(phrase);
    assert.equal(read(true).some(r=>String(r.payload).includes(phrase)),false);
    await session.advance(55*60_000);
    await session.say("我记得今天的晚霞。");
    await session.advance(DAY_MS);await session.say("password: fictitious-example-only");
    await session.advance(2*DAY_MS);
    directPower(e,"pocket",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:61}]});
    const before=e.snapshot();
    const turn=Object.values(interactionView(e).turns).find(x=>x.input===phrase)!;
    const {scope,trustChange,moodChange}=turn.receipt!;
    assert.deepEqual([scope,trustChange,moodChange,turn.reply?.mode],["personal",0,0,"mock"]);
    assert.deepEqual(log(e).filter(item=>item.kind==="turn"||item.kind==="judge"),[]);
    const full=read(true),publicRows=read();
    assert.deepEqual(visibleEntries(full,false),publicRows);
    for(const id of ["life.action","life.conversation","life.diary","life.intervention"])
      assert.ok(publicRows.some(row=>row.id===id),id);
    for(const list of [full,publicRows]){
      assert.equal(list.find(x=>String(x.payload).includes(phrase))?.atMs,start+55*60_000);
      assert.ok(list.some(x=>String(x.payload).startsWith("澪（离线示例）说：")));
      assert.ok(!list.some(x=>String(x.payload).startsWith("澪对你的信任")));
      assert.doesNotMatch(JSON.stringify(list),/fictitious-example-only|"frame"|"refs"|"operations"|"identity"|学习积累|运动积累|阅读积累|依据：/);
    }
    for(const text of ["我记得今天的晚霞","61元","已略去","忧心悄悄，愠于群小 · 班里再次分组时"])
      assert.ok(publicRows.some(row=>String(row.payload).includes(text)),text);
    const privateRows=full.filter(x=>x.visibility==="transparent");
    for(const id of ["life.change","life.experience"])assert.ok(privateRows.some(x=>x.id===id));
    assert.match(JSON.stringify(privateRows),/洗澡|洗漱/);
    assert.doesNotMatch(JSON.stringify(publicRows.filter(x=>x.id==="life.action")),/洗澡|洗漱/);
    const first=reader.between(day*DAY_MS,(day+1)*DAY_MS-1);
    assert.ok(first.some(x=>x.id==="life.diary")&&first.every(x=>Math.floor(x.atMs/DAY_MS)===day));
    assert.deepEqual(e.snapshot(),before);
  }finally{session.close();}
});

test("人物和纸条读取同一时刻的余钱，不跨分支也不泄露决策评分",()=>{
  const town=officialTown(),e=town.start(19),life=town.config.life;
  e.advanceVirtual(DAY_MS);
  const snapshot=e.snapshot();
  for(const id of ["lead","chinatsu","rina","shiori"]){
    const person=inspectTownPerson(e,life,id)!;
    const section=(name:string)=>person.sections.find(x=>x.title===name)!.rows;
    assert.ok(person.name&&person.here&&Array.isArray(section("正在经历")));
    for(const label of ["身心状态","人格","人际关系","心愿","经历"])assert.ok(section(label).length,label);
    assert.doesNotMatch(JSON.stringify(person),/行动选择|分组名单上的空位|愠于群小|积累|按生活条件结算|个不同的日子|得分|前因/);
    assert.doesNotMatch(JSON.stringify(section("人际关系")),/对你的信任|依赖值/);
    if(id==="rina")assert.match(JSON.stringify(section("人际关系")),/水野莉奈对澪 .*澪对水野莉奈/);
    const state=snapshot.world.attributes["life.person."+id] as {decision:{candidates:unknown[]}};
    assert.equal(inspectTownPersonDebug(e,life,id)!.rows.length,state.decision.candidates.length+1);
  }
  assert.deepEqual(e.snapshot(),snapshot);
  e.advanceVirtual(2*DAY_MS);
  const fork=town.restore(e.snapshot());
  function cash(engine:typeof e){
    const items=inspectTownPerson(engine,life,"lead")!.sections.find(s=>s.title==="物品")!.rows;
    const value=Number(items.find(r=>r.label==="现金（元）")!.value);
    assert.equal(narratorNote(engine,life).rows.find(r=>r.label==="兜里余钱")!.value,value+" 元");
    return value;
  }
  const before=cash(e);
  directPower(e,"bonus",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:61}]});
  assert.deepEqual([e.nowMs,cash(e),cash(fork)],[fork.nowMs,before+61,before]);
});

test("四个正式危机才有诗题，普通事件按原名记载",()=>{
  const base=storyView(officialTown().start(19)).facts.find(f=>f.tag==="exclusion-history")!;
  const verses=[
    ["campus-incident","campus-crisis","忧心悄悄，愠于群小","《诗经·邶风·柏舟》"],
    ["lunch-apart","friendship-crisis","同来望月人何处","赵嘏《江楼感旧》"],
    ["school-lag","study-crisis","欲渡黄河冰塞川","李白《行路难·其一》"],
    ["budget-tight","money-crisis","留得一钱看","杜甫《空囊》"],
  ] as const;
  for(const [tag,id,title,source] of verses){
    assert.deepEqual([archiveFactTitle({...base,tag},"现场事实"),crisisPoems[id].source],[title+" · 现场事实",source]);
  }
  assert.equal(archiveFactTitle({...base,tag:"scheduled-event"}),undefined);
  assert.equal(archiveFactTitle({...base,tag:"book-gift"}),"同学把一本小说送给了澪");
});

test("只读结局必须包含结局证据，个人经历只在通透模式展示和导出",()=>{
  const entries=[
    {atMs:start,kind:"note",id:"life.experience",visibility:"transparent",payload:"只属于她的过去"},
    {atMs:start,kind:"note",id:"life.ending",payload:"GOOD END · 当时的记录"}] as const;
  const file=encodeArchive({ruleset:"asakura-town.v1",endedAtMs:start,entries});
  const invalid=JSON.parse(file);
  invalid.data.entries.pop();
  assert.throws(()=>readArchive(JSON.stringify(invalid)),/缺少结局/);
  assert.equal(readArchive(file).entries[0]?.visibility,"transparent");
  const endings=memory(JSON.stringify([file])),w=runtime(memory(),endings);
  try{
    assert.equal(w.transparent,false);
    for(const reveal of [false,true,false]){
      w.setTransparent(reveal);
      assert.equal(w.inspectorPeople().length,reveal?4:0);
      assert.equal(w.inspectPerson("rina")?.name,reveal?"水野莉奈":undefined);
      for(const body of [JSON.stringify(w.archives()),w.archiveFile(w.archives()[0]!)])
        assert.equal(body.includes("只属于她的过去"),reveal);
    }
    assert.equal(w.openArchiveFile(file),null);
    assert.equal(endings.value,JSON.stringify([file]));
  }finally{w.close();}
});

test("22:10 四人摘录与隔日双向比较都需要真实记录；无上日凭据不得推算",()=>{
  const town=officialTown(),e=town.start(19),life=town.config.life;
  const review=start+250*60_000;
  const portraits=(run:typeof e,full=true)=>townChronicle(run,life).between(start,run.nowMs,full).filter(x=>x.id==="life.portrait");
  e.advanceVirtual(review-start-1);assert.deepEqual(portraits(e),[]);
  e.advanceVirtual(1);const first=portraits(e);
  assert.equal(first.length,4);assert.ok(first.every(x=>x.atMs===review&&x.visibility==="transparent"));
  assert.match(JSON.stringify(first),/朝仓澪.*饱腹.*长期心境.*对他人的关系/);
  assert.deepEqual(portraits(e,false),[]);
  const withoutFirst=()=>{const snap=e.snapshot();return town.restore({...snap,journal:snap.journal.filter(x=>x.id!==portraitNote||x.atMs!==review)});};
  assert.deepEqual(portraits(withoutFirst()),[]);
  const next=town.restore(e.snapshot());next.advanceVirtual(DAY_MS);
  assert.equal(portraits(next).length,8);assert.deepEqual(portraits(next).slice(0,4),first);
  e.advanceVirtual(start+2*DAY_MS-e.nowMs);
  const snap=e.snapshot(),[a,b]=e.historyBetween(start,e.nowMs,new Set([portraitNote]));
  assert.ok(a&&b);
  const relation=(p:DailyPortraits)=>Math.round(p.people.lead!.relations.rina!*10);
  const delta=(relation(b.payload as DailyPortraits)-relation(a.payload as DailyPortraits))/10;
  assert.ok(delta<0);
  const date=Math.floor(b.atMs/DAY_MS)*DAY_MS;
  const changes=(run:typeof e,from:number,full=true)=>townChronicle(run,life).between(from,run.nowMs,full)
    .filter(x=>x.id==="life.change"&&String(x.payload).includes("与前次记录相比"));
  for(const from of [start,date]){
    const rows=changes(e,from);
    assert.ok(rows.some(x=>x.atMs===b.atMs&&x.visibility==="transparent"&&x.payload==="澪对水野莉奈的关系"+delta+"（与前次记录相比）"));
    assert.ok(rows.some(x=>String(x.payload).startsWith("水野莉奈对澪的关系")));
  }
  assert.deepEqual(changes(e,date,false),[]);assert.deepEqual(changes(withoutFirst(),date),[]);
  assert.deepEqual(e.snapshot(),snap);
});

test("日导出可以早于分支起点，本机只轮换已保存历史",async()=>{
  const w=runtime(),book=w.timelines!;
  try{
    await w.interact(g=>g.advance(2*DAY_MS));
    const save=w.save();w.load(save);
    const snap=w.save(),file=book.file(book.choices()[0]!.key,day),entry=readTimeline(file);
    assert.ok(entry.through<entry.origin.forkAt!);
    const key=w.openArchiveFile(file);
    assert.ok(book.choices().some(x=>!x.live&&x.key===key));assert.equal(w.save(),snap);
    for(let n=0;n<13;n++)w.load(save);
    assert.equal(book.choices().length,13);
    assert.ok(book.choices().every(x=>!x.unsaved));
    assert.match(w.archiveNotice,/轮换/);
  }finally{w.close();}
});

test("单条可读、集合转义超限：保留原架，长记录仍可单独下载",async()=>{
  const town=officialTown(),e=town.start(19,"aoniwa-opening"),store=memory();
  const open=()=>timelineBook(e,()=>town.config.life,()=>true,undefined,store);
  const book=open();
  const importDiary=(digit:string,payload:string,count:number)=>book.importTimeline(readTimeline(encodeTimeline({
    origin:{id:"life-"+digit.repeat(32),forkAt:null,parent:null},from:0,through:e.nowMs,
    entries:Array.from({length:count},(_,atMs)=>({kind:"note",id:"life.diary",atMs,payload}))})));
  const small=importDiary("1","放学了",1),original=store.value;
  const large=importDiary("2",'她想了想，"嗯"。'.repeat(100),5300);
  assert.match(book.notice,/下载/);assert.equal(store.value,original);
  assert.equal(open().choices()[1]?.key,small);
  assert.ok(await book.exportFile(large,undefined,async data=>readTimeline(data).entries.length===5300));
  assert.equal(book.warning,"");
});
