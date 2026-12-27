import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { paymentAt, purchaseFor } from "../src/content/town/payment.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { aftertalkFixture,milkReport } from "./fixtures/aftertalk.ts";
import { at,latestTurn,moment,errands as town } from "./fixtures/lived-stories.ts";

async function checkout(which:string|Parameters<typeof town.restore>[0]){
  const snapshot=typeof which==="string"?await aftertalkFixture(which):which;
  const e=town.restore(readManualSave(writeManualSave(snapshot))),s=bindMioSession(e,town);
  const heard:Record<string,unknown>[]=[];
  let topics:unknown;
  s.ordinary({unified:false,async respond(q){
    if(q.task==="understand")topics=q.data.topics;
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
    return {id:t.receipt?.scene?.fact,answer:t.reply!.text,topics,episode:heard.at(-1)!.episode as Record<string,unknown>};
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
  assert.equal(veg.id,moment(e,"happening-tried-pantry")!.id);assert.match(veg.answer,/15 块/);
  assert.match((await ask("刚才你说花了多少？")).answer,/15 块/);
  assert.match((await ask("再说一遍，刚才你说花了多少？")).answer,/15 块/);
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
  s.ordinary({unified:false,async respond(q){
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

test("临时闭店，没买的书不能用标价作实付",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(7,18,20)-e.nowMs);
  const {sendLifeInput}=await import("../src/life/runtime.ts");
  sendLifeInput(e,{type:"environment",place:"bookstore",closed:true});
  await s.advance(at(7,18,42)-e.nowMs);
  assert.ok(!moment(e,"book-bought"));
  await s.say("这本花了多少钱？");
  assert.doesNotMatch(latestTurn(e).reply?.text??"",/花了 35|实付|付了 35/);
  s.close();
});

test("示例 27 按日问价：两张票各归其日，存读后不把没买的那天连到别的票上",async()=>{
  const a=await checkout("heardPrice");
  const milk=experiences(storyView(a.e),a.e.nowMs).filter(r=>r.action==="milk");
  assert.equal(milk.length,2);
  const first=await a.ask("12月8日买的草莓牛奶多少钱？");
  assert.equal(first.id,milk[0]!.fact.id);
  assert.ok(first.topics);
  assert.equal(first.episode.paidWhen,"12月8日 13:09");
  assert.equal(first.episode.daysAgo,4);
  assert.match(first.answer,/4 块/);
  const b=await checkout(a.e.snapshot());a.s.close();
  assert.equal(latestTurn(b.e).reply!.text,first.answer);
  const next=await b.ask("12 月 12 日买的草莓牛奶多少钱？");
  assert.equal(next.id,milk[1]!.fact.id);
  assert.equal(next.episode.paidWhen,"12月12日 13:52");
  assert.match(next.answer,/5 块/);
  const both=await b.ask("12月12日这盒草莓牛奶比上回贵了吗？");
  assert.deepEqual(both.episode.comparePrice,{when:"12月8日 13:09",paid:4,difference:1});
  assert.match(both.answer,/4 块.*5 块.*多花了 1 块/);
  for(const day of ["12月9日","2025年12月12号","2027年12月8日","11月38日","12月32号"]){
    const miss=await b.ask(day+"买的草莓牛奶多少钱？");
    assert.equal(miss.episode.payment,null,day);
    assert.equal(miss.id,undefined,day);
    assert.equal(miss.topics,undefined,day);
    assert.doesNotMatch(miss.answer,/\d/);
  }
  const c=await checkout(b.e.snapshot());b.s.close();
  assert.match((await c.ask("2026年12月08号那盒牛奶多少钱？")).answer,/4 块/);
  assert.equal((await c.ask("那12月12日呢？")).id,milk[1]!.fact.id);
  assert.match((await c.ask("那12.08呢？")).answer,/4 块/);
  const gap=await c.ask("12月9日呢？");
  assert.equal(gap.episode.payment,null);
  assert.equal(gap.topics,undefined);
  const resumed=await checkout(c.e.snapshot());
  assert.equal((await resumed.ask("那12月12日呢？")).id,milk[1]!.fact.id);
  await resumed.ask("今天画画了吗？");
  assert.ok(!(await resumed.ask("那12月8日呢？")).episode?.payment);
  resumed.s.close();
  assert.match((await c.ask("12月12日那盒牛奶不是4.50元吗？")).answer,/5 块/);
  assert.equal((await c.ask("12月8日冰淇淋多少钱？")).episode.payment,null);
  assert.equal((await c.ask("12月12日牛奶多少钱？","happening-tried-milk")).episode.payment,null);
  c.s.close();
});

test("元旦回问上年十二月，明写年份不改年；普通复购即使没另起一页也只取当日实付",async()=>{
  const {e,s}=await checkout("unmarked");
  const rows=experiences(storyView(e),e.nowMs);
  const jan=Date.UTC(2027,0,1);
  const paid=(date:string)=>{
    const words=date+"买的草莓牛奶多少钱？";
    const row=purchaseFor(rows,words,jan,undefined);
    return row&&paymentAt(e.historyBetween.bind(e),rows,row,words,jan,false,false)?.slip.paid;
  };
  assert.equal(paid("12月8日"),4);
  assert.equal(paid("去年12月8日"),4);
  assert.equal(paid("2026.12.08"),4);
  assert.equal(paid("2026年12月12日"),5);
  assert.equal(paid("12月12号"),5);
  for(const date of ["12月9日","2027年12月12日","2025年12月8日","1月1日","8号"])
    assert.equal(paid(date),undefined,date);
  s.close();
});

test("没特意等她报信也能区分最近两次，按问到的日期截止，不拿最早那笔覆盖昨天",async()=>{
  const {e,s,ask}=await checkout("unmarked");
  const milk=()=>experiences(storyView(e),e.nowMs).filter(r=>r.action==="milk");
  assert.equal(milk().length,1);
  const unmarked=await ask("12月12日买的草莓牛奶多少钱？");
  assert.equal(unmarked.topics,undefined);
  assert.match(unmarked.answer,/5 块/);
  const now=await ask("这回草莓牛奶是多少钱呀？");
  assert.equal(now.episode.paidWhen,"12月12日 13:52");
  assert.equal(now.episode.daysAgo,0);
  assert.match(now.answer,/5 块/);
  const then=await ask("那上一次呢？");
  assert.deepEqual(then.episode.comparePrice,{when:"12月8日 13:09",paid:4,difference:1});
  assert.match(then.answer,/4 块.*5 块.*多花了 1 块/);
  assert.match((await ask("诶这回的草莓牛奶 和上次差多少钱来着")).answer,/多花了 1 块/);
  assert.match((await ask("买菜跟上次差多少钱？")).answer,/都是 15 块/);
  const lower=await ask("前天买的菜比上回便宜了吗？");
  assert.equal(lower.episode.comparePrice,undefined,"当天没有交易，不能套用另一天的价格");
  for(const w of ["昨天牛奶花了几块？","昨天买新鲜食材花了多少钱？","诗织买牛奶比上次贵了吗？"]){
    const x=await ask(w);assert.equal(x.episode.payment,null);assert.ok(!x.episode.comparePrice);
  }
  assert.equal(milk().length,1);
  s.close();
});

test("问下回小票不是催她去买。不能许下降价、别人买、别的东西或不必要的条件",async()=>{
  const {e,s,ask}=await checkout("ordinary");
  const one=await ask("买草莓牛奶跟上次差了多少钱啊");
  assert.equal(one.episode.comparePrice,null);assert.match(one.answer,/就这一张/);
  for(const w of ["下次只要草莓牛奶降价才告诉我。","下回买牛奶低于三块才告诉我。","下次再买的时候不用告诉我价格。",
    "下回你买冰淇淋，告诉我多少钱。","下回诗织买牛奶，记得告诉我花了多少钱。"]){
    await ask(w);
    assert.ok(!latestTurn(e).reply!.takeIdea&&!moment(e,"episode-follow"));
  }
  await ask("这盒草莓牛奶多少钱？");
  await ask("下回再买的时候，记得告诉我花了多少钱。");
  assert.equal(latestTurn(e).reply!.takeIdea,true);
  const plan=moment(e,"episode-follow")!;
  assert.deepEqual(plan.data,{action:"milk",turn:latestTurn(e).id,until:"finish"});
  assert.equal(storyView(e).active["episode-"+plan.id],undefined);
  assert.equal(town.restore(readManualSave(writeManualSave(e.snapshot()))).nowMs,e.nowMs);
  s.close();
});

test("上次答应的是再买一盒的实付，走到店里、喝完或买菜都不算。读回后她自己来报信，两个分支不串",async()=>{
  const {e,s,ask}=await checkout("beforeSecond");
  const plan=moment(e,"episode-follow")!;
  const old=readManualSave(writeManualSave(e.snapshot()));
  const waiting=experiences(storyView(e),e.nowMs).find(r=>r.waiting===plan.id)!;
  assert.equal(waiting.action,"milk");
  assert.equal((await ask("12月12日买的草莓牛奶多少钱？")).episode.payment,null);
  assert.equal(interactionView(e).turns[(plan.data as {turn:string}).turn]!.input,milkReport);
  assert.match((await ask("你上次说好买牛奶要告诉我的 怎么样啦")).answer,/还没/);
  for(const w of ["你答应告诉我买牛奶多少钱的，还记得吗？","牛奶又买了吗？","说好告诉我是多少钱来着"]){
    const response=await ask(w);assert.match(response.answer,/还没/);
    assert.equal(response.episode.waitingForReceipt,true);assert.ok(!response.episode.payment);
    assert.equal(response.episode.promisedAt,"12月8日 18:14");
  }
  s.close();
  const next=town.restore(old),run=bindMioSession(next,town);
  await run.advance(at(12,14,6)-next.nowMs);
  const rows=experiences(storyView(next),next.nowMs);
  const reports=rows.filter(r=>r.promised===plan.id);
  assert.equal(reports.length,1);
  const row=reports[0]!;
  assert.equal(row.action,"milk");assert.ok(row.earlier?.includes(waiting.fact.id));
  assert.ok(!rows.some(r=>r.waiting===plan.id));
  const question=await checkout("returned");
  const ans=await question.ask("你上次说好买牛奶要告诉我的 怎么样啦");
  assert.equal(ans.episode.promisedAt,"12月8日 18:14");
  assert.equal(ans.episode.reportBack,true);
  assert.equal(ans.episode.paidWhen,"12月12日 13:52");
  question.s.close();
  await run.advance(at(12,18,20)-next.nowMs);
  const read=town.restore(readManualSave(writeManualSave(next.snapshot())));
  const news=Object.values(interactionView(read).turns).filter(t=>t.opening===row.fact.id);
  assert.equal(news.length,1);
  assert.ok(news[0]!.at>row.fact.at);
  assert.match(news[0]!.reply!.text,/草莓牛奶.*4 块.*5 块.*多花了 1 块/);
  assert.equal(experiences(storyView(e),e.nowMs).filter(r=>r.promised===plan.id).length,0);
  run.close();
});
