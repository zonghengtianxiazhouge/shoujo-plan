import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { develops,experiences } from "../src/content/town/experiences.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { supportsIdea } from "../src/content/town/scene-conversation.ts";
import { aftertalkFixture } from "./fixtures/aftertalk.ts";
import { at,latestTurn,moment,playUntil,town } from "./fixtures/lived-stories.ts";

async function open(which:string){
  const e=town.restore(await aftertalkFixture(which)),s=bindMioSession(e,town);
  const ask=async(text:string,tag?:string)=>{
    await s.say(text,tag?moment(e,tag)!.id:undefined);
    const t=latestTurn(e);
    assert.equal(t.input,text);assert.ok(t.reply);
    return t.reply.text;
  };
  return {e,s,ask};
}

test("同一页两种纸：接心情，问她只能说知道的，再问另一栏不读玩家便签",async()=>{
  const {e,s,ask}=await open("monday");
  const monday=moment(e,"pact-in-class")!,friday=moment(e,"work-split-signed")!;
  const baseline=latestTurn(e).reply!.text;
  const reply=await ask("这回轻松点了吗？");
  assert.equal(latestTurn(e).receipt?.scene?.fact,monday.id);
  assert.notEqual(reply,baseline);assert.match(reply,/轻松/);
  assert.match(await ask("那她呢？"),/不知道她怎么想/);
  assert.match(await ask("那莉奈是不是也跟你一样松口气了？"),/不知道/);
  const hers=await ask("所以她写的啥来着");
  assert.match(hers,/画图表、排版/);assert.doesNotMatch(hers,/下回照着它来/);
  assert.match(await ask("便签上咱俩写的什么？"),/下回照着它来.*先看自己/);
  const after=await ask("诶 那后来上课真用上没","work-split-signed");
  assert.match(after,/课上/);
  assert.equal(latestTurn(e).pointedAt,friday.id);
  assert.equal(latestTurn(e).receipt?.scene?.fact,friday.id);
  const replay=town.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.equal(latestTurn(replay).reply!.text,after);
  const story=storyView(e),rows=experiences(story,e.nowMs);
  const next=(label:string)=>rows.find(r=>develops(rows.find(a=>a.label===label)!,r,story));
  // A new notice isn't the ending of an old exam; a tight budget is not
  // the sequel to buying soap. Both counterexamples occur in this run.
  assert.equal(next("exam-notice")?.phase,"stopped");
  const exam=rows.find(r=>r.label==="happening-stopped-school-exam")!;
  assert.ok(rows.some(r=>r.label==="exam-notice"&&r.fact.at>exam.fact.at));
  assert.notEqual(next(exam.label)?.label,"exam-notice");
  assert.ok(rows.some(r=>r.label==="budget-list-short"));
  assert.notEqual(next("happening-tried-restock-soap")?.label,"budget-list-short");
  s.close();
});

test("周五说好报信，周一上课刚用上就能当面追问，不必先复述一次分工表",async()=>{
  const {e,s,until}=await playUntil("sheet");
  await until(at(16,16,32));await s.say("她怎么走了？");
  await s.say("找个时间再约莉奈一起核对分工吧。");
  await until(at(18,16,45));await s.say("莉奈那栏写的什么？");
  await s.say("有进展再跟我说吧。");
  await until(at(21,15,52));assert.ok(!moment(e,"pact-in-class"));
  const back=town.restore(readManualSave(writeManualSave(e.snapshot()))),rs=bindMioSession(back,town);
  await rs.advance(at(21,16,4)-back.nowMs);
  await rs.say("这回轻松点了吗");
  assert.equal(latestTurn(back).receipt?.scene?.fact,moment(back,"pact-in-class")!.id);
  assert.match(latestTurn(back).reply!.text,/轻松/);
  await rs.say("那她呢");
  assert.match(latestTurn(back).reply!.text,/不知道她怎么想/);
  s.close();rs.close();
});

test("买菜的便签只续写一次，读档后从做饭那一刻追问要等真的吃完；普通重复不刷屏",async()=>{
  const {e,s,ask}=await open("supper");
  const rows=experiences(storyView(e),e.nowMs);
  const buy=rows.find(r=>r.action==="staples")!,cook=rows.filter(r=>r.action==="cook").at(-1)!;
  assert.equal(cook.fact.at,at(7,16,40));assert.deepEqual(cook.earlier,[buy.fact.id]);
  assert.ok(cook.promised&&cook.note);
  assert.match(await ask("你上回说有消息会告诉我的，怎么样啦？"),/开火.*少切一点/);
  assert.equal(latestTurn(e).receipt?.scene?.fact,cook.fact.id);
  assert.ok(!latestTurn(e).reply!.takeIdea);
  await s.say("那这顿吃完了吗？",cook.fact.id);
  assert.match(latestTurn(e).reply!.text,/还没吃完/);
  const replay=town.restore(readManualSave(writeManualSave(e.snapshot()))),rs=bindMioSession(replay,town);
  await rs.advance(at(7,17,5)-replay.nowMs);
  const later=experiences(storyView(replay),replay.nowMs);
  const used=later.filter(r=>r.action==="eat-home"&&r.fact.at>cook.fact.at);
  assert.equal(used.length,1);
  assert.equal(used[0]!.fact.at,at(7,16,57));assert.deepEqual(used[0]!.earlier,[cook.fact.id]);
  assert.equal(later.filter(r=>r.note?.id===cook.note!.id).length,1);
  assert.equal(later.filter(r=>r.promised===cook.promised).length,1);
  await rs.say("那这顿吃完了吗？",cook.fact.id);
  assert.match(latestTurn(replay).reply!.text,/我吃完了/);
  assert.equal(latestTurn(replay).receipt?.scene?.fact,cook.fact.id);
  await rs.say("那你吃完了吗？");
  assert.equal(latestTurn(replay).receipt?.scene?.fact,used[0]!.fact.id);
  town.restore(replay.snapshot());s.close();rs.close();
  const quiet=await open("groceries");
  await quiet.s.advance(at(7,17,5)-quiet.e.nowMs);
  assert.ok(!experiences(storyView(quiet.e),quiet.e.nowMs).some(r=>r.action==="eat-home"&&r.fact.at>buy.fact.at));
  quiet.s.close();
});

test("同一刻追问这顿吃完没有：不走时、换个说法、手动存读，都只按当时的进度回答",async()=>{
  const base=await open("groceries");
  await base.ask("给下次留张便签，写上「少切一点」吧。");
  await base.ask("有下文再跟我说吧。");
  for(const when of [at(7,16,41),at(7,17,5)]){
    await base.s.advance(when-base.e.nowMs);
    const rows=experiences(storyView(base.e),when),done=when>=at(7,16,57);
    const cook=rows.filter(r=>r.action==="cook").at(-1)!;
    const ate=rows.find(r=>r.action==="eat-home"&&r.earlier?.includes(cook.fact.id));
    assert.equal(cook.fact.at,at(7,16,40));
    assert.equal(ate?.fact.at,done?at(7,16,57):undefined);
    const check=(text:string)=>{
      assert.match(text,done?/吃完了/:/还没吃完/);
      assert.doesNotMatch(text,done?/正吃|没吃完|想问哪儿/:/已经吃完|吃完了自己|想问哪儿/);
    };
    const variants=["吃完了吗？","那这顿吃完了吗？","那你吃好了没呀？","还在吃吗？","你现在还在吃饭吗？","你吃过了吗？","吃饭了没？"];
    for(const reload of [false,true])for(const again of variants){
      let e=town.restore(base.e.snapshot()),s=bindMioSession(e,town);
      try{
        await s.say("中午买的菜后来呢");
        assert.equal(latestTurn(e).receipt?.scene?.fact,cook.fact.id);
        await s.say("吃完了吗？");
        const first=latestTurn(e);
        check(first.reply!.text);
        if(reload){
          s.close();e=town.restore(readManualSave(writeManualSave(e.snapshot())));s=bindMioSession(e,town);
        }
        await s.say(again);
        const second=latestTurn(e);
        assert.notEqual(second.id,first.id);
        assert.equal(second.at,when);assert.equal(first.at,when);assert.equal(e.nowMs,when);
        assert.equal(second.receipt?.scene?.fact,ate?.fact.id??cook.fact.id);
        check(second.reply!.text);
        assert.notEqual(second.reply!.text,first.reply!.text);
        await s.say("吃完了吗？");
        check(latestTurn(e).reply!.text);
        assert.equal(e.nowMs,when);
      }finally{s.close();}
    }
  }
  base.s.close();
});

test("没聊过买菜也能直接问眼前这顿，安静重复的进餐不另造剧情，过后不借用旧饭",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  for(const [when,reply] of [[at(7,16,41),/还没吃完/],[at(7,17,5),/吃完了自己做的饭/],[at(7,20,25),/哪一顿/]] as const){
    await s.advance(when-e.nowMs);
    await s.say("还在吃吗？");
    assert.match(latestTurn(e).reply!.text,reply);
    assert.equal(latestTurn(e).receipt?.scene,undefined);
  }
  s.close();
});

test("问的是谁、吃的什么：别人的进度和没见过的布丁都不拿这顿饭作答",async()=>{
  const {e,s,ask}=await open("supper");
  const cook=experiences(storyView(e),e.nowMs).filter(r=>r.action==="cook").at(-1)!;
  assert.match(await ask("还在吃吗？"),/还没吃完/);
  for(const words of ["她吃完了吗？","那她呢，吃完了吗？","莉奈还在吃么","千夏也吃完了？","诗织吃饭了没？"]){
    assert.match(await ask(words),/不知道|不清楚/);
    assert.equal(latestTurn(e).receipt?.scene,undefined);
  }
  // Pointing chooses a page; it doesn't make her a witness to somebody else's meal.
  await s.say("那她吃完了吗？",cook.fact.id);
  assert.match(latestTurn(e).reply!.text,/不知道|不清楚/);
  assert.equal(latestTurn(e).receipt?.scene?.fact,cook.fact.id);
  assert.doesNotMatch(await ask("那你吃完了布丁没有？"),/我做了|还没吃完|正吃着|自己做的饭/);
  assert.equal(latestTurn(e).receipt?.scene,undefined);
  town.restore(readManualSave(writeManualSave(e.snapshot())));
  s.close();
});

test("同一张旧便签追问，只有她亲自重算之后才接到那次答疑的下文",async()=>{
  for(const which of ["help","alone"]){
    const {e,s,ask}=await open(which);
    const answer=await ask("那你不看答案自己算呢？","study-help");
    if(which==="help"){
      assert.match(answer,/才知道/);assert.doesNotMatch(answer,/盖住|找到卡住/);
    }else assert.match(answer,/盖住.*别急着翻答案.*自己算.*卡住/);
    assert.equal(latestTurn(e).receipt?.scene?.fact,moment(e,"study-help")!.id);
    assert.ok(!latestTurn(e).reply?.takeIdea);
    town.restore(e.snapshot());s.close();
  }
});

test("重约当晚的个人草稿不是两个人赴约，便签和报信都要等到那次约定的结果",async()=>{
  const {e,s,until}=await playUntil("sheet");
  await until(at(16,16,32));await s.say("她怎么走了？");
  await s.say("找个时间再约莉奈一起核对分工吧。");
  const appt=experiences(storyView(e),e.nowMs).filter(r=>r.label==="sheet-agreed").at(-1)!;
  await s.say("给下次留张便签「两个人分着做」吧。",appt.fact.id);
  await s.say("有下文再跟我说声呗，没弄成也行",appt.fact.id);
  const promise=moment(e,"episode-follow")!;
  await until(at(16,18));assert.ok(moment(e,"sheet-draft"));
  const pending=experiences(storyView(e),e.nowMs).find(r=>r.waiting===promise.id)!;
  assert.equal(pending.fact.id,appt.fact.id);assert.ok(pending.pendingNote);
  await s.say("那后来呢？",appt.fact.id);
  assert.match(latestTurn(e).reply!.text,/还没/);
  const back=town.restore(readManualSave(writeManualSave(e.snapshot()))),s2=bindMioSession(back,town);
  await s2.advance(at(18,16,45)-back.nowMs);
  const signed=experiences(storyView(back),back.nowMs).find(r=>r.promised===promise.id)!;
  assert.equal(signed.paper,"both");assert.equal(signed.note?.id,pending.pendingNote.id);
  await s2.say("上回说好有结果就告诉我的，怎么样啦？");
  assert.equal(latestTurn(back).receipt?.scene?.fact,signed.fact.id);
  assert.ok(!latestTurn(back).reply?.takeIdea);
  s.close();s2.close();
});

test("提起改过的时间、自己发起的约和对方先约的另一次，不能借用别的约定",async()=>{
  const moved=await open("moved");
  assert.match(await moved.ask("诶 不是说四点么"),/16:00.*16:17/);
  assert.match(await moved.ask("你刚才不是说四点画完了吗？"),/不是做完/);
  assert.ok(!moment(moved.e,"happening-done-sketch"));moved.s.close();
  const again=await open("again");
  const answer=await again.ask("这次谁先开口的呀");
  assert.match(answer,/诗织问下次/);assert.doesNotMatch(answer,/我问诗织|两回/);
  again.s.close();
});

test("两次交换笔记：约好那一天、改过的钟点、真的坐下和结束是四件事",async()=>{
  const {e,s,ask}=await open("again");
  await s.advance(at(13,17,15)-e.nowMs);
  assert.match(await ask("你12月11日和诗织几点开始换笔记的？"),/12月11日 16:29 开始/);
  assert.match(await ask("那12月12日呢？"),/说不准/);
  assert.equal(latestTurn(e).receipt?.scene,undefined);
  assert.match(await ask("那13日呢？"),/12月13日 16:35 开始/);
  assert.match(await ask("你们什么时候约好的？"),/12月12日 14:13.*12月13日 16:06/);
  assert.match(await ask("后来改到几点了？"),/16:06.*改到 16:35/);
  assert.match(await ask("那什么时候结束的？"),/16:57 结束/);
  assert.match(await ask("诗织自己昨天和别人约了几点？"),/不知道/);
  assert.equal(latestTurn(e).receipt?.scene,undefined);
  s.close();
});

test("刚买的菜不是开局生活费；同桌午餐不是和好，演一遍不产生新约定",async()=>{
  const food=await open("groceries");
  await food.ask("刚买的那些要不今晚就自己做顿饭吧");
  const plan=moment(food.e,"episode-meal")!;
  assert.equal(plan.causes[0]!.id,moment(food.e,"happening-tried-staples")!.id);
  assert.equal(storyView(food.e).active["episode-"+plan.id]?.slot?.action,"cook");
  food.s.close();
  const supper=await open("supper");
  let sent="";
  supper.s.ordinary({async respond(request){
    if(request.task==="express")sent=JSON.stringify(request.data);
    return townInteractionMock.respond(request);
  }});
  assert.match(await supper.ask("早上说…啊不对 中午说买的菜，后来呢"),/开火.*少切一点/);
  assert.ok(latestTurn(supper.e).frame!.evidence.some(a=>a.text.includes("吃完了自己做的饭")));
  assert.match(sent,/我做了一顿饭/);
  assert.doesNotMatch(sent,/22:25|吃完了自己做的饭|完成了吃自己做的饭/);
  const cooked=storyView(supper.e).facts.find(f=>f.tag==="happening-tried-cook"&&f.at===at(7,16,40))!;
  assert.equal(latestTurn(supper.e).receipt?.scene?.fact,cooked.id);
  supper.s.close();
  const lunch=await open("together");
  assert.match(await lunch.ask("那你俩这就算和好了？"),/不太敢/);
  const before=storyView(lunch.e).facts.filter(f=>f.tag.startsWith("episode-")).length;
  assert.ok(!supportsIdea("seat","要不约千夏一起吃午饭？","咱俩先演一遍。要不约千夏一起吃午饭？"));
  assert.match(await lunch.ask("咱俩先演一遍，你当千夏。我问，明天一块儿吃吗？"),/演千夏/);
  assert.equal(storyView(lunch.e).facts.filter(f=>f.tag.startsWith("episode-")).length,before);
  lunch.s.close();
});
