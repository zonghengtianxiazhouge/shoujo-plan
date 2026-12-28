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

function reload(e:ReturnType<typeof town.start>){return town.restore(readManualSave(writeManualSave(e.snapshot())));}
const memories=(e:ReturnType<typeof town.start>)=>ledger(view(e),town.config.life,"lead",log(e));

test("同一份周六进度的三种赠礼：收到、尚未用、实际消耗和重读逐条核对",async t=>{
  const initial=await saturday();
  for(const [key,item,time] of [
    ["movie-ticket","电影票",at(12,14,16)],
    ["coffee","咖啡厅饮品",at(12,13,8)],
    ["raw-fresh","一顿新鲜食材",at(13,18,58)]
  ] as const){
    await t.test(item,async()=>{
      const route=play(initial);
      try{
        assert.deepEqual(route.parcels(),[]);
        route.give(key);
        const unopened=[{at:afternoon,item,quantity:1,uses:[]}];
        assert.deepEqual(route.parcels(),unopened);
        await route.until(time-1);
        assert.deepEqual(route.marked(),[]);
        const pending=writeManualSave(route.e.snapshot()),after=play(pending);
        try{
          assert.deepEqual(after.parcels(),unopened);
          const until=key==="movie-ticket"?at(12,14,20):time+60_000;
          await after.until(until);
          const snapshot=writeManualSave(after.e.snapshot()),marked=after.marked();
          assert.equal(marked.length,1);
          const effect=marked[0]!;
          assert.equal(minute(effect.at),time);
          assert.deepEqual(effect.gift,{at:afternoon,item});
          const uses=after.parcels()[0]!.uses;
          assert.deepEqual(uses.map(use=>[use.id,use.at]),[[effect.id,effect.at]]);
          const savedMarks=(engine:typeof route.e)=>scrapbook(engine).flatMap(page=>page.items).filter(row=>row.gift);
          assert.deepEqual(savedMarks(reload(after.e)),marked);
          assert.deepEqual(savedMarks(town.restore(readManualSave(pending))),[]);
          assert.equal(writeManualSave(after.e.snapshot()),snapshot);
          if(key!=="movie-ticket")return;
          assert.deepEqual([effect.line,effect.point,uses[0]?.title,uses[0]?.leaf],["澪看完了一场电影。",effect.id,effect.line,"2026-12-12/电影院"]);
          assert.ok(!effect.purchase&&!effect.previousPurchase&&!effect.art);
          assert.doesNotMatch(JSON.stringify(effect),/谢谢|收到|花了|余额|divine|movie-ticket/);
          const noGift=play(initial),question="那场电影后来怎么样了？";
          try{
            await noGift.until(until);
            assert.deepEqual(noGift.parcels(),[]);
            assert.ok(noGift.all().every(row=>row.line!==effect.line&&!row.gift));
            for(const {e} of [route,after,noGift]){
              const rows=memories(e),tickets=rows.filter(x=>x.tag==="unexpected"&&x.text.includes("电影票"));
              assert.equal(tickets.length,e===noGift.e?0:1);
              for(const event of tickets){
                assert.match(event.text,/来历不明/);assert.doesNotMatch(event.text,/你送|神明|买|谢谢/);
              }
              assert.deepEqual(rows.filter(x=>x.tag==="movie"&&x.phase==="complete").map(x=>x.at),e===after.e?[effect.at]:[]);
              const prompt=characterFrame(view(e),town.config.life,{actor:"lead",scene:"voice",key:"voice",
                reason:"来话",incoming:[question],pointedAt:effect.id}).data.指给你看;
              if(e!==after.e)assert.equal(prompt,undefined);
              else{assert.match(prompt!,/看完.*电影/);assert.doesNotMatch(prompt!,/你送|赠|买|谢谢/);}
            }
          }finally{noGift.close();}
          for(const input of [question,"看完了吗？","那张票是谁给你的？"]){
            const result=await after.ask(input,input===question?effect.id:undefined),turn=latestTurn(after.e);
            assert.deepEqual([turn.input,turn.reply?.mode,result.text],[input,"mock","这句我没接上。你换个说法？"]);
            const line=memories(after.e).find(x=>x.id===turn.id+"-out");
            assert.ok(line?.example&&!line.chosen);
          }
        }finally{after.close();}
      }finally{route.close();}
    });
  }
});

test("两张票不能指认来源，不消耗的耳机和现金也不冒充消费回执",async()=>{
  const initial=await saturday();
  for(const [gifts,labels,end] of [
    [["movie-ticket","movie-ticket"],["电影票","电影票"],at(12,14,20)],
    [["headphones","cny"],["耳机"],at(13,13)]
  ] as const){
    const route=play(initial);
    try{
      gifts.forEach(route.give);
      await route.until(end);
      if(gifts[0]==="movie-ticket")assert.ok(route.all().some(x=>x.line.includes("看完了一场电影")));
      assert.deepEqual(route.marked(),[]);
      assert.deepEqual(route.parcels().map(x=>x.item),labels);
      assert.deepEqual(route.parcels().flatMap(x=>x.uses),[]);
    }finally{route.close();}
  }
});
