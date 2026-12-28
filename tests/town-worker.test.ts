import test from "node:test";
import assert from "node:assert/strict";
import {sceneSight,type SightMap,type Point3} from "../src/life3d/walk/sight-cones.ts";

test("城镇 Worker 分开处理原有法线数组和持续的镜头查询；回传不移交驻留地图",async t=>{
 const prior=Object.getOwnPropertyDescriptor(globalThis,"self");
 const received:unknown[]=[];
 const transfers:number[]=[];
 const worker={
  onmessage:undefined as ((event:{data:unknown})=>void)|undefined,
  postMessage(result:unknown,options:StructuredSerializeOptions){
   transfers.push(options.transfer!.length);
   received.push(structuredClone(result,options));
  },
 };
 Object.defineProperty(globalThis,"self",{value:worker,configurable:true});
 t.after(()=>{if(prior)Object.defineProperty(globalThis,"self",prior);else Reflect.deleteProperty(globalThis,"self");});
 await import("../src/life3d/walk/town-worker.ts");
 const send=(data:unknown)=>worker.onmessage!({data});
 const request=(data:unknown)=>{
  send(data);
  assert.equal(received.length,1);
  return received.shift();
 };
 send({eye:[0,0,5]});
 assert.equal(received.length,0);
 const position=new Float32Array([0,0,0,1,0,0,0,1,0]),index=new Uint16Array([0,1,2]);
 assert.deepEqual(request([{position,index}]),[new Float32Array([0,0,1,0,0,1,0,0,1])]);
 const map:SightMap={
  boxes:new Float32Array([0,0,-4,.1,.1,.1]),
  blocks:[{x:0,y:0,z:0,yaw:0,panels:[{center:[0,0,0],u:[1,0,0],v:[0,1,0],normal:[0,0,1],w:2,h:2}]}],
 };
 send(map);
 assert.equal(received.length,0);
 const normals=request([{position,index},{position,index:new Uint32Array([2,1,0])}]) as Float32Array[];
 assert.deepEqual(normals.map(row=>[row[2],row[5],row[8]]),[[1,1,1],[-1,-1,-1]]);
 assert.deepEqual(transfers.splice(0),[1,2]);
 for(const [z,moving] of [[5,false],[-1,false],[5,false],[5,true],[5,false]] as const){
  const eye:Point3=[0,0,z];
  const answer=request(moving?{eye,moving}:{eye}) as ReturnType<typeof sceneSight>;
  if(moving){
   assert.deepEqual(answer,{eye,...sceneSight(map,eye)});
   assert.equal(answer.walls.length,20);
   assert.equal(answer.hidden.buffer,answer.walls.buffer);
   assert.equal(answer.hidden.byteOffset,answer.walls.byteLength);
  }else assert.deepEqual(answer,{eye,hidden:new Uint8Array([Number(z>0)])});
  assert.equal(map.boxes.length,6);
 }
 send({...map,blocks:[]});
 const eye=[0,0,5];
 assert.deepEqual(request({eye}),{eye,hidden:new Uint8Array([0])});
 assert.deepEqual(transfers,[1,1,1,1,1,1]);
});
