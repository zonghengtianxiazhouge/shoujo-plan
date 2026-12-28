import assert from "node:assert/strict";
import test from "node:test";
import {RoadWeather} from "../src/life3d/road-weather.ts";

const exampleTime=1_796_646_360_000;
const street="street.glb",field="field.glb";

test("两片街区共用一份路面；雨停后按经过的秒数排水，不按绘制帧数",()=>{
 const w=new RoadWeather();
 const neighbourhood=street,commerce=street;
 assert.equal(w.update(neighbourhood,exampleTime,false),0);
 assert.equal(w.update(commerce,exampleTime,true),0);
 const rain=w.update(commerce,exampleTime+18_000,true);
 assert.ok(rain>.97);
 assert.equal(w.value(neighbourhood),rain);
 assert.equal(w.value(field),0);
 for(const seconds of [0,3,3,15,90]){
  const actual=w.update(neighbourhood,exampleTime+18_000+seconds*1000,false);
  assert.ok(Math.abs(actual-rain*Math.exp(-seconds/20))<1e-12);
  assert.equal(w.value(commerce),actual);
 }
});

for(const [imported,elapsed,rain,expected] of [
 [false,260_000,false,"continuous"],
 [true,0,true,"load-continuous"],
 [true,120_000,false,"load-continuous"],
 [true,120_001,false,"load-detached"],
 [true,86_400_000,false,"load-detached"],
 [true,86_400_000,true,"load-continuous"],
] as const)test("路面记忆："+expected+"，间隔 "+elapsed+"ms",()=>{
 const w=new RoadWeather();
 assert.equal(w.update(field,exampleTime,true),.89);
 const start=exampleTime+(imported?5100:60_000);
 const wet=w.update(field,start,true);
 assert.ok(wet>(imported?.89:.99));
 if(imported)w.loaded();
 const time=start+elapsed;
 assert.equal(w.update(undefined,time,rain),0);
 const value=w.update(field,time,rain);
 assert.equal(w.entry,expected);
 if(expected==="load-detached")assert.equal(value,0);
 else if(!elapsed)assert.equal(value,wet);
 else assert.ok(value>.99);
});

test("倒退和退出都要清空所有路面，重新进入按当前天气初始化",()=>{
 const w=new RoadWeather();
 for(const map of [field,street])w.update(map,exampleTime,true);
 assert.equal(w.update(street,exampleTime-5_000,false),0);
 assert.equal(w.value(field),0);
 w.update(field,exampleTime,true);w.loaded();w.clear();
 assert.equal(w.entry,"new");
 assert.equal(w.value(field),0);
 assert.equal(w.update(street,exampleTime,true),.89);
 assert.equal(w.entry,"initial");
});
