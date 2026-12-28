import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { counterSlip, recentPayments } from "../src/content/town/counter-slip.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { economy } from "../src/content/town/stock.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { forkSave } from "./fixtures/world-contract.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,errands as town } from "./fixtures/lived-stories.ts";

async function shopUntil(when:number) {
  const e=town.start(20261206,"aoniwa"),session=bindMioSession(e,town);
  try {await session.advance(when-e.nowMs);}
  finally {session.close();}
  return forkSave(e,town.restore);
}

test("实付按成交、扣款、入袋与亲历凭据还原，缺证或篡改不能用标价填空",async()=>{
  const read=await shopUntil(at(8,18,14)),history=read.historyBetween.bind(read);
  const rows=experiences(storyView(read),read.nowMs);
  const milk=rows.find(r=>r.label==="happening-tried-milk")!;
  assert.equal(economy.offers.milk!.price,5);
  assert.deepEqual(rows.flatMap(row=>counterSlip(history,row)??[]),[
    {shop:"小麦之家面包房",item:"四片装厚切面包",paid:4},
    {shop:"小镇超市",item:"三餐份基础食材",paid:15},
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
  for (const edit of [{actors:["shiori"]},{place:"bookstore"}])
    assert.equal(counterSlip(history,{...milk,fact:{...milk.fact,...edit}}),undefined);
  assert.equal(counterSlip(history,milk)?.paid,4);
});

test("同一次去书店临时闭店，只有成交的世界能读到小说小票",async t=>{
  const open=await shopUntil(at(7,18,20));
  const books=(world:typeof open)=>experiences(storyView(world),world.nowMs)
    .filter(r=>r.thread==="book").flatMap(r=>counterSlip(world.historyBetween.bind(world),r)??[]);
  assert.deepEqual(books(open),[]);
  for (const closed of [true,false]) {
    const e=forkSave(open,town.restore),session=bindMioSession(e,town);
    t.after(()=>session.close());
    if (closed) sendLifeInput(e,{type:"environment",place:"bookstore",closed:true});
    await session.advance(at(7,18,39)-e.nowMs);
    assert.deepEqual(books(e),closed?[]:[{shop:"镇上书店",item:"推理小说",paid:35}]);
  }
  assert.deepEqual(books(open),[]);
});

test("一次手账两次付款：按成交毫秒划分最近两张票，不能从上次补齐本次缺证",async()=>{
  const read=await shopUntil(at(12,14,6)),history=read.historyBetween.bind(read);
  const rows=experiences(storyView(read),read.nowMs);
  const milk=rows.filter(r=>r.action==="milk");
  assert.equal(milk.length,1);
  const first=milk[0]!,before={at:first.fact.at,paid:4};
  const second=history(at(12,13),read.nowMs,new Set(["life.stock"])).find(e=>{
    const p=e.payload;
    return p&&typeof p==="object"&&!Array.isArray(p)&&p.id==="milk"&&p.source==="sale";
  })!.atMs;
  for(const [cutoff,expected] of [
    [before.at-1,undefined],[before.at,{latest:before,previous:undefined}],
    [second-1,{latest:before,previous:undefined}],[second,{latest:{at:second,paid:5},previous:before}]
  ] as const) assert.deepEqual(recentPayments(history,first,cutoff),expected);
  assert.equal(recentPayments((...args)=>history(...args).filter(e=>e.atMs!==second||e.id!=="life.resource"),
    first,read.nowMs),undefined);
  assert.deepEqual(counterSlip(history,first),{shop:"街角便利店",item:"草莓牛奶",paid:4});
});
