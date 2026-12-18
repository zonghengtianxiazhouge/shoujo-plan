import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { supportActions, supportIdea } from "../src/content/town/interventions.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { appointmentDay, retryWindow } from "../src/content/town/retry-time.ts";
import { storyView } from "../src/story/runtime.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { liveMoments } from "../src/player/town-moments.ts";
import { appointments, promises, scrapbookReader } from "../src/player/scrapbook.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { at, meetVoice, town } from "./fixtures/lived-stories.ts";

const phone="能不能让澪有机会跟家里打个电话，聊聊伙食费？";
test("离线神谕允许换个说法，不抹掉限制、否定、第二个动作或强制结果",()=>{
  for(const [key,entry] of Object.entries(supportActions))assert.equal(supportIdea(entry.label),key);
  for(const [text,key] of [
    [phone,"family"],["让她跟班主任有机会单独谈谈分组。","teacher"],
    ["给澪一次找老师补课的机会","lesson"],["给她一个算算下周饭钱的机会吧","budget"],
    ["让澪有机会和诗织交换读书笔记","reading"],["希望让澪和千夏有机会好好聊聊。","friend"],
  ])assert.equal(supportIdea(text!),key);
  for(const text of ["别给她一个和家里商量伙食费的机会","让澪有机会跟家里聊聊伙食费，今晚必须打完",
    "给她一个明天和家里商量伙食费的机会","让她有机会跟家里聊聊伙食费并转给她五百元",
    "让千夏有机会跟家里聊聊伙食费","要不给家里打个电话？","给澪一次让家里转钱的机会"])
    assert.equal(supportIdea(text),undefined,text);
});

function load(save:string){
  const e=town.restore(readManualSave(save));
  return {e,p:mioPlayer(e,town),read:scrapbookReader(e)};
}
const call=(read:ReturnType<typeof scrapbookReader>)=>read.opportunities().find(o=>o.title==="给家里打电话");

async function saturday(seed:number){
  const e=town.start(seed,true),p=mioPlayer(e,town),read=scrapbookReader(e);
  await meetVoice(e,p);
  for(let day=1;day<=6;day++){
    await p.advance(at(6+day,18)-e.nowMs);
    if(day===4)assert.equal(await p.wish("给澪 205 元"),"神谕已生效");
  }
  assert.equal(e.nowMs,at(12,18));
  assert.equal(await p.wish(supportActions.teacher.label),"契机已创造");
  const untouched=writeManualSave(e.snapshot());
  assert.equal(await p.wish(phone),"契机已创造");
  assert.deepEqual(read.opportunities(),[]);
  await p.advance(60000);
  return {e,p,read,untouched};
}

test("同一刻两次神谕：没决定、留时间、真通话各自成笔，读档不带入另一条路",async()=>{
  for(const seed of [19,20261206]){
    const {e,p,read,untouched}=await saturday(seed);
    const first=call(read)!;
    assert.equal(first.at,at(12,18));
    assert.equal(first.steps.length,1);
    const step=first.steps[0]!;
    assert.match(step.title,seed===19?/没定下来/:/留了时间/);
    assert.equal(step.at,at(12,18,1));
    assert.equal(read().flatMap(l=>l.items).find(i=>i.id===step.id)?.opportunityAt,first.at);
    assert.ok(read.opportunities().some(o=>o.title.includes("班主任")&&o.steps.every(s=>s.id!==step.id)));
    assert.doesNotMatch(JSON.stringify(read.opportunities()),/divine|wish-|神谕|转了|家庭援助/);
    const waiting=writeManualSave(e.snapshot());
    const after=load(waiting);
    if(seed===20261206){
      assert.match((await p.say("电话打过了吗？",step.id)).text,/还没/);
      assert.match((await p.say("那后来呢？",step.id)).text,/还没/);
    }
    p.close();
    await after.p.advance(at(12,19,40)-after.e.nowMs);
    const result=call(after.read)!;
    assert.deepEqual(result.steps[0],step);
    assert.equal(result.steps.length,seed===19?1:2);
    if(seed===20261206){
      assert.equal(result.steps[1]?.at,at(12,19,39));
      assert.match(result.steps[1]!.title,/跟家里通了电话/);
      const response=await after.p.say("后来呢？",step.id);
      assert.match(response.text,/打过.*转了点伙食费/);
      assert.doesNotMatch(response.text,/神谕|机会|多亏你|谢谢你/);
    }else{
      const until=(time:number)=>after.p.advance(time-after.e.nowMs);
      await until(at(14,18));
      assert.equal(await after.p.wish("给澪一次找老师补课的机会"),"契机已创造");
      const lesson=()=>after.read.opportunities().find(o=>o.title==="去找老师补课")!;
      await until(at(15,18));
      assert.match(lesson().steps.at(-1)!.title,/补了补最近的课/);
      assert.equal(lesson().later,undefined);
      await until(at(15,19));
      const practice=lesson().later!;
      assert.equal(practice.length,1);
      assert.match(practice[0]!.title,/自己算了一遍/);
      const entry=after.read().flatMap(l=>l.items).find(i=>i.id===practice[0]!.id)!;
      assert.equal(entry.point,practice[0]!.id);
      assert.equal(entry.opportunityAt,undefined);
      assert.equal(call(after.read)?.later,undefined);
    }
    after.p.close();
    const back=load(waiting);
    assert.deepEqual(call(back.read),first);
    back.p.close();
    const other=load(untouched);
    await other.p.advance(at(12,19,40)-other.e.nowMs);
    assert.equal(call(other.read),undefined);
    other.p.close();
  }
});

test("打完电话再报信，没谈成的那次仍能翻回去，但不是履约",async()=>{
  const {e,p,read}=await saturday(20261206);
  const first=call(read)!.steps[0]!.id;
  const teacher=read.opportunities().find(o=>o.title.includes("班主任"))!.steps[0]!.id;
  await p.say("等你和千夏聊完了再告诉我。",teacher);
  await p.say("电话打完不用告诉我。",first);
  await p.say("跟家里商量好了再告诉我。",first);
  assert.equal(promises(read()).length,0);
  assert.deepEqual(appointments(read()).map(a=>a.item.point),[first,teacher]);
  const phoneWords="电话打完告诉我一声。",teacherWords="等你和班主任聊完了再告诉我。";
  assert.match((await p.say(phoneWords,first)).text,/打完电话/);
  assert.match((await p.say(teacherWords,teacher)).text,/跟班主任谈完/);
  assert.deepEqual(promises(read()).map(p=>p.ribbon.kind),["等回音","等回音"]);
  const a=load(writeManualSave(e.snapshot()));p.close();
  const mark=(words:string)=>promises(a.read()).find(p=>p.ribbon.words===words)!.ribbon;
  const rows=()=>experiences(storyView(a.e),a.e.nowMs);
  await a.p.advance(at(12,19,38)-a.e.nowMs);
  assert.equal(mark(phoneWords).next,undefined);
  assert.deepEqual(appointments(a.read()).map(a=>a.item.appointment),["now","later"]);
  await a.p.advance(2*60000);
  assert.deepEqual(appointments(a.read()).map(a=>a.item.point),[teacher]);
  assert.equal(mark(phoneWords).kind,"有了下文");
  assert.equal(mark(phoneWords).next!.at,at(12,19,39));
  assert.equal(mark(teacherWords).kind,"等回音");
  await a.p.advance(at(15,18)-a.e.nowMs);
  const closed=mark(teacherWords);
  assert.equal(closed.kind,"没能成行");
  const missed=rows().find(r=>r.fact.id===closed.next!.id)!;
  assert.equal(missed.phase,"missed");
  assert.ok(missed.unfulfilled&&!missed.promised&&!missed.waiting);
  assert.ok(rows().some(r=>r.phase==="changed"&&r.decision===missed.decision&&!r.promised));
  const back=load(writeManualSave(a.e.snapshot()));a.p.close();
  assert.deepEqual(promises(back.read()).find(p=>p.ribbon.origin===teacher)?.ribbon,closed);
  assert.match((await back.p.say("跟班主任谈得怎么样了？",teacher)).text,/没能去成|没谈成/);
  back.p.close();
});

test("重约的时间从开口那天算，保留窄到一分钟的选择，不暗换日子",()=>{
  const a={action:"teacher-talk",actors:["lead"],places:["library"],earliest:0,latest:100};
  const sent=at(31,23,58),now=at(32,0,1);
  for(const text of ["明天下午四点二十","1月1日16:20","2027.01.01 16：20","本周五下午4:20"]){
    const slot=retryWindow(a,text,sent,now);
    assert.ok(!("issue" in slot),text);
    assert.equal(now+slot.earliest*60000,at(32,16,20),text);
    assert.equal(now+slot.latest*60000,at(32,16,44),text);
  }
  const following=retryWindow(a,"周三下午",sent,now);
  assert.ok(!("issue" in following));
  assert.equal(now+following.earliest*60000,at(37,16));
  assert.equal(appointmentDay("周三见了吗",now,"past").day,at(30,0)/DAY_MS);
  assert.equal(appointmentDay("12月31日",now,"past").day,at(31,0)/DAY_MS);
  assert.equal(appointmentDay("2027年12月31日",now,"past").day,Date.UTC(2027,11,31)/DAY_MS);
  assert.equal(appointmentDay("2月30日",now,"past").day,null);
  for(const text of ["周六","周五或周六","1月35日","昨天","本周三下午","明天16:70","明天五点半","明天上午四点","明天十七点前"])
    assert.ok("issue" in retryWindow(a,text,sent,now),text);
});

test("没赶上以后另约：原来的事、再试的结果和两份存档分得开",async()=>{
  const {e,p,read}=await saturday(20261206);
  const teacher=(book:typeof read)=>book.opportunities().find(x=>x.title.includes("班主任"))!;
  const first=teacher(read).steps[0]!.id;
  await p.say("电话打完告诉我一声。",call(read)!.steps[0]!.id);
  await p.say("等你和班主任聊完了再告诉我。",first);
  await p.advance(at(15,18)-e.nowMs);
  const initial=teacher(read),miss=initial.steps.at(-1)!.id;
  const saved=writeManualSave(e.snapshot());
  await p.say("那周四下午四点二十呢？",miss);
  assert.equal(teacher(read).retries,undefined);
  assert.match((await p.say("要不周六再去找班主任？",miss)).text,/周末/);
  const correction=load(writeManualSave(e.snapshot()));
  assert.match((await correction.p.say("那周四下午四点二十呢？")).text,/12月17日 16:20/);
  assert.equal(teacher(correction.read).retries?.length,1);
  correction.p.close();
  assert.match((await p.say("周四或者周五再试试吧。",miss)).text,/哪天/);
  await p.say("你后来再去找班主任了吗？",miss);
  await p.say("周四别再去找班主任了。",miss);
  assert.match((await p.say("周四再去找诗织聊聊吧。",miss)).text,/另一件事/);
  await p.say("那周四下午四点二十呢？",miss);
  await p.say("周四再去找班主任，或者去看电影吧。",miss);
  assert.match((await p.say("周四你必须再去找班主任。",miss)).text,/替我定/);
  assert.equal(teacher(read).retries,undefined);
  assert.equal(promises(read()).length,2);
  p.close();
  const q=load(saved),words="周四16:20再去找班主任谈谈吧。";
  assert.match((await q.p.say(words,miss)).text,/12月17日 16:20/);
  const t=teacher(q.read).retries![0]!;
  assert.equal(t.words,words);
  assert.equal(t.steps.length,1);
  assert.match((await q.p.say("那后来呢？",miss)).text,/16:20.*还没/);
  const waiting=writeManualSave(q.e.snapshot());q.p.close();
  const next=load(waiting);
  const live=liveMoments(next.e);
  await next.p.advance(at(17,16,16)-next.e.nowMs);
  assert.equal(appointments(next.read()).find(a=>a.item.id===t.steps[0]!.id)?.item.appointment,"later");
  assert.match((await next.p.say("后来跟班主任谈上了吗？",miss)).text,/还没到/);
  await next.p.advance(at(17,16,23)-next.e.nowMs);
  const scene=live(observeWorld(next.e,town.config.life),true,100)!;
  assert.equal(scene.point,t.steps[0]!.id);
  assert.equal(appointments(next.read()).find(a=>a.item.appointment==="now")?.item.point,scene.point);
  assert.match(scene.line,/正和班主任/);
  assert.match((await next.p.say("谈完了吗？",scene.point)).text,/正跟班主任说/);
  assert.equal(teacher(next.read).retries![0]!.steps.length,1);
  await next.p.advance(at(17,17,20)-next.e.nowMs);
  const done=teacher(next.read),result=done.retries![0]!.steps.at(-1)!;
  assert.ok(!appointments(next.read()).some(a=>a.item.id===scene.point));
  assert.deepEqual(done.steps,initial.steps);
  assert.equal(done.retries!.length,1);
  assert.equal(result.at,at(17,16,44));
  assert.match(result.title,/班主任谈完/);
  const book=next.read();
  assert.equal(book.flatMap(l=>l.items).find(i=>i.id===result.id)!.opportunityAt,undefined);
  assert.equal(book.flatMap(l=>l.retries??[]).find(r=>r.origin===miss)!.next.id,result.id);
  assert.equal(promises(book).find(x=>x.ribbon.origin===first)!.ribbon.kind,"没能成行");
  assert.equal(promises(book).find(x=>x.ribbon.words===words)!.ribbon.next!.id,result.id);
  assert.match((await next.p.say("那次为什么没成？",first)).text,/来不及|没来得及/);
  assert.match((await next.p.say("后来呢？",first)).text,/老师.*记录|老师.*记下来/);
  assert.match((await next.p.say("第一次呢？",result.id)).text,/来不及|没来得及/);
  assert.match((await next.p.say("周一你见到班主任了吗？")).text,/来不及|没来得及/);
  assert.match((await next.p.say("后来改到几点了？")).text,/16:17.*16:35.*没去成/);
  assert.match((await next.p.say("12月14日跟班主任谈了吗？")).text,/来不及|没来得及/);
  assert.match((await next.p.say("那12月16日呢？")).text,/说不准/);
  const dateAgain=load(writeManualSave(next.e.snapshot()));
  assert.match((await dateAgain.p.say("那周四呢？")).text,/老师.*记录|老师.*记下来/);
  assert.match((await dateAgain.p.say("周一那次为什么没赶上？",result.id)).text,/来不及|没来得及/);
  assert.match((await dateAgain.p.say("周四几点开始的？",first)).text,/16:20 开始/);
  assert.match((await dateAgain.p.say("谈完是什么时候？",result.id)).text,/16:44 结束/);
  dateAgain.p.close();
  next.p.close();
  const other=load(saved);
  assert.equal(teacher(other.read).retries,undefined);
  await other.p.say("当时没赶上，那周五下午四点半再去找班主任谈谈好吗？",first);
  await other.p.advance(at(18,16,38)-other.e.nowMs);
  const last=teacher(other.read).retries![0]!.steps.at(-1)!;
  assert.match(last.title,/没来得及/);
  assert.equal(promises(other.read()).filter(p=>p.ribbon.kind==="没能成行").length,2);
  assert.ok(!other.read().flatMap(l=>l.items).some(i=>i.title==="和班主任谈过了"));
  other.p.close();
});
