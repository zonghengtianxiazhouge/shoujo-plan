import test from "node:test";
import assert from "node:assert/strict";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {rigTracks} from "../src/life3d/rig-tracks.ts";

// Inline GLB: two bones whose names collide after Three's sanitization,
// a shared timeline and both vector and quaternion tracks.
function fixture(){
  const data=new Float32Array([
    0,1.25, 1,2,3,4,5,6, 0,0,0,1,0,1,0,0,
    0, 7,8,9,10,11,12,
  ]);
  const translation={sampler:0,target:{node:0,path:"translation"}};
  const rotation={sampler:1,target:{node:1,path:"rotation"}};
  const scale={sampler:0,target:{node:1,path:"scale"}};
  const linear={input:0,output:1,interpolation:"LINEAR"};
  const spin={input:0,output:2};
  const json={
    asset:{version:"2.0"},scene:0,scenes:[{nodes:[0]}],
    nodes:[{name:"arm.L",children:[1]},{name:"armL"}],
    buffers:[{byteLength:data.byteLength}],
    bufferViews:[[0,8],[8,24],[32,32],[64,28]].map(([byteOffset,byteLength])=>({buffer:0,byteOffset,byteLength})),
    accessors:["SCALAR","VEC3","VEC4","VEC3"].map((type,bufferView)=>({
      type,bufferView,count:2,componentType:5126,...(bufferView===3?{byteOffset:4}:{}),
    })),
    animations:[
      {name:"move",channels:[translation,rotation,scale],samplers:[linear,spin]},
      {channels:[rotation,translation],samplers:[linear,spin]},
      {name:"step",channels:[translation,rotation],samplers:[linear,{...spin,interpolation:"STEP"}]},
      {name:"offset",channels:[translation],samplers:[{input:0,output:3}]},
      {name:"extra",channels:[translation],samplers:[linear],extras:{tag:"retain"}},
      {name:"custom",channels:[{...translation,extensions:{CUSTOM_channel:{}}}],samplers:[linear]},
    ],
  };
  const text=JSON.stringify(json),length=Math.ceil(text.length/4)*4;
  const bytes=Buffer.alloc(28+length+data.byteLength);
  bytes.write("glTF");bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8);
  bytes.writeUInt32LE(length,12);bytes.write("JSON",16);bytes.write(text.padEnd(length),20);
  bytes.writeUInt32LE(data.byteLength,20+length);bytes.write("BIN\0",24+length);
  bytes.set(new Uint8Array(data.buffer),28+length);
  return bytes.buffer;
}

test("packed rig matches stock binding names, timings, values and interpolation; other clips go through Three",async()=>{
  const source=fixture();
  const reference=await new GLTFLoader().parseAsync(source,"");
  const fallback:number[]=[];
  const result=await new GLTFLoader().register(parser=>{
    const original=parser.loadAnimation.bind(parser);
    parser.loadAnimation=index=>{fallback.push(index);return original(index);};
    return rigTracks(parser);
  }).parseAsync(source,"");
  assert.deepEqual(fallback.sort(),[2,3,4,5]);
  assert.equal(result.animations.length,reference.animations.length);
  for(const [index,clip] of result.animations.entries()){
    const expected=reference.animations[index]!;
    assert.equal(clip.name,expected.name);
    assert.equal(clip.duration,expected.duration);
    assert.deepEqual(clip.userData,expected.userData);
    assert.equal(clip.tracks.length,expected.tracks.length);
    for(const [j,t] of clip.tracks.entries()){
      const old=expected.tracks[j]!;
      assert.equal(t.name,old.name);
      assert.equal(t.constructor,old.constructor);
      assert.equal(t.getInterpolation(),old.getInterpolation());
      assert.deepEqual(t.times,old.times);
      assert.deepEqual(t.values,old.values);
    }
  }
  const a=result.animations[0]!.tracks[0]!,b=result.animations[1]!.tracks[1]!;
  assert.equal(a.times,b.times);
  assert.equal(a.values,b.values);
  assert.equal(a.values.buffer,a.times.buffer);
});
