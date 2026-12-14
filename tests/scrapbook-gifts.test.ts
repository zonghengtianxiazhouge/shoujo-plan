import assert from "node:assert/strict";
import test from "node:test";
import { mioPlayer } from "../src/player/mio.ts";
import { scrapbook, scrapbookReader } from "../src/player/scrapbook.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { at, town } from "./fixtures/lived-stories.ts";

const afternoon=at(12,12,20);
const minute=(ms:number)=>ms-ms%60000;
async function saturday(){
  const e=town.start(20261206,true),p=mioPlayer(e,town);
  await p.advance(afternoon-e.nowMs);
  assert.ok(p.powers().grantCoins);
  p.close();
  return writeManualSave(e.snapshot());
}
function play(save:string){
  const e=town.restore(readManualSave(save)),p=mioPlayer(e,town),read=scrapbookReader(e);
  const all=()=>read().flatMap(l=>l.items);
  const give=(key:string)=>assert.equal(p.performPower({kind:"gift",key,quantity:1}).accepted,true);
  return {e,give,all,parcels:read.parcels,ask:p.say,marked:()=>all().filter(i=>i.gift),until:(when:number)=>p.advance(when-e.nowMs),close:p.close};
}

test("一张电影票：给了没看、看完、回旧档和从未送过分开，赠予不变成购票或澪的致谢",async()=>{
  const save=await saturday(),a=play(save),control=play(save);
  assert.deepEqual(a.parcels(),[]);
  a.give("movie-ticket");
  assert.deepEqual(a.parcels(),[{at:afternoon,item:"电影票",quantity:1,uses:[]}]);
  await a.until(at(12,15,13));
  const waiting=writeManualSave(a.e.snapshot());
  assert.deepEqual(a.marked(),[]);
  await a.until(at(12,15,20));
  const before=writeManualSave(a.e.snapshot());
  assert.equal(a.marked().length,1);
  const movie=a.marked()[0]!;
  assert.equal(minute(movie.at),at(12,15,14));
  assert.equal(movie.line,"澪看完了一场电影。");
  assert.equal(movie.point,movie.id);
  assert.deepEqual(movie.gift,{at:afternoon,item:"电影票"});
  assert.ok(!movie.purchase&&!movie.previousPurchase&&!movie.art);
  assert.doesNotMatch(JSON.stringify(movie),/谢谢|收到|花了|余额|divine|movie-ticket/);
  assert.equal(before,writeManualSave(a.e.snapshot()));
  assert.deepEqual(scrapbook(town.restore(readManualSave(before))).flatMap(l=>l.items).filter(i=>i.gift),[movie]);
  assert.ok(!scrapbook(town.restore(readManualSave(waiting))).some(l=>l.items.some(i=>i.gift)));
  assert.deepEqual(a.parcels()[0]!.uses,[{id:movie.id,at:movie.at,title:movie.line,leaf:"2026-12-12/电影院"}]);
  assert.match((await a.ask("那场电影后来怎么样了？",movie.id)).text,/看完|散场/);
  assert.match((await a.ask("看完了吗？")).text,/看完|看到最后/);
  assert.match((await a.ask("那张票是谁给你的？")).text,/不知道/);
  await control.until(at(12,15,20));
  assert.deepEqual(control.parcels(),[]);
  assert.ok(!control.all().some(i=>i.line===movie.line||i.gift));
  a.close();control.close();
});

test("停下不算用完：咖啡厅当天、做饭隔天，都只在真的用掉时夹一张纸条",async()=>{
  const save=await saturday();
  for(const [key,item,stop,done] of [
    ["coffee","咖啡厅饮品",at(12,13,29),at(12,14,20)],
    ["raw-fresh","一顿新鲜食材",at(14,13,30),at(14,14,3)],
  ] as const){
    const a=play(save);
    a.give(key);await a.until(stop+60000);
    const earlier=a.all().find(i=>minute(i.at)===stop&&i.line.includes("中途停了下来"));
    assert.ok(earlier);
    assert.deepEqual(a.marked(),[]);
    const next=play(writeManualSave(a.e.snapshot()));a.close();
    assert.deepEqual(next.parcels()[0]!.uses,[]);
    await next.until(done+60000);
    assert.equal(next.marked().length,1);
    assert.equal(minute(next.marked()[0]!.at),done);
    assert.deepEqual(next.marked()[0]!.gift,{at:afternoon,item});
    assert.deepEqual(next.all().find(i=>i.id===earlier.id),earlier);
    assert.equal(next.parcels()[0]!.uses[0]?.id,next.marked()[0]!.id);
    const question=key==="coffee"?"那杯后来喝完了吗？":"饭做好了吗？";
    const answer=key==="coffee"?/这回慢慢喝完/:/做好/;
    assert.match((await next.ask(question,earlier.id)).text,answer);
    next.close();
  }
});

test("两次赠予混在一起，或只是送了钱和耳机，不冒认用的是哪一份",async()=>{
  const save=await saturday(),both=play(save),unspent=play(save);
  both.give("movie-ticket");both.give("movie-ticket");
  await both.until(at(12,15,20));
  assert.ok(both.all().some(i=>i.line.includes("看完了一场电影")));
  assert.deepEqual(both.marked(),[]);
  assert.equal(both.parcels().length,2);
  assert.ok(both.parcels().every(g=>!g.uses.length));
  unspent.give("headphones");unspent.give("cny");
  await unspent.until(at(13,13));
  assert.deepEqual(unspent.marked(),[]);
  assert.deepEqual(unspent.parcels().map(g=>g.item),["耳机"]);
  both.close();unspent.close();
});
