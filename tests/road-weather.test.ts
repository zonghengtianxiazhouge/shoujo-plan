import assert from "node:assert/strict";
import test from "node:test";
import {RoadWeather} from "../src/life3d/road-weather.ts";

const exampleTime=1_796_646_360_000;
test("rain reaches its physical road and persists before draining when weather changes",()=>{
 const w=new RoadWeather();
 assert.equal(w.update("street.glb",exampleTime,false),0);
 assert.equal(w.update("street.glb",exampleTime,true),0);
 const charged=w.update("street.glb",exampleTime+18_000,true);
 assert.ok(charged>.97);
 assert.equal(w.update("street.glb",exampleTime+18_000,false),charged);
 assert.ok(w.update("street.glb",exampleTime+21_000,false)>.8);
 assert.ok(w.update("street.glb",exampleTime+108_000,false)<.015);
});
test("logical neighbourhood and commerce use a shared physical road",()=>{
 const w=new RoadWeather();
 const neighbourhood="street.glb",commerce="street.glb";
 const wet=w.update(neighbourhood,exampleTime,true);
 assert.equal(wet,.89);assert.equal(w.value(commerce),wet);
 w.update(commerce,exampleTime+5_000,true);
 assert.ok(w.value(neighbourhood)>.89);
 assert.equal(w.value("field.glb"),0);
});
test("archived clear save may not inherit active rain, even via a room with no asphalt",()=>{
 const w=new RoadWeather();
 assert.equal(w.update("field.glb",exampleTime,true),.89);
 w.loaded();
 assert.equal(w.update(undefined,exampleTime+86_400_000,false),0);
 assert.equal(w.update("field.glb",exampleTime+86_400_000,false),0);
 assert.equal(w.entry,"load-detached");
});
test("same timestamp same weather import never restarts wetness",()=>{
 const w=new RoadWeather();
 w.update("field.glb",exampleTime,true);
 const original=w.update("field.glb",exampleTime+5_100,true);
 w.loaded();
 assert.equal(w.update("field.glb",exampleTime+5_100,true),original);
 assert.equal(w.entry,"load-continuous");
});
test("actual play at fast rate does not trigger archived-load rules",()=>{
 const w=new RoadWeather();
 w.update("street.glb",exampleTime,true);
 const wet=w.update("street.glb",exampleTime+60_000,true);
 assert.ok(wet>.99);
 assert.ok(w.update("street.glb",exampleTime+260_000,false)>.99);
 assert.equal(w.entry,"continuous");
});
test("rewinding timeline clears stale road state",()=>{
 const w=new RoadWeather();
 w.update("street.glb",exampleTime,true);
 w.update("street.glb",exampleTime+5_000,true);
 assert.equal(w.update("street.glb",exampleTime-5_000,false),0);
});
