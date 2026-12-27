import assert from "node:assert/strict";
import test from "node:test";
import { characterFrame, view } from "../src/adapters/mind-runner.ts";
import { ledger } from "../src/interaction/mind/memory.ts";
import { log } from "../src/interaction/mind/types.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { scrapbook, scrapbookReader } from "../src/player/scrapbook.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { at, latestTurn, town } from "./fixtures/lived-stories.ts";

const afternoon=at(12,12,20);
const minute=(ms:number)=>ms-ms%60000;
async function saturday(){
  const e=town.start(20261206,"aoniwa"),p=mioPlayer(e,town);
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
  await a.until(at(12,14,15));
  const waiting=writeManualSave(a.e.snapshot());
  assert.deepEqual(a.marked(),[]);
  await a.until(at(12,14,20));
  const before=writeManualSave(a.e.snapshot());
  assert.equal(a.marked().length,1);
  const movie=a.marked()[0]!;
  assert.equal(minute(movie.at),at(12,14,16));
  assert.equal(movie.line,"澪看完了一场电影。");
  assert.equal(movie.point,movie.id);
  assert.deepEqual(movie.gift,{at:afternoon,item:"电影票"});
  assert.ok(!movie.purchase&&!movie.previousPurchase&&!movie.art);
  assert.doesNotMatch(JSON.stringify(movie),/谢谢|收到|花了|余额|divine|movie-ticket/);
  assert.equal(before,writeManualSave(a.e.snapshot()));
  assert.deepEqual(scrapbook(town.restore(readManualSave(before))).flatMap(l=>l.items).filter(i=>i.gift),[movie]);
  const pending=town.restore(readManualSave(waiting));
  assert.ok(!scrapbook(pending).some(l=>l.items.some(i=>i.gift)));
  assert.deepEqual(a.parcels()[0]!.uses,[{id:movie.id,at:movie.at,title:movie.line,leaf:"2026-12-12/电影院"}]);
  await control.until(at(12,14,20));
  assert.deepEqual(control.parcels(),[]);
  assert.ok(!control.all().some(i=>i.line===movie.line||i.gift));

  // The event and provenance come from her own record, not a canned answer.
  const question="那场电影后来怎么样了？";
  const record=(e:typeof a.e)=>ledger(view(e),town.config.life,"lead",log(e));
  for(const e of [a.e,pending,control.e]){
    const events=record(e);
    const tickets=events.filter(s=>s.tag==="unexpected"&&s.text.includes("电影票"));
    assert.equal(tickets.length,e===control.e?0:1);
    for(const ticket of tickets){
      assert.match(ticket.text,/来历不明/);
      assert.doesNotMatch(ticket.text,/你送|神明|买|谢谢/);
    }
    assert.deepEqual(events.filter(s=>s.tag==="movie"&&s.phase==="complete").map(s=>s.at),e===a.e?[movie.at]:[]);
    const point=characterFrame(view(e),town.config.life,{actor:"lead",scene:"voice",key:"voice",
      reason:"来话",incoming:[question],pointedAt:movie.id}).data.指给你看;
    if(e===a.e){
      assert.match(point!,/看完.*电影/);
      assert.doesNotMatch(point!,/你送|赠|买|谢谢/);
    }else assert.equal(point,undefined);
  }
  for(const input of [question,"看完了吗？","那张票是谁给你的？"]){
    const response=await a.ask(input,input===question?movie.id:undefined);
    const turn=latestTurn(a.e);
    assert.equal(turn.input,input);
    assert.equal(turn.reply?.mode,"mock");
    assert.equal(response.text,"这句我没接上。你换个说法？");
    const reply=record(a.e).find(s=>s.id===turn.id+"-out");
    assert.ok(reply?.example&&!reply.chosen);
  }
  a.close();control.close();
});

test("收到不算用完：咖啡厅当天、做饭隔天，都只在真的用掉时夹一张纸条",async()=>{
  const save=await saturday();
  for(const [key,item,done] of [
    ["coffee","咖啡厅饮品",at(12,13,8)],
    ["raw-fresh","一顿新鲜食材",at(13,18,58)],
  ] as const){
    const a=play(save);
    a.give(key);await a.until(done-1);
    assert.deepEqual(a.marked(),[]);
    const next=play(writeManualSave(a.e.snapshot()));a.close();
    assert.deepEqual(next.parcels()[0]!.uses,[]);
    await next.until(done+60000);
    assert.equal(next.marked().length,1);
    assert.equal(minute(next.marked()[0]!.at),done);
    assert.deepEqual(next.marked()[0]!.gift,{at:afternoon,item});
    assert.equal(next.parcels()[0]!.uses[0]?.id,next.marked()[0]!.id);
    assert.deepEqual(next.parcels()[0]!.uses.map(u=>u.at),[next.marked()[0]!.at]);
    next.close();
  }
});

test("两次赠予混在一起，或只是送了钱和耳机，不冒认用的是哪一份",async()=>{
  const save=await saturday(),both=play(save),unspent=play(save);
  both.give("movie-ticket");both.give("movie-ticket");
  await both.until(at(12,14,20));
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
