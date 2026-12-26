import {test} from "node:test";
import assert from "node:assert/strict";
import {Group,Mesh,MeshBasicMaterial,BoxGeometry,Texture} from "three";
import {release,retained} from "../src/life3d/assets.ts";

test("an exploration visit releases its own props without touching the actor buffers or textures",()=>{
  const map=new Texture(),geometry=new BoxGeometry(),original=new MeshBasicMaterial({map});
  const observer=new Mesh(geometry,original),kept=retained(observer);
  const visit=new Group(),paint=new MeshBasicMaterial({map}),prop=new BoxGeometry();
  visit.add(new Mesh(geometry,paint),new Mesh(prop,original));
  const events:string[]=[];
  geometry.addEventListener("dispose",()=>events.push("body"));
  map.addEventListener("dispose",()=>events.push("portrait"));
  original.addEventListener("dispose",()=>events.push("observer"));
  prop.addEventListener("dispose",()=>events.push("prop"));
  paint.addEventListener("dispose",()=>events.push("paint"));
  release(visit,kept);
  assert.deepEqual(events,["prop","paint"]);
});
