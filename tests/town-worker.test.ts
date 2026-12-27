import test from "node:test";
import assert from "node:assert/strict";
import {sceneSight,type SightMap} from "../src/life3d/walk/sight-cones.ts";

test("城镇 Worker 分开处理原有法线数组和持续的镜头查询；回传不移交驻留地图",async t=>{
 const prior=Object.getOwnPropertyDescriptor(globalThis,"self");
 const received:unknown[]=[];
 const worker={
  onmessage:undefined as ((event:{data:unknown})=>void)|undefined,
  postMessage(result:unknown,options:StructuredSerializeOptions){
   assert.equal(options.transfer?.length,1);
   received.push(structuredClone(result,options));
  },
 };
 Object.defineProperty(globalThis,"self",{value:worker,configurable:true});
 t.after(()=>{if(prior)Object.defineProperty(globalThis,"self",prior);else Reflect.deleteProperty(globalThis,"self");});
 await import("../src/life3d/walk/town-worker.ts");
 const query=(data:unknown)=>worker.onmessage!({data});
 const position=new Float32Array([0,0,0,1,0,0,0,1,0]),index=new Uint16Array([0,1,2]);
 query([{position,index}]);
 assert.deepEqual(received.shift(),[new Float32Array([0,0,1,0,0,1,0,0,1])]);
 const map:SightMap={
  boxes:new Float32Array([0,0,-4,.1,.1,.1]),
  blocks:[{x:0,y:0,z:0,yaw:0,panels:[{center:[0,0,0],u:[1,0,0],v:[0,1,0],normal:[0,0,1],w:2,h:2}]}],
 };
 query(map);
 assert.equal(received.length,0);
 for(const z of [5,-1,5]){
  const eye=[0,0,z];query({eye});
  assert.deepEqual(received.shift(),{eye,hidden:new Uint8Array([z>0?1:0])});
  assert.equal(map.boxes.length,6);
 }
 // The extended query shares one transferred buffer, even when the
 // visibility mask is only one byte. The resident scene stays usable.
 const eye:[number,number,number]=[0,0,5];
 query({eye,moving:true});
 const reply=received.shift() as ReturnType<typeof sceneSight>;
 assert.deepEqual(reply,{eye,...sceneSight(map,eye)});
 assert.equal(reply.walls.length,20);
 assert.equal(reply.hidden.buffer,reply.walls.buffer);
 assert.equal(reply.hidden.byteOffset,reply.walls.byteLength);
 query({eye});
 assert.deepEqual(received.shift(),{eye,hidden:new Uint8Array([1])});
});
