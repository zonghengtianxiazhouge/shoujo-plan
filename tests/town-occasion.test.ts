import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { labelFor, namedActivities, narratable } from "../src/content/town/event-language.ts";
import { interactionView } from "../src/interaction/state.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { aftertalkFixture } from "./fixtures/aftertalk.ts";
import { latestTurn, moment, town } from "./fixtures/lived-stories.ts";

function open(snapshot:Parameters<typeof town.restore>[0]){
  const e=town.restore(readManualSave(writeManualSave(snapshot))),s=bindMioSession(e,town);
  const heard:Record<string,unknown>[]=[];
  s.ordinary({async respond(q){
    if(q.task==="express")heard.push(q.data);
    return townInteractionMock.respond(q);
  }});
  const ask=async(words:string,point?:string)=>{
    const count=heard.length;
    await s.say(words,point);
    const t=latestTurn(e);
    assert.equal(t.input,words);assert.equal(heard.length,count+1);
    assert.ok(t.reply);assert.equal(t.receipt?.scene?.idea,undefined);
    return t.reply.text;
  };
  return {e,ask,last:()=>heard.at(-1)!,close:s.close};
}

test("每项可讲活动都有正式名字；移动、停留与私密起居不开放为可追查的活动",()=>{
  for(const [id,action] of Object.entries(town.config.life.actions)){
    for(const w of new Set([labelFor(id),action.label]))
      assert.equal(namedActivities("上次"+w+"是在哪天？").includes(id),narratable(id),id);
  }
});

test("最近画完、再往前两回和手指停在第一页不同；手动存读后还能接上",async()=>{
  const a=open(await aftertalkFixture("unmarked"));
  const first=moment(a.e,"happening-tried-sketch")!;
  assert.match(await a.ask("你上次画画是几号呀？"),/教室.*12月8日 18:41/);
  assert.doesNotMatch(JSON.stringify(a.last().episode),/20:45|约好|纸条/);
  assert.deepEqual(a.last().evidence,[]);
  assert.match(await a.ask("那在哪画的？"),/教室/);
  const b=open(a.e.snapshot());a.close();
  assert.match(await b.ask("再往前一次呢？"),/在家.*12月7日 19:34/);
  assert.match(await b.ask("那更早呢？"),/在家.*12月6日 20:45/);
  assert.match(await b.ask("再往前一次呢？"),/记不清/);
  assert.ok(!latestTurn(b.e).receipt?.scene);
  assert.match(await b.ask("上次在家画画是几点？"),/12月7日 19:34/);
  assert.match(await b.ask("这张是几点画完的？",first.id),/在家.*12月6日 20:45/);
  assert.match(await b.ask("那在哪画的？"),/在家/);
  assert.match(await b.ask("昨天几点画完的？"),/记不清/);
  assert.match(await b.ask("那8号呢？"),/教室.*12月8日 18:41/);
  assert.ok(!moment(b.e,"episode-follow"));town.restore(b.e.snapshot());b.close();
});

test("买过、喝过、做过的时间不从第一次套用；问饭前的买菜不拿更早的锅作答",async()=>{
  const a=open(await aftertalkFixture("unmarked"));
  assert.match(await a.ask("今天什么时候买的菜？"),/超市.*10:52/);
  assert.match(await a.ask("那再往前一次呢？"),/09:59/);
  assert.match(await a.ask("你最后一次做饭是什么时候？"),/在家.*今天 09:27/);
  assert.match(await a.ask("今天买的菜几点付的钱？"),/10:52/);
  assert.match(await a.ask("那几点做饭的？"),/记不清/);
  assert.match(await a.ask("上一次买牛奶是在哪天？"),/便利店.*今天 13:55/);
  assert.match(await a.ask("那是什么时候喝完的？"),/便利店.*今天 14:03/);
  assert.match(await a.ask("在哪喝的？"),/便利店/);
  assert.match(await a.ask("12月8日买牛奶是几点？"),/13:10/);
  assert.match(await a.ask("那什么时候喝完的？"),/教室.*16:45/);
  assert.doesNotMatch(JSON.stringify(a.last().episode),/价格|余额|13:10|14:03/);
  town.restore(a.e.snapshot());a.close();
});

test("没在那天画画、同学独自在图书馆、私密日常都不拿旧话题或别人的行踪回答",async()=>{
  const a=open(await aftertalkFixture("unmarked"));
  await a.ask("上次画画是几号？");
  for(const w of ["昨天几点画完的？","今天几点在天台画画？","最近一次去图书馆读书是在哪天来着？",
      "诗织上次在图书馆读书是几点呀","你上次几点洗完澡？"]){
    assert.match(await a.ask(w),/记不清/);
    assert.ok(!latestTurn(a.e).receipt?.scene);
    assert.deepEqual(a.last().evidence,[]);assert.deepEqual(a.last().recent??[],[]);
    assert.doesNotMatch(JSON.stringify(a.last().episode),/教室|亲历|诗织|\d\d:\d\d/);
  }
  assert.ok(!Object.values(interactionView(a.e).turns).some(t=>t.reply?.takeIdea));
  a.close();
});

test("今天几点画画问的是约定；上次画完才问的是经历",async()=>{
  const a=open(await aftertalkFixture("moved"));
  assert.match(await a.ask("今天几点画画？"),/16:17/);
  assert.match(await a.ask("那上次画画是几点？"),/昨天 20:45/);
  assert.match(await a.ask("画画改到几点了？"),/16:17/);
  a.close();
});
