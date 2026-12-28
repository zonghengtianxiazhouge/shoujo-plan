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
import { exchange,delivered,voiceArchive } from "./fixtures/voice-contract.ts";
import { forkSave } from "./fixtures/world-contract.ts";
import type { TestContext } from "node:test";

async function checkout(t:TestContext,which:string|Parameters<typeof town.restore>[0]){
  const snapshot=typeof which==="string"?await aftertalkFixture(which):which;
  const e=town.restore(readManualSave(writeManualSave(snapshot))),s=bindMioSession(e,town);
  t.after(()=>s.close());
  let packets:{task:string;data:Record<string,unknown>}[]=[];
  s.ordinary({async respond(q){
    packets.push({task:q.task,data:q.data});
    return townInteractionMock.respond(q);
  }});
  async function ask(words:string,tag?:string){
    packets=[];
    const point=tag?moment(e,tag)!.id:undefined;
    const {receipt,reply}=await exchange(s,words,point);
    const replies=packets.filter(p=>p.task==="express");
    assert.equal(replies.length,1);
    const topics=packets.find(p=>p.task==="understand")?.data.topics;
    return {id:receipt.scene?.fact,answer:reply.text,topics,episode:replies[0]!.data.episode as Record<string,unknown>};
  }
  return {e,s,ask};
}

test("付款话题切换和纠错：适用原交易，不能用余额、同学或错日补齐",async t=>{
  const {e,ask}=await checkout(t,"ordinary");
  const milk=moment(e,"happening-tried-milk")!;
  const first=await ask("今天买的草莓牛奶到底多少钱？");
  assert.equal(first.id,milk.id);
  assert.deepEqual(first.episode.payment,{shop:"街角便利店",item:"草莓牛奶",paid:4});
  assert.match(first.answer,/4 块/);
  assert.equal((await ask("诶不是五块一盒吗？")).id,milk.id);
  assert.match((await ask("小票上收了多少？")).answer,/街角便利店.*4 块/);
  for (const [words,tag,price] of [
    ["昨天那本书花了几块？","book-bought",/35 块/],["那菜呢？","happening-tried-pantry",/15 块/]
  ] as const) {
    const sale=await ask(words);
    assert.equal(sale.id,moment(e,tag)!.id);
    assert.match(sale.answer,price);
  }
  for (const again of ["刚才你说花了多少？","再说一遍，刚才你说花了多少？"])
    assert.match((await ask(again)).answer,/15 块/);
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
});

test("折页上的书价属于书店，不泄露谜底、库存与其他商品的成交",async t=>{
  const {e,ask}=await checkout(t,"folded");
  const paid=await ask("你买它花了多少钱？","book-answer");
  assert.equal(paid.id,moment(e,"book-answer")!.id);
  assert.deepEqual(paid.episode.payment,{shop:"镇上书店",item:"推理小说",paid:35});
  assert.doesNotMatch(JSON.stringify(paid),/八哥|库存|余额|balance|serial/);
  assert.match(paid.answer,/35 块/);
  for(const [question,tag] of [["这个书签多少钱？","book-answer"],["牛奶花了多少钱？","book-bought"]] as const)
    assert.equal((await ask(question,tag)).episode.payment,null);
});

test("一句话拆分两段：本人过去的消费可以问，代查价格的请求不能变成购买记录",async t=>{
  const e=town.restore(await aftertalkFixture("ordinary")),s=bindMioSession(e,town);
  t.after(()=>s.close());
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
  const actual=await exchange(s,a+" "+b);
  assert.match(actual.reply.text,/4 块/);
  assert.equal(actual.receipt.scene?.fact,moment(e,"happening-tried-milk")!.id);
  assert.equal(packets[0]?.input,a+"\n"+b);
  assert.equal(latestTurn(forkSave(e,town.restore)).reply!.text,actual.reply.text);
  await s.say(c+"，"+d);
  assert.equal(packets[1]?.input,c);
  assert.ok(!(packets[1]?.episode as Record<string,unknown>|undefined)?.payment);
});

test("临时闭店的对照局不把标价当成实付",async t=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(7,18,20)-e.nowMs);
  t.after(()=>s.close());
  const {sendLifeInput}=await import("../src/life/runtime.ts");
  sendLifeInput(e,{type:"environment",place:"bookstore",closed:true});
  await s.advance(at(7,18,42)-e.nowMs);
  assert.ok(!moment(e,"book-bought"));
  const missing=await exchange(s,"这本花了多少钱？");
  assert.doesNotMatch(missing.reply.text,/花了 35|实付|付了 35/);
});

test("同商品复购按日查价，多次读档和跨话题省略追问均不能借用错日收据",async t=>{
  const a=await checkout(t,"heardPrice");
  const milk=experiences(storyView(a.e),a.e.nowMs).filter(r=>r.action==="milk");
  assert.equal(milk.length,2);
  const first=await a.ask("12月8日买的草莓牛奶多少钱？");
  assert.equal(first.id,milk[0]!.fact.id);
  assert.ok(first.topics);
  assert.equal(first.episode.paidWhen,"12月8日 13:09");
  assert.equal(first.episode.daysAgo,4);
  assert.match(first.answer,/4 块/);
  const b=await checkout(t,voiceArchive(a.e));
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
  const c=await checkout(t,voiceArchive(b.e));
  assert.match((await c.ask("2026年12月08号那盒牛奶多少钱？")).answer,/4 块/);
  assert.equal((await c.ask("那12月12日呢？")).id,milk[1]!.fact.id);
  assert.match((await c.ask("那12.08呢？")).answer,/4 块/);
  const gap=await c.ask("12月9日呢？");
  assert.equal(gap.episode.payment,null);
  assert.equal(gap.topics,undefined);
  const resumed=await checkout(t,voiceArchive(c.e));
  assert.equal((await resumed.ask("那12月12日呢？")).id,milk[1]!.fact.id);
  await resumed.ask("今天画画了吗？");
  assert.ok(!(await resumed.ask("那12月8日呢？")).episode?.payment);
  assert.match((await c.ask("12月12日那盒牛奶不是4.50元吗？")).answer,/5 块/);
  assert.equal((await c.ask("12月8日冰淇淋多少钱？")).episode.payment,null);
  assert.equal((await c.ask("12月12日牛奶多少钱？","happening-tried-milk")).episode.payment,null);
});

test("跨年查询只对省略的年份推断上一年，明确错误日期拒绝联想",async t=>{
  const {e}=await checkout(t,"unmarked");
  const rows=experiences(storyView(e),e.nowMs);
  const jan=Date.UTC(2027,0,1);
  const paid=(date:string)=>{
    const words=date+"买的草莓牛奶多少钱？";
    const row=purchaseFor(rows,words,jan,undefined);
    return row&&paymentAt(e.historyBetween.bind(e),rows,row,words,jan,false,false)?.slip.paid;
  };
  for (const [price,dates] of [
    [4,["12月8日","去年12月8日","2026.12.08"]],[5,["2026年12月12日","12月12号"]],
    [undefined,["12月9日","2027年12月12日","2025年12月8日","1月1日","8号"]]
  ] as const) for (const date of dates) assert.equal(paid(date),price,date);
});

test("没有订阅报信：一张经历也能查真实的两笔成交，查询不制造新经历",async t=>{
  const {e,ask}=await checkout(t,"unmarked");
  const milk=()=>experiences(storyView(e),e.nowMs).filter(r=>r.action==="milk");
  const original=milk();
  assert.equal(original.length,1);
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
  for(const question of ["昨天牛奶花了几块？","昨天买新鲜食材花了多少钱？","诗织买牛奶比上次贵了吗？"]){
    const {episode}=await ask(question);
    assert.equal(episode.payment,null);
    assert.ok(!episode.comparePrice);
  }
  assert.deepEqual(milk().map(m=>m.fact.id),original.map(m=>m.fact.id));
});

test("等待下次真实成交才报信；不擅自降价、替同学购买或添加购买任务",async t=>{
  const {e,ask}=await checkout(t,"ordinary");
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
  forkSave(e,town.restore);
});

test("同一个报信承诺，付款前、付款后和主动送达后三条读档路径互不污染",async t=>{
  const {e,ask}=await checkout(t,"beforeSecond");
  const plan=moment(e,"episode-follow")!;
  const old=voiceArchive(e);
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
  const next=town.restore(old),run=bindMioSession(next,town);
  t.after(()=>run.close());
  await run.advance(at(12,14,6)-next.nowMs);
  const rows=experiences(storyView(next),next.nowMs);
  const reports=rows.filter(r=>r.promised===plan.id);
  assert.equal(reports.length,1);
  const row=reports[0]!;
  assert.equal(row.action,"milk");assert.ok(row.earlier?.includes(waiting.fact.id));
  assert.ok(!rows.some(r=>r.waiting===plan.id));
  const question=await checkout(t,"returned");
  const ans=await question.ask("你上次说好买牛奶要告诉我的 怎么样啦");
  assert.equal(ans.episode.promisedAt,"12月8日 18:14");
  assert.equal(ans.episode.reportBack,true);
  assert.equal(ans.episode.paidWhen,"12月12日 13:52");
  await run.advance(at(12,18,20)-next.nowMs);
  const read=forkSave(next,town.restore);
  const state=interactionView(read),news=Object.values(state.turns).filter(turn=>turn.opening===row.fact.id);
  assert.equal(news.length,1);
  delivered(state,news[0]!);
  assert.equal(news[0]!.input,null);
  assert.ok(news[0]!.at>row.fact.at);
  assert.match(news[0]!.reply!.text,/草莓牛奶.*4 块.*5 块.*多花了 1 块/);
  assert.equal(experiences(storyView(e),e.nowMs).filter(r=>r.promised===plan.id).length,0);
});
