import test from "node:test";
import assert from "node:assert/strict";
import { DAY_MS } from "../src/core/clock.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { offlineReviewBook } from "../src/player/offline-review.ts";
import type { ArchiveEntry } from "../src/core/world.ts";

test("暂停或走时中休眠都不推进；重复唤醒、读档与正常跨日不虚构回顾",async()=>{
  let wall=Date.UTC(2026,11,6,18);
  const w=playerRuntime(new Date(wall),()=>0,undefined,false,true,undefined,()=>wall);
  try{
    assert.throws(()=>w.submit({type:"rate",channel:"offline",rate:1}));
    const root=w.save();
    for(const paused of [true,false]){
      w.submit({type:"pause",paused});
      const before=w.save(),time=w.observe().time;
      w.suspend();wall+=(paused?1:31)*DAY_MS;
      for(let i=0;i<2;i++){
        await w.resume();
        assert.equal(w.observe().time,time);assert.equal(w.save(),before);assert.equal(w.returnReview,undefined);
      }
    }
    w.load(root);assert.equal(w.returnReview,undefined);
    await w.interact(g=>g.advance(DAY_MS));assert.equal(w.returnReview,undefined);
  }finally{w.close();}
});

test("多段补算只从第一次离开的下一刻计，复位后零时长段不读档案",()=>{
  const book=offlineReviewBook();
  const privateAndRoutine:ArchiveEntry[]=[
    {kind:"note",atMs:3,id:"life.action",payload:"喝水"},
    {kind:"note",atMs:4,id:"life.experience",payload:"私密",visibility:"transparent"}];
  const ranges:number[][]=[];
  book.begin(1,()=>["昨天"]);book.begin(3,()=>["昨天","今天"]);
  assert.equal(book.card,undefined);
  book.complete(4,()=>["昨天","今天","明天"],(from,end)=>{ranges.push([from,end]);return privateAndRoutine;});
  assert.deepEqual(book.card,{from:1,through:4,moments:[],diaries:2});
  book.clear();book.begin(5,()=>[]);
  book.complete(5,()=>[],(from,end)=>{ranges.push([from,end]);return [];});
  assert.deepEqual(ranges,[[2,4]]);assert.equal(book.card,undefined);
});
