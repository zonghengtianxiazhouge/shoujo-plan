import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import type { SimulationEngine } from "../src/core/engine.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { supportActions, type Support } from "../src/content/town/interventions.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { at,latestTurn,moment,playUntil,suggestion,town } from "../tests/fixtures/lived-stories.ts";
import { diaryPapers,publicBeats } from "../src/player/town-moments.ts";
import { promises,scrapbookReader } from "../src/player/scrapbook.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { bookmarkPages } from "../tests/fixtures/bookmark.ts";
import { aftertalkFixture } from "../tests/fixtures/aftertalk.ts";

const target="dist/lived-stories";
await mkdir(target,{recursive:true});
async function save(e:SimulationEngine,name:string) {
  const preview=town.restore(e.snapshot());
  preview.setPaused(true);
  preview.setRate("online",120);
  const content=writeManualSave(preview.snapshot());
  assert.equal(town.restore(readManualSave(content)).nowMs,e.nowMs);
  await writeFile(target+"/"+name+".json",content);
  console.log(name,new Date(e.nowMs).toISOString(),Buffer.byteLength(content));
}
{
  const {e,s,until}=await playUntil("sheet");
  await save(e,"01 没写完的分工表");
  await until(at(16,16,32));
  assert.ok(moment(e,"sheet-left"));
  await s.say("她怎么走了？");
  const recheck=town.restore(e.snapshot());
  await s.say(suggestion);
  await until(at(17,8,15));
  assert.ok(moment(e,"sheet-own")&&!moment(e,"sheet-shown"));
  await save(e,"02 留空的那一栏（次日示例）");
  await until(at(17,8,21));assert.ok(moment(e,"sheet-shown"));
  await until(at(17,11,55));assert.ok(!moment(e,"sheet-return"));
  await save(e,"11 莉奈的空栏（午间）");
  await until(at(17,12,10));assert.ok(moment(e,"sheet-return"));
  s.close();

  const later=bindMioSession(recheck,town);
  await later.say("找个时间再约莉奈一起核对分工吧。");
  await later.advance(at(18,16,25)-recheck.nowMs);
  assert.ok(moment(recheck,"episode-recheck")&&!moment(recheck,"work-split-signed"));
  await save(recheck,"06 再约莉奈的放学后（另一种选择）");
  await later.advance(20*60000);assert.ok(moment(recheck,"work-split-signed"));
  await later.say("莉奈那栏写的什么？");
  const written=town.restore(recheck.snapshot()),book=bindMioSession(written,town);
  await book.say("给下次留张便签，写上「下回照着它来」吧。",moment(written,"work-split-signed")!.id);
  await book.say("有进展再跟我说吧。");
  await book.advance(at(21,16,1)-written.nowMs);
  await book.say("表用上了吗？",moment(written,"pact-in-class")!.id);
  assert.match(latestTurn(written).reply!.text,/图表不用我画了/);
  assert.deepEqual(diaryPapers(written,at(21,0)),["both",{yourWords:"下回照着它来",myLine:"摊开表。先看自己那一栏就好。"}]);
  await save(written,"20 周一的手账（两个人的笔迹）");
  book.close();
  await later.say("有进展再跟我说吧。");
  await later.advance(at(21,15,52)-recheck.nowMs);
  assert.ok(!moment(recheck,"pact-in-class"));
  await save(recheck,"18 又翻到了分工表（周一）");
  await later.advance(12*60000);assert.ok(moment(recheck,"pact-in-class"));
  later.close();
}
{
  const {e,s,until}=await playUntil("book");
  await save(e,"03 书店里的那本小说");
  await until(at(7,18,39));assert.ok(moment(e,"book-bought"));
  await s.say("夹张书签，下次和我讲讲。");
  assert.ok(moment(e,"episode-bookmark")&&!moment(e,"book-marked"));
  await until(at(7,20,25));assert.ok(moment(e,"book-marked"));
  await save(e,"21 书签上的谜面");
  s.close();
}
{
  const {e,s,until}=await playUntil("lunch");
  await save(e,"04 午饭时空着的座位");
  await until(at(16,13,12));assert.ok(moment(e,"lunch-apart"));
  await s.say("要不要约千夏一起吃午饭？");
  await until(at(17,12,51));
  assert.ok(moment(e,"lunch-agreed")&&!moment(e,"lunch-sat"));
  await save(e,"05 重新坐在一起的午餐（次日示例）");
  await until(at(17,13,10));assert.ok(moment(e,"lunch-sat"));
  await until(at(17,15,55));assert.ok(!moment(e,"lunch-return"));
  await save(e,"12 千夏放学时（午餐之后）");
  await until(at(17,16,10));assert.ok(moment(e,"lunch-return"));
  s.close();
}
{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  const until=(to:number)=>s.advance(to-e.nowMs);
  await until(at(7,17,30));assert.ok(!moment(e,"study-outline"));
  await save(e,"07 作业本上那个圈");
  await until(at(7,17,40));assert.ok(moment(e,"study-outline"));
  await s.say("那道题怎么了？");
  await s.say("给下次留张便签，写上「别急着翻答案」吧。");
  await s.say("明天带着那道题去问老师吧。");
  assert.ok(moment(e,"episode-memo")&&moment(e,"episode-tutor"));
  await until(at(8,16,58));assert.ok(!moment(e,"study-help"));
  await save(e,"08 便签的第二行（答疑快结束了）");
  await until(at(8,17,10));assert.ok(moment(e,"study-help"));
  await until(at(8,18,20));assert.ok(!moment(e,"study-retried"));
  await save(e,"09 她自己想的办法（傍晚）");
  await until(at(8,18,30));assert.ok(moment(e,"study-retried"));
  s.close();
}
{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(7,18,20)-e.nowMs);
  assert.ok(moment(e,"book-window")&&!moment(e,"book-bought"));
  await save(e,"10 还没进书店（买书之前）");
  s.close();
}
{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  const until=(to:number)=>s.advance(to-e.nowMs);
  await until(at(6,20,48));
  await s.say("刚才在画画呀？");
  await s.say("明天给画画留点时间吧。");
  await s.say("几点画画？");
  await s.say("给下次留张便签，写上「画今天想记住的东西」吧。");
  await s.say("下次画了再告诉我吧。");
  await until(at(7,15,53));
  assert.ok(moment(e,"episode-time")&&!moment(e,"happening-changed-sketch"));
  await save(e,"13 留给速写的时间");
  await until(at(7,16,5));assert.ok(moment(e,"happening-changed-sketch"));
  await s.say("画画改到几点了？");
  await until(at(7,16,45));assert.ok(moment(e,"happening-done-sketch"));
  s.close();
}
{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  const until=(to:number)=>s.advance(to-e.nowMs);
  await until(at(10,7,20));
  assert.ok(moment(e,"happening-later-read"));
  await save(e,"14 想不想和诗织换笔记");
  {
    const friday=town.restore(e.snapshot()),chat=bindMioSession(friday,town);
    await chat.say("要不周五上午九点约诗织交换读书笔记吧。");
    assert.equal(latestTurn(friday).reply?.takeIdea,false);
    assert.ok(!moment(friday,"episode-exchange"));
    await save(friday,"41 那就换个时间");
    await chat.say("那下午四点四十呢？");
    assert.ok(moment(friday,"episode-exchange"));
    await chat.say("你们约的几点？");
    await chat.advance(at(11,17,5)-friday.nowMs);
    assert.equal(moment(friday,"shared-notes")?.at,at(11,17,2));
    await save(friday,"42 她们各挑了一段");
    chat.close();
  }
  await s.say("要不约诗织交换一下读书笔记吧。");
  assert.equal(latestTurn(e).receipt?.scene?.idea,"exchange");
  await s.say("你们约的几点？");
  await s.say("给下次留张便签，写上「一起挑一句」吧。");
  await s.say("有进展再跟我说吧。");
  await until(at(11,16,59));assert.ok(moment(e,"shared-notes"));
  await s.say("和诗织交换笔记了吗？");
  await until(at(12,14,6));
  await save(e,"15 这回是诗织先开口");
  await until(at(12,14,20));
  assert.ok(publicBeats(e,at(12,14),e.nowMs).some(b=>b.line.includes("诗织先")));
  await s.say("诗织又约你了吗？");
  await s.say("那下次约的几点？");
  await until(at(13,16,49));
  assert.ok(!moment(e,"peer-study-circle"));
  await save(e,"16 两本读书笔记（第二次见面）");
  await until(at(13,17,15));
  assert.ok(moment(e,"peer-study-circle"));
  await s.say("和诗织最近怎么样？");
  await s.say("给下次留张便签，写上「这回我先开口」吧。");
  await s.say("有进展再跟我说吧。");
  await until(at(17,22,3));assert.ok(!moment(e,"class-peer-held"));
  await save(e,"17 这几次分组（四个上学日后）");
  await until(at(18,7,20));
  assert.deepEqual(diaryPapers(e,at(17,0)),[{yourWords:"这回我先开口",myLine:"最近分组，我没有再落单。"}]);
  s.close();
}
{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(7,12,25)-e.nowMs);
  await s.say("食材买来了吗？");
  await s.say("给下次留张便签，写上「少切一点」吧。");
  await s.say("有进展再跟我说吧。");
  await s.advance(at(7,16,33)-e.nowMs);
  await save(e,"19 买过菜的下午");
  await s.advance(12*60000);
  assert.ok(publicBeats(e,at(7,16,33),e.nowMs).some(b=>b.tag==="happening-tried-cook"));
  s.close();
}
// Numbers 20–21 are the scrapbook's separate gallery entries.
for await(const page of bookmarkPages())await save(town.restore(page.snapshot),page.name);
await save(town.restore(await aftertalkFixture("beforeSecond")),"26 那一盒还是四块吗（结账前）");
await save(town.restore(await aftertalkFixture("heardPrice")),"27 又一张草莓牛奶的小票");

// Two different lives, just before the player can offer the same phone
// call. Only submit public wishes: an opportunity is not an agreement.
for(const [seed,name] of [[19,"28 想和家里说说吗"],[20261206,"29 同一晚，另一种生活"]] as const){
  const e=town.start(seed,true),s=bindMioSession(e,town);
  const request=(text:string)=>s.submit("player-"+e.historySize,text);
  const visits:Record<number,Support>={8:"lesson",9:"reading",10:"friend",14:"reading",17:"lesson",19:"friend",22:"teacher"};
  const offer=async(key:Support)=>assert.equal((await request(supportActions[key].label)).status,"registered");
  for(let day=1;day<=27;day++){
    await s.advance(DAY_MS);
    if(day===4)assert.equal((await request("给澪 205 元")).status,"applied");
    if(day===6){
      await offer("teacher");
      await save(e,name);
      await offer("family");
      if(seed===20261206){
        // Branch from the two real offers. Only her own decisions give
        // us something we can point to and ask to hear about.
        const branch=town.restore(e.snapshot()),p=mioPlayer(branch,town),read=scrapbookReader(branch);
        await p.advance(60000);
        const point=(what:string)=>read.opportunities().find(o=>o.title===what)!.steps[0]!.id;
        await p.say("电话打完告诉我一声。",point("给家里打电话"));
        await p.say("等你和班主任聊完了再告诉我。",point("去找班主任谈分组"));
        await p.advance(at(12,19,37)-branch.nowMs);
        assert.deepEqual(promises(read()).map(m=>m.ribbon.kind),["等回音","等回音"]);
        await save(branch,"37 等她打完电话");
        await p.advance(at(15,18)-branch.nowMs);
        assert.deepEqual(promises(read()).map(m=>m.ribbon.kind),["没能成行","有了下文"]);
        await save(branch,"38 说好的两件事");
        const missed=promises(read()).find(m=>m.ribbon.kind==="没能成行")!.ribbon.next!.id;
        await p.say("周四16:20再去找班主任谈谈吧。",missed);
        await p.advance(at(17,16,14)-branch.nowMs);
        const later=()=>read.opportunities().find(o=>o.title.includes("班主任"))!.retries![0]!.steps;
        assert.equal(later().length,1);
        await save(branch,"39 这回约在四点二十");
        await p.advance(at(17,17,20)-branch.nowMs);
        assert.equal(later().at(-1)!.at,at(17,16,44));
        assert.ok(moment(branch,"teacher-listened"));
        await save(branch,"40 再后来呢");
        p.close();
      }
    }
    if(day===7){
      if(seed===20261206){assert.ok(moment(e,"family-help"));break;}
      assert.ok(moment(e,"happening-passed-family-call")&&!moment(e,"family-help"));
    }
    const visit=visits[day];
    if(visit)await offer(visit);
    if(day===4||day===6||visit)await s.advance(0);
    if(day===21){
      assert.ok(!moment(e,"happening-tried-pudding"));
      await save(e,"30 便利店里还没结账");
    }
    if(day===22){
      assert.ok(moment(e,"happening-stopped-eat-pudding")&&moment(e,"happening-later-eat-pudding"));
      await save(e,"31 昨晚剩下的布丁");
    }
    if(day===27)await save(e,"32 元旦那天读的书");
  }
  s.close();
}

// A free choice, plus three points just before an actual use. The item
// arrives via the same player control as a manual gift, never a purchase.
{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(12,12,20)-e.nowMs);s.close();
  await save(e,"33 周六中午（送什么由你）");
  for(const [key,time,name] of [
    ["movie-ticket",at(12,15,12),"34 电影还没散场"],
    ["coffee",at(12,14,18),"35 刚才没喝完的那杯"],
    ["raw-fresh",at(14,14,1),"36 厨房里又忙起来了"],
  ] as const){
    const game=town.restore(e.snapshot()),player=mioPlayer(game,town);
    assert.ok(player.performPower({kind:"gift",key,quantity:1}).accepted);
    await player.advance(time-game.nowMs);
    await save(game,name);
    player.close();
  }
}
