import test from "node:test";
import assert from "node:assert/strict";
import { DAY_MS } from "../src/core/clock.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { offlineReviewBook } from "../src/player/offline-review.ts";
import type { ArchiveEntry } from "../src/core/world.ts";

test("只在真实离线补算成功后出现回顾，暂停、在线推进、读档、重复恢复不触发",async()=>{
  let wall=Date.UTC(2026,11,6,18);
  const w=playerRuntime(new Date(wall),()=>0,undefined,false,true,undefined,()=>wall);
  try{
    assert.equal(w.returnReview,undefined);
    w.submit({type:"rate",channel:"offline",rate:1});w.submit({type:"pause",paused:true});
    w.suspend();wall+=DAY_MS;await w.resume();assert.equal(w.returnReview,undefined);
    const original=w.save();w.submit({type:"pause",paused:false});
    const from=w.observe().time;w.suspend();wall+=3*DAY_MS;await w.resume();
    const r=w.returnReview!;assert.equal(r.from,from);assert.equal(r.through,from+3*DAY_MS);
    assert.ok(r.moments.some(m=>m.includes("分组")));assert.ok(r.moments.length<=3);
    assert.equal(r.diaries,w.game!.journal().diaryEntries.length);
    await w.interact(g=>g.drain());const after=w.save();w.dismissReview();await w.resume();assert.equal(w.returnReview,undefined);assert.equal(w.save(),after);
    w.suspend();wall+=60_000;await w.resume();assert.deepEqual(w.returnReview!.moments,[]);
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
