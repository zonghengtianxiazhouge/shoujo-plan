import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { aftertalkFixture } from "./fixtures/aftertalk.ts";
import { at,latestTurn,moment,town } from "./fixtures/lived-stories.ts";

async function checkout(which:string){
  const e=town.restore(readManualSave(writeManualSave(await aftertalkFixture(which)))),s=bindMioSession(e,town);
  const heard:Record<string,unknown>[]=[];
  s.ordinary({async respond(q){
    if(q.task==="express")heard.push(q.data);
    return townInteractionMock.respond(q);
  }});
  async function ask(words:string,tag?:string){
    const prior=heard.length,point=tag?moment(e,tag)!.id:undefined;
    await s.say(words,point);
    assert.equal(heard.length,prior+1);
    const t=latestTurn(e);
    assert.equal(t.input,words);
    if(point)assert.equal(t.pointedAt,point);
    return {id:t.receipt?.scene?.fact,answer:t.reply!.text,episode:heard.at(-1)!.episode as Record<string,unknown>};
  }
  return {e,s,ask};
}

test("先问实付，再报一个错价，接着换到书和菜。问余额、同学或错日不交出旧小票",async()=>{
  const {e,s,ask}=await checkout("ordinary");
  const milk=moment(e,"happening-tried-milk")!;
  const first=await ask("今天买的草莓牛奶到底多少钱？");
  assert.equal(first.id,milk.id);
  assert.deepEqual(first.episode.payment,{shop:"街角便利店",item:"草莓牛奶",paid:4});
  assert.match(first.answer,/4 块/);
  assert.equal((await ask("诶不是五块一盒吗？")).id,milk.id);
  assert.match((await ask("小票上收了多少？")).answer,/街角便利店.*4 块/);
  const novel=await ask("昨天那本书花了几块？");
  assert.equal(novel.id,moment(e,"book-bought")!.id);assert.match(novel.answer,/35 块/);
  const veg=await ask("那菜呢？");
  assert.equal(veg.id,moment(e,"happening-tried-staples")!.id);assert.match(veg.answer,/7 块/);
  assert.match((await ask("刚才你说花了多少？")).answer,/7 块/);
  assert.match((await ask("再说一遍，刚才你说花了多少？")).answer,/7 块/);
  for(const words of ["冰淇淋多少钱呀？","昨天买的牛奶多少钱呀？","诗织买的牛奶花了多少钱？","这几样一共花了多少？"]){
    const other=await ask(words);
    assert.equal(other.episode.payment,null);
    assert.doesNotMatch(other.answer,/\d/);
  }
  assert.ok(!(await ask("还剩多少钱？")).episode?.payment);
  assert.ok(!(await ask("今天买的牛奶后来在哪喝完的？")).episode?.payment);
  for(const words of ["这本书花了多少时间读呀？","作业用了多少时间？","买了多少本书？","买了几块饼干？"]){
    const answer=await ask(words);
    assert.ok(!answer.episode?.payment);
    assert.doesNotMatch(answer.answer,/亲历：|目击：|收到通知：|我记得的是：/);
  }
  s.close();
});

test("翻到折页问那本书的实付不泄谜，点着书不能挪用牛奶的成交价",async()=>{
  const {e,s,ask}=await checkout("folded");
  const paid=await ask("你买它花了多少钱？","book-answer");
  assert.equal(paid.id,moment(e,"book-answer")!.id);
  assert.deepEqual(paid.episode.payment,{shop:"镇上书店",item:"推理小说",paid:35});
  assert.doesNotMatch(JSON.stringify(paid),/八哥|库存|余额|balance|serial/);
  assert.match(paid.answer,/35 块/);
  assert.equal((await ask("这个书签多少钱？","book-answer")).episode.payment,null);
  assert.equal((await ask("牛奶花了多少钱？","book-bought")).episode.payment,null);
  s.close();
});

test("一口气问标价和实付：拆成两句后仍是同一张小票；被分出去的代办不参与找价",async()=>{
  const e=town.restore(await aftertalkFixture("ordinary")),s=bindMioSession(e,town);
  const a="草莓牛奶不是五块一盒吗",b="你那盒多少钱啊";
  const c="我刚喝了草莓牛奶",d="帮我查一下牛奶多少钱";
  const packets:Record<string,unknown>[]=[];
  s.ordinary({async respond(q){
    if(q.task==="express")packets.push(q.data);
    if(q.task!=="understand")return townInteractionMock.respond(q);
    if(q.data.original===a+" "+b){
      const key=Object.entries(q.data.topics!).find(([,line])=>String(line).includes("买了盒草莓牛奶"))?.[0];
      assert.ok(key);
      return {text:JSON.stringify({items:[{kind:"ask",quote:a},{kind:"ask",quote:b}],
        scope:{personal:[a],past:[b]},about:{key,quote:b}})};
    }
    return {text:JSON.stringify({items:[{kind:"share",quote:c},{kind:"request",quote:d}],
      scope:{personal:[c],outside:[d]}})};
  }});
  await s.say(a+" "+b);
  assert.match(latestTurn(e).reply!.text,/4 块/);
  assert.equal(latestTurn(e).receipt?.scene?.fact,moment(e,"happening-tried-milk")!.id);
  assert.equal(packets[0]?.input,a+"\n"+b);
  assert.equal(latestTurn(town.restore(readManualSave(writeManualSave(e.snapshot())))).reply!.text,latestTurn(e).reply!.text);
  await s.say(c+"，"+d);
  assert.equal(packets[1]?.input,c);
  assert.ok(!(packets[1]?.episode as Record<string,unknown>|undefined)?.payment);
  s.close();
});

test("标价、预留饭钱、没买的书都不是实付",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(7,18,20)-e.nowMs);
  await s.say("先把一周的饭钱留出来，剩下够了再买书吧。");
  await s.advance(at(7,18,42)-e.nowMs);
  assert.ok(moment(e,"book-wait")&&!moment(e,"book-bought"));
  await s.say("这本花了多少钱？");
  assert.match(latestTurn(e).reply!.text,/标的是 35 元.*没买/);
  s.close();
});
