import assert from "node:assert/strict";
import test from "node:test";
import { places } from "../src/content/town/map.ts";
import { createOverview } from "../src/player/atlas-image.ts";
import { TOWN_SITES } from "../src/player/town-map-layout.ts";
import { TOWN_TERRAIN_SVG, TOWN_ROADS_SVG, TOWN_BUILDINGS_SVG } from "../src/player/town-map-art.ts";

test("地图预热与观察、散步共用一次解码；最后关页后才计空闲释放", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  let reads=0,closed=0;
  const overview=createOverview(async () => {
    reads++;return {close(){closed++;}} as ImageBitmap;
  });
  overview.prepare();
  const observe=overview.open(),walk=overview.open();
  observe.release();observe.release();
  assert.equal(await walk.image,await observe.image);
  t.mock.timers.tick(30_000);
  assert.equal(closed,0);
  walk.release();
  t.mock.timers.tick(29_999);
  const again=overview.open();
  t.mock.timers.tick(2);
  assert.equal(await again.image,await walk.image);
  assert.equal(reads,1);
  assert.equal(closed,0);
  again.release();
  t.mock.timers.tick(30_000);
  await Promise.resolve();
  assert.equal(closed,1);
  const fresh=overview.open();
  assert.notEqual(await fresh.image,await again.image);
  fresh.release();
  assert.equal(reads,2);
});

test("底图解码失败可重试；过期后迟到的结果只释放自己", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  let finish!:(bitmap:ImageBitmap)=>void;
  const late=new Promise<ImageBitmap>(resolve=>{finish=resolve;});
  let reads=0,closed=0;
  const live:ImageBitmap={width:1,height:1,close(){assert.fail("新地图仍在使用");}};
  const overview=createOverview(()=>{
    reads++;
    if(reads===1)return Promise.reject(Error("decode"));
    return reads===2?late:Promise.resolve(live);
  });
  overview.prepare();
  const failed=overview.open();
  await assert.rejects(failed.image,/decode/);
  const retry=overview.open();
  failed.release();
  retry.release();
  t.mock.timers.tick(30_000);
  const next=overview.open();
  finish({close(){closed++;}} as ImageBitmap);
  assert.equal(await next.image,live);
  assert.equal(closed,1);
  next.release();
  assert.equal(reads,3);
});

test("手账缺少照片时，地点能在静态插图上裁切；图层没有路线或交互控件", () => {
  for(const id of Object.keys(places)){
    const p=TOWN_SITES[id];
    assert.ok(p&&p.x>=0&&p.x<=1600&&p.y>=0&&p.y<=900,id);
  }
  for(const layer of [TOWN_TERRAIN_SVG,TOWN_ROADS_SVG,TOWN_BUILDINGS_SVG]){
    assert.match(layer,/<path\b/);
    assert.doesNotMatch(layer,/NaN|undefined|data-map-building|tabindex=|role="button"/);
  }
});
