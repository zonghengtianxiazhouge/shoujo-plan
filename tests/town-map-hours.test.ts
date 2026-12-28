import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { MINUTE } from "../src/life/types.ts";
import { townDirectory } from "../src/player/town-view.ts";

test("地图按开门的实际时刻切换，住址无营业时刻，查阅前后进度一致",()=>{
  const town=officialTown(),e=town.start(),start=e.nowMs;
  for(const [offset,open] of [[780*MINUTE-1,false],[780*MINUTE,true],[1500*MINUTE,false]] as const){
    e.advanceVirtual(start+offset-e.nowMs);
    const snapshot=e.snapshot(),directory=townDirectory(e,town.config.life);
    const places=new Map(directory.map(entry=>[entry.id,entry]));
    for(const [id,title] of Object.entries({classroom:"教学楼二层 · 学习",field:"体育运动"})){
      const row=places.get(id)!;
      assert.deepEqual([row.status,row.lines],open?["开放中",title]:["暂未开放",title+"。暂未开放"]);
    }
    assert.deepEqual(places.get("library")?.hours,[475,1050]);
    for(const home of ["room","chinatsu-home","rina-home","shiori-home"]){
      const row=places.get(home)!;
      assert.deepEqual([row.status,row.hours,row.lines],["私人住所",undefined,home==="room"?"居住与休息。私人住所":"私人住所"]);
    }
    assert.equal(places.get("street")?.lines,"");
    assert.doesNotMatch(JSON.stringify(directory),/平方米|明天|设施|普通小说|元|分钟|晨读|\d+:\d+|班主任/);
    assert.deepEqual(e.snapshot(),snapshot);
  }
});
