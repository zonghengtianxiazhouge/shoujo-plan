import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { counterSlip } from "../src/content/town/counter-slip.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { economy } from "../src/content/town/stock.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,town } from "./fixtures/lived-stories.ts";

test("货架标五块，实际付四块：小票认那一刻的成交、扣款与取得，不认余额或今日标价",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(8,18,14)-e.nowMs);
  const read=town.restore(readManualSave(writeManualSave(e.snapshot()))),history=read.historyBetween.bind(read);
  const rows=experiences(storyView(read),read.nowMs);
  const milk=rows.find(r=>r.label==="happening-tried-milk")!;
  assert.equal(economy.offers.milk!.price,5);
  assert.deepEqual(rows.flatMap(row=>counterSlip(history,row)??[]),[
    {shop:"小镇超市",item:"一顿基础食材",paid:7},
    {shop:"镇上书店",item:"推理小说",paid:35},
    {shop:"街角便利店",item:"草莓牛奶",paid:4},
  ]);
  for(const missing of ["life.stock","life.resource","life.action","story.fact"]){
    assert.equal(counterSlip((...args)=>history(...args).filter(e=>e.id!==missing),milk),undefined);
  }
  for(const change of [{price:5},{actor:"shiori"},{resource:"pudding"},{serial:0},{phase:"start"},{delta:1}]){
    assert.equal(counterSlip((...args)=>history(...args).map(e=>{
      const a=e.payload;
      return a&&typeof a==="object"&&!Array.isArray(a)&&Object.keys(change)[0]! in a?
        {...e,payload:{...a,...change}}:e;
    }),milk),undefined);
  }
  assert.equal(counterSlip(history,{...milk,fact:{...milk.fact,actors:["shiori"]}}),undefined);
  assert.equal(counterSlip(history,{...milk,fact:{...milk.fact,place:"bookstore"}}),undefined);
  s.close();
});

test("进书店前先留饭钱，没有成交就没有书店小票；从同一进度读回不串",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(7,18,20)-e.nowMs);
  const fork=town.restore(readManualSave(writeManualSave(e.snapshot()))),wait=bindMioSession(fork,town);
  const books=(a:typeof e)=>experiences(storyView(a),a.nowMs).filter(r=>r.thread==="book")
    .flatMap(r=>counterSlip(a.historyBetween.bind(a),r)??[]);
  assert.deepEqual(books(e),[]);
  await wait.say("先把一周的饭钱留出来，剩下够了再买书吧。");
  await wait.advance(at(7,18,39)-fork.nowMs);
  await s.advance(at(7,18,39)-e.nowMs);
  assert.deepEqual(books(e),[{shop:"镇上书店",item:"推理小说",paid:35}]);
  assert.deepEqual(books(fork),[]);
  s.close();wait.close();
});
