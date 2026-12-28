import assert from "node:assert/strict";
import test from "node:test";
import { places } from "../src/content/town/map.ts";
import { createOverview } from "../src/player/atlas-image.ts";
import { TOWN_SITES } from "../src/player/town-map-layout.ts";
import { TOWN_TERRAIN_SVG, TOWN_ROADS_SVG, TOWN_BUILDINGS_SVG } from "../src/player/town-map-art.ts";

function bitmap(id:number,releases:number[]):ImageBitmap{
  return {width:1600,height:900,close(){releases.push(id);}};
}
test("地图预热、观察、散步共享同一底图；空闲临界点重入取消释放",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const released:number[]=[];
  let count=0;
  const images=createOverview(async()=>bitmap(++count,released));
  images.prepare();
  const first=images.open(),walk=images.open(),plate=await first.image;
  first.release();first.release();t.mock.timers.tick(30_000);
  assert.equal(await walk.image,plate);
  walk.release();
  for(const elapsed of [1,15000,29999]){
    t.mock.timers.tick(elapsed);
    const visit=images.open();
    t.mock.timers.tick(30_000);
    assert.equal(await visit.image,plate);
    assert.deepEqual(released,[]);
    visit.release();
  }
  t.mock.timers.tick(30_000);await Promise.resolve();
  assert.deepEqual(released,[1]);
  const fresh=images.open();assert.notEqual(await fresh.image,plate);
  fresh.release();assert.equal(count,2);
});

test("解码失败重试后，已过期的异步解码即使更晚完成也只释放旧图",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const released:number[]=[];
  let settle!:(value:ImageBitmap)=>void,calls=0;
  const delayed=new Promise<ImageBitmap>(resolve=>{settle=resolve;});
  const images=createOverview(()=>{
    switch(++calls){
      case 1:return Promise.reject(Error("decode"));
      case 2:return delayed;
      default:return Promise.resolve(bitmap(3,released));
    }
  });
  images.prepare();
  const bad=images.open();await assert.rejects(bad.image,/decode/);
  const retry=images.open();bad.release();retry.release();t.mock.timers.tick(30_000);
  const newest=images.open(),plate=await newest.image;
  settle(bitmap(2,released));await delayed;
  const again=images.open();
  assert.equal(await again.image,plate);
  assert.deepEqual(released,[2]);assert.equal(calls,3);
  newest.release();again.release();t.mock.timers.tick(30_000);await Promise.resolve();
  assert.deepEqual(released,[2,3]);
});

test("手账明信片的地点全在静态画布内，图层不伪装成交互地图",()=>{
  for(const site of Object.keys(places)){
    const point=TOWN_SITES[site];assert.ok(point,site);
    for(const [value,max] of [[point.x,1600],[point.y,900]] as const)
      assert.ok(Number.isFinite(value)&&value>=0&&value<=max,site);
  }
  const layers={roads:TOWN_ROADS_SVG,terrain:TOWN_TERRAIN_SVG,buildings:TOWN_BUILDINGS_SVG};
  for(const [name,markup] of Object.entries(layers)){
    assert.match(markup,/<path\b/,name);
    assert.doesNotMatch(markup,/NaN|undefined|data-map-building|tabindex=|role="button"/,name);
  }
});
