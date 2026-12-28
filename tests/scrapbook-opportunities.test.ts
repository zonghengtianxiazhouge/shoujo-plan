import { sendLifeInput } from "../src/life/runtime.ts";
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
import { at, meetVoice, scenarioTown as town } from "./fixtures/lived-stories.ts";

const phone="能不能让澪有机会跟家里打个电话，聊聊伙食费？";
test("离线神谕只认单一可执行请求，不能抹掉时间、金额、否定、强制或指定对象",()=>{
  const paraphrases=[
    [phone,"family"],["让她跟班主任有机会单独谈谈分组。","teacher"],
    ["给澪一次找老师补课的机会","lesson"],["给她一个算算下周饭钱的机会吧","budget"],
    ["让澪有机会和诗织交换读书笔记","reading"],["希望让澪和千夏有机会好好聊聊。","friend"],
  ] as const;
  const blocked=["别给她一个和家里商量伙食费的机会","让澪有机会跟家里聊聊伙食费，今晚必须打完",
    "给她一个明天和家里商量伙食费的机会","让她有机会跟家里聊聊伙食费并转给她五百元",
    "让千夏有机会跟家里聊聊伙食费","要不给家里打个电话？","给澪一次让家里转钱的机会"];
  for(const [key,action] of Object.entries(supportActions))assert.equal(supportIdea(action.label),key);
  for(const [words,key] of paraphrases)assert.equal(supportIdea(words),key,words);
  for(const words of blocked)assert.equal(supportIdea(words),undefined,words);
});

function route(e:ReturnType<typeof town.start>){
  const p=mioPlayer(e,town),read=scrapbookReader(e);
  const tasks=()=>read.opportunities();
  const ribbons=()=>promises(read()).map(x=>x.ribbon);
  return {e,p,read,tasks,ribbons,items:()=>read().flatMap(x=>x.items),pending:()=>appointments(read()).map(x=>x.item),
    teacher:()=>tasks().find(x=>x.title.includes("班主任"))!,call:()=>tasks().find(x=>x.title==="给家里打电话"),
    save:()=>writeManualSave(e.snapshot()),until:(when:number)=>p.advance(when-e.nowMs),
    library:(closed:boolean)=>sendLifeInput(e,{type:"environment",place:"library",closed})};
}
type Route=ReturnType<typeof route>;
async function branch<T>(source:string|number,act:(r:Route)=>Promise<T>){
  const game=route(typeof source==="number"?town.start(source):town.restore(readManualSave(source)));
  try{return await act(game);}finally{game.p.close();}
}

async function saturday(seed:number){
  return branch(seed,async r=>{
    await meetVoice(r.e,r.p);
    for(let date=7;date<=12;date++){
      await r.until(at(date,18));
      if(date===10)assert.equal(await r.p.wish("给澪 205 元"),"神谕已生效");
    }
    assert.equal(r.e.nowMs,at(12,18));
    assert.equal(await r.p.wish(supportActions.teacher.label),"契机已创造");
    const teacherOnly=r.save();
    assert.equal(await r.p.wish(phone),"契机已创造");
    assert.deepEqual(r.tasks(),[]);
    await r.until(at(12,18,1));
    const first=r.call()!,step=first.steps[0]!;
    assert.deepEqual([first.at,first.steps.length,step.at],[at(12,18),1,at(12,18,1)]);
    assert.match(step.title,/留了时间/);
    assert.equal(r.items().find(x=>x.id===step.id)?.opportunityAt,first.at);
    assert.ok(r.teacher().steps.every(x=>x.id!==step.id));
    assert.doesNotMatch(JSON.stringify(r.tasks()),/divine|wish-|神谕|转了|家庭援助/);
    const saved=r.save();
    if(seed===20261206)for(const words of ["电话打过了吗？","那后来呢？"])
      assert.match((await r.p.say(words,step.id)).text,/还没/);
    return {saved,teacherOnly,first,step};
  });
}

test("同刻两次请求各自归档：留出时间不是打完电话，补课后的练习另记",async()=>{
  for(const seed of [19,20261206]){
    const {saved,teacherOnly,first,step}=await saturday(seed);
    await branch(saved,async r=>{
      await r.until(at(12,19,40));
      const result=r.call()!;
      assert.equal(result.steps.length,2);assert.deepEqual(result.steps[0],step);
      if(seed===20261206){
        const completed=result.steps[1]!;
        assert.equal(completed.at,at(12,19,39));assert.match(completed.title,/跟家里通了电话/);
        const reply=await r.p.say("后来呢？",step.id);
        assert.match(reply.text,/打过.*转了点伙食费/);assert.doesNotMatch(reply.text,/神谕|机会|多亏你|谢谢你/);
      }else{
        await r.until(at(14,18));
        assert.equal(await r.p.wish("给澪一次找老师补课的机会"),"契机已创造");
        const lesson=()=>r.tasks().find(x=>x.title==="去找老师补课")!;
        await r.until(at(15,18));
        assert.match(lesson().steps.at(-1)!.title,/补了补最近的课/);
        assert.equal(lesson().later,undefined);
        await r.until(at(15,19));
        const follow=lesson().later!;
        assert.equal(follow.length,1);assert.match(follow[0]!.title,/自己算了一遍/);
        const item=r.items().find(x=>x.id===follow[0]!.id)!;
        assert.deepEqual([item.point,item.opportunityAt,r.call()?.later],[follow[0]!.id,undefined,undefined]);
      }
    });
    await branch(saved,async r=>{assert.deepEqual(r.call(),first);});
    await branch(teacherOnly,async r=>{await r.until(at(12,19,40));assert.equal(r.call(),undefined);});
  }
});

test("电话回音、闭馆失约与重新约见分别留痕，存读不改变原来的结果",async t=>{
  const {saved,step}=await saturday(20261206);
  const phoneWords="电话打完告诉我一声。",teacherWords="等你和班主任聊完了再告诉我。";
  const teacherId=await branch(saved,async r=>{
    const id=r.teacher().steps[0]!.id;
    await r.p.say("等你和千夏聊完了再告诉我。",id);
    for(const text of ["电话打完不用告诉我。","跟家里商量好了再告诉我。"])await r.p.say(text,step.id);
    assert.deepEqual(r.ribbons(),[]);assert.deepEqual(r.pending().map(x=>x.point),[step.id,id]);
    assert.match((await r.p.say(phoneWords,step.id)).text,/打完电话/);
    assert.match((await r.p.say(teacherWords,id)).text,/跟班主任谈完/);
    assert.deepEqual(r.ribbons().map(x=>x.kind),["等回音","等回音"]);
    await branch(r.save(),async game=>{
      const ribbon=(words:string)=>game.ribbons().find(x=>x.words===words)!;
      await game.until(at(12,19,38));
      assert.equal(ribbon(phoneWords).next,undefined);
      assert.deepEqual(game.pending().map(x=>x.appointment),["now","later"]);
      await game.until(at(12,19,40));
      assert.deepEqual(game.pending().map(x=>x.point),[id]);
      assert.deepEqual([ribbon(phoneWords).kind,ribbon(phoneWords).next?.at,ribbon(teacherWords).kind],["有了下文",at(12,19,39),"等回音"]);
      game.library(true);await game.until(at(15,18));
      const missed=ribbon(teacherWords);
      assert.equal(missed.kind,"没能成行");
      const rows=experiences(storyView(game.e),game.e.nowMs),event=rows.find(x=>x.fact.id===missed.next!.id)!;
      assert.equal(event.phase,"missed");assert.ok(event.unfulfilled&&!event.promised&&!event.waiting);
      assert.ok(event.decision&&rows.some(x=>x.phase==="agreed"&&x.decision===event.decision));
      await branch(game.save(),async back=>{
        assert.deepEqual(back.ribbons().find(x=>x.origin===id),missed);
        assert.match((await back.p.say("跟班主任谈得怎么样了？",id)).text,/没能去成|没谈成/);
      });
    });
    return id;
  });

  const {initial,miss,source}=await branch(saved,async game=>{
    await game.p.say(phoneWords,step.id);await game.p.say(teacherWords,teacherId);
    game.library(true);await game.until(at(15,18));game.library(false);
    return {initial:game.teacher(),miss:game.teacher().steps.at(-1)!.id,source:game.save()};
  });
  await t.test("含糊、否定、强制和更换对象不悄悄排期；明确补充可以",()=>branch(source,async r=>{
    const clarify="那周四下午四点二十呢？",ask=async(text:string)=>(await r.p.say(text,miss)).text;
    await ask(clarify);assert.equal(r.teacher().retries,undefined);
    assert.match(await ask("要不周六再去找班主任？"),/周末/);
    await branch(r.save(),async corrected=>{
      assert.match((await corrected.p.say(clarify)).text,/12月17日 16:20/);
      assert.equal(corrected.teacher().retries?.length,1);
    });
    assert.match(await ask("周四或者周五再试试吧。"),/哪天/);
    await ask("你后来再去找班主任了吗？");await ask("周四别再去找班主任了。");
    assert.match(await ask("周四再去找诗织聊聊吧。"),/另一件事/);
    await ask(clarify);await ask("周四再去找班主任，或者去看电影吧。");
    assert.match(await ask("周四你必须再去找班主任。"),/替我定/);
    assert.equal(r.teacher().retries,undefined);assert.equal(r.ribbons().length,2);
  }));
  await t.test("重约成功：未来、进行中与完成同步到现场及手账，原失约仍在",async()=>{
    const words="周四16:20再去找班主任谈谈吧。";
    const {waiting,id}=await branch(source,async r=>{
      assert.match((await r.p.say(words,miss)).text,/12月17日 16:20/);
      const retry=r.teacher().retries![0]!;
      assert.equal(retry.words,words);assert.equal(retry.steps.length,1);
      assert.match((await r.p.say("那后来呢？",miss)).text,/16:20.*还没/);
      return {waiting:r.save(),id:retry.steps[0]!.id};
    });
    await branch(waiting,async r=>{
      const live=liveMoments(r.e);
      await r.until(at(17,16,16));
      assert.equal(r.pending().find(x=>x.id===id)?.appointment,"later");
      assert.match((await r.p.say("后来跟班主任谈上了吗？",miss)).text,/还没到|还没去/);
      await r.until(at(17,16,23));
      const scene=live(observeWorld(r.e,town.config.life),true,100)!;
      assert.equal(scene.point,id);assert.equal(r.pending().find(x=>x.appointment==="now")?.point,id);
      assert.match(scene.line,/正和班主任/);
      assert.match((await r.p.say("谈完了吗？",scene.point)).text,/正跟班主任说/);
      assert.equal(r.teacher().retries![0]!.steps.length,1);
      await r.until(at(17,17,20));
      const current=r.teacher(),done=current.retries![0]!.steps.at(-1)!;
      assert.ok(!r.pending().some(x=>x.id===id));assert.deepEqual(current.steps,initial.steps);
      assert.equal(current.retries!.length,1);assert.equal(done.at,at(17,16,44));assert.match(done.title,/班主任谈完/);
      assert.equal(r.items().find(x=>x.id===done.id)!.opportunityAt,undefined);
      assert.equal(r.read().flatMap(x=>x.retries??[]).find(x=>x.origin===miss)!.next.id,done.id);
      const verify=(route:Route)=>{
        assert.deepEqual(route.teacher(),current);
        assert.equal(route.ribbons().find(x=>x.origin===teacherId)?.kind,"没能成行");
        assert.equal(route.ribbons().find(x=>x.words===words)?.next?.id,done.id);
      };
      verify(r);await branch(r.save(),async back=>verify(back));
    });
  });
  await t.test("同档另约周五遇闭馆，两次失约不借用周四分支的结果",()=>branch(source,async r=>{
    assert.equal(r.teacher().retries,undefined);
    await r.p.say("当时没赶上，那周五下午四点半再去找班主任谈谈好吗？",teacherId);
    r.library(true);await r.until(at(18,17,30));
    assert.match(r.teacher().retries![0]!.steps.at(-1)!.title,/没来得及/);
    assert.equal(r.ribbons().filter(x=>x.kind==="没能成行").length,2);
    assert.ok(!r.items().some(x=>x.title==="和班主任谈过了"));
  }));
});

test("跨年重约以发送日为准，相对日期、绝对日期与周几都精确到分钟",()=>{
  const action={action:"teacher-talk",actors:["lead"],places:["library"],earliest:0,latest:100};
  const sent=at(31,23,58),now=at(32,0,1);
  const parse=(text:string)=>retryWindow(action,text,sent,now);
  for(const words of ["明天下午四点二十","1月1日16:20","2027.01.01 16：20","本周五下午4:20","周三下午"]){
    const slot=parse(words);assert.ok(!("issue" in slot),words);
    assert.equal(now+slot.earliest*60_000,words==="周三下午"?at(37,16):at(32,16,20),words);
    if(words!=="周三下午")assert.equal(now+slot.latest*60_000,at(32,16,44),words);
  }
  for(const [words,expected] of [["周三见了吗",at(30,0)/DAY_MS],["12月31日",at(31,0)/DAY_MS],
    ["2027年12月31日",Date.UTC(2027,11,31)/DAY_MS],["2月30日",null]] as const)
    assert.equal(appointmentDay(words,now,"past").day,expected);
  for(const text of ["周六","周五或周六","1月35日","昨天","本周三下午","明天16:70","明天五点半","明天上午四点","明天十七点前"])
    assert.ok("issue" in parse(text),text);
});
