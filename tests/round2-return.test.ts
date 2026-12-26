import test from "node:test";
import assert from "node:assert/strict";
import { DAY_MS } from "../src/core/clock.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { offlineReviewBook } from "../src/player/offline-review.ts";
import type { ArchiveEntry } from "../src/core/world.ts";

test("暂停、休眠、跨月、读档和重复恢复都不补算，也不凭空多出回顾",async()=>{
  let wall=Date.UTC(2026,11,6,18);
  const w=playerRuntime(new Date(wall),()=>0,undefined,false,true,undefined,()=>wall);
  try{
    assert.equal(w.returnReview,undefined);
    assert.throws(()=>w.submit({type:"rate",channel:"offline",rate:1}));w.submit({type:"pause",paused:true});
    w.suspend();wall+=DAY_MS;await w.resume();assert.equal(w.returnReview,undefined);
    const original=w.save();w.submit({type:"pause",paused:false});
    const from=w.observe().time,before=w.save();w.suspend();wall+=31*DAY_MS;await w.resume();
    assert.equal(w.observe().time,from);assert.equal(w.save(),before);
    await w.resume();assert.equal(w.returnReview,undefined);assert.equal(w.save(),before);
    w.load(original);assert.equal(w.returnReview,undefined);await w.interact(g=>g.advance(DAY_MS));assert.equal(w.returnReview,undefined);
  }finally{w.close();}
});
test("同一段暂停后的补算维持起点，回顾不报告旧日记、普通行动或非公开事件",()=>{
  const history=offlineReviewBook();
  const entries:ArchiveEntry[]=[{kind:"note",id:"life.action",payload:"喝水",atMs:3},{kind:"note",id:"life.experience",payload:"未知",visibility:"transparent",atMs:4}];
  history.begin(1,()=>["a"]);history.begin(3,()=>["a","b"]);assert.equal(history.card,undefined);
  history.complete(4,()=>["a","b","c"],(from,to)=>{assert.deepEqual([from,to],[2,4]);return entries;});
  assert.deepEqual(history.card,{from:1,through:4,moments:[],diaries:2});
  history.clear();history.begin(5,()=>[]);history.complete(5,()=>[],()=>{throw Error("no range");});assert.equal(history.card,undefined);
});
