import test,{type TestContext} from "node:test";
import assert from "node:assert/strict";
import {Mesh} from "three";
import {GLTFLoader,type GLTF} from "three/addons/loaders/GLTFLoader.js";
import {loadMio,loadPlace} from "../src/life3d/assets.ts";
import {embeddedScene} from "../src/life3d/embedded-scene.ts";
import {indexRig,type RigIndex} from "../src/life3d/rig-layout.ts";
import {rigTracks} from "../src/life3d/rig-tracks.ts";

function install(t:TestContext,key:string,value:unknown){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key);});
}

// Inline GLB: two bones whose names collide after Three's sanitization,
// a shared timeline and both vector and quaternion tracks.
function fixture(onlyLinear=false,pad=0){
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
  if(onlyLinear)json.animations.length=2;
  return container(json,data.buffer,pad);
}

function container(json:unknown,data:ArrayBuffer,pad=0){
  const text=JSON.stringify(json),length=Math.max(pad,Math.ceil(text.length/4)*4);
  const bytes=Buffer.alloc(28+length+data.byteLength);
  bytes.write("glTF");bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8);
  bytes.writeUInt32LE(length,12);bytes.write("JSON",16);bytes.write(text.padEnd(length),20);
  bytes.writeUInt32LE(data.byteLength,20+length);bytes.write("BIN\0",24+length);
  bytes.set(new Uint8Array(data),28+length);
  return bytes.buffer;
}

for(const linear of [true,false])test("打包骨架对照标准 GLTFLoader，全线性："+linear,async()=>{
  const source=fixture(linear);
  const reference=await new GLTFLoader().parseAsync(source,"");
  const fallback:number[]=[];
  const result=await new GLTFLoader().register(parser=>{
    const original=parser.loadAnimation.bind(parser);
    parser.loadAnimation=index=>{fallback.push(index);return original(index);};
    return rigTracks(parser);
  }).parseAsync(source,"");
  assert.deepEqual(fallback.sort(),linear?[]:[2,3,4,5]);
  sameTracks(result,reference);
});

function timeline({animations}:GLTF){
  return animations.map(({name,duration,userData,tracks})=>({
    name,duration,userData,
    tracks:tracks.map(track=>({
      name:track.name,component:track.constructor,interpolate:track.getInterpolation(),
      times:track.times,values:track.values,
    })),
  }));
}

function sameTracks(result:GLTF,reference:GLTF){
  assert.deepEqual(timeline(result),timeline(reference));
  const [move,duplicate]=result.animations;
  const [translation,turn,scale]=move!.tracks;
  // The two channels of the unnamed clip reuse the rotation and translation
  // in reverse order. Equal contents alone do not establish zero-copy loading.
  for(const [source,index] of [[translation!,1],[turn!,0]] as const){
    const twin=duplicate!.tracks[index]!;
    assert.equal(twin.times,source.times);
    assert.equal(twin.values,source.values);
    assert.equal(source.values.buffer,source.times.buffer);
  }
  assert.equal(scale!.values,translation!.values);
}

test("动作索引保留共用的形变和独立几何视图；跨缓冲或未知扩展交回普通加载",()=>{
  const file=fixture(true),size=new DataView(file).getUint32(12,true);
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(file,20,size)));
  json.meshes=[{primitives:[{mode:0,attributes:{POSITION:3},targets:[{POSITION:1}]}]}];
  json.nodes[0].mesh=0;
  const index=()=>indexRig(new TextEncoder().encode(JSON.stringify(json)).buffer,file.byteLength-size-28);
  const kept=JSON.parse(index()!.text);
  for(const id of [1,3]){
    assert.deepEqual(kept.accessors[id],json.accessors[id]);
    assert.deepEqual(kept.bufferViews[id],json.bufferViews[id]);
  }
  json.bufferViews[3].buffer=1;
  assert.equal(index(),undefined);
  json.bufferViews[3].buffer=0;
  assert.deepEqual(JSON.parse(index()!.text),kept);
  json.extensionsUsed=["CUSTOM_animation"];
  assert.equal(index(),undefined);
  delete json.extensionsUsed;
  assert.deepEqual(JSON.parse(index()!.text),kept);
});

test("动作索引与模型流并行，分块、异常、取消和重试都只读一次，非线性动作回到原解析器",async t=>{
  install(t,"location",new URL("shoujo://game/"));
  const pad=4*1024*1024,source=fixture(true,pad),reference=await new GLTFLoader().parseAsync(source,"");
  let file=source,mode="index",requests=0,stopped=0,warnings=0,cancelled=0;
  const headers:number[]=[];
  t.mock.method(console,"warn",()=>{warnings++;});
  install(t,"Worker",class{
    constructor(){if(mode==="unavailable")throw Error("Worker unavailable");}
    onmessage!:(result:{data:RigIndex|undefined})=>void;
    onmessageerror!:()=>void;
    postMessage(message:{rig:ArrayBuffer;bytes:number},transfer:ArrayBuffer[]){
      const {rig,bytes}=structuredClone(message,{transfer});
      headers.push(rig.byteLength);
      if(["blocked","reading","truncated","trailing"].includes(mode))return;
      if(mode==="failed"){this.onmessageerror();return;}
      const index=indexRig(rig,bytes);
      this.onmessage({data:index&&structuredClone(index,{transfer:[index.channels.buffer,index.spans.buffer]})});
    }
    terminate(){stopped++;}
  });
  t.mock.method(globalThis,"fetch",async()=>{
    requests++;
    const bytes=new Uint8Array(file);
    const body=new ReadableStream({start(out){
      let from=0;
      for(const to of [3,19,21,pad+23,pad+29,bytes.length-(mode==="truncated"?1:0)]){
        out.enqueue(bytes.subarray(from,to));from=to;
        if(mode==="reading"&&to===pad+29)return;
      }
      if(mode==="trailing")out.enqueue(new Uint8Array(1));
      out.close();
    },cancel(){cancelled++;}});
    return new Response(body,mode==="unknown-size"?{}:{headers:{"Content-Length":String(bytes.length)}});
  });

  const accounting=()=>({requests,stopped,warnings,cancelled,headers:headers.length});
  for(const kind of ["index","unknown-size","failed","unavailable","truncated","trailing","blocked","reading","retry","mixed"]){
    file=kind==="mixed"?fixture(false,pad):source;
    mode=kind==="retry"||kind==="mixed"?"index":kind;
    const before=accounting(),read=new AbortController(),pending=loadMio(read.signal);
    switch(kind){
      case "truncated":await assert.rejects(pending,/模型读取不完整/);break;
      case "trailing":await assert.rejects(pending,/模型长度与文件不符/);break;
      case "blocked":case "reading":
        await new Promise<void>(resolve=>setImmediate(resolve));
        read.abort();await assert.rejects(pending,{name:"AbortError"});
        break;
      default:{
        const avatar=await pending;
        sameTracks(avatar,kind==="mixed"?await new GLTFLoader().parseAsync(file,""):reference);
        const first=avatar.parser.json.animations[0];
        if(kind==="index"||kind==="retry")assert.equal(first.first,0);
        else assert.ok(first.samplers,kind);
      }
    }
    const indexed=kind!=="unknown-size"&&kind!=="unavailable";
    if(indexed)assert.equal(headers.at(-1),pad,kind);
    assert.deepEqual(accounting(),{
      requests:before.requests+1,
      headers:before.headers+Number(indexed),
      stopped:before.stopped+Number(indexed),
      warnings:before.warnings+Number(kind==="failed"||kind==="unavailable"),
      cancelled:before.cancelled+Number(kind==="reading"),
    },kind);
  }
});

test("预载：新场景的几何共用原文件，不串用并行读取；共享索引、归一化颜色与 Three 一致",async t=>{
  install(t,"location",new URL("shoujo://game/"));
  const data=new ArrayBuffer(56);
  new Float32Array(data,0,9).set([0,0,0,1,0,0,0,1,0]);
  new Uint8Array(data,36,12).set([0,64,127,255,255,255,255,128,12,24,48,96]);
  new Uint16Array(data,48,3).set([0,1,2]);
  const json={
    asset:{version:"2.0"},scene:0,scenes:[{nodes:[0,1]}],nodes:[{mesh:0},{mesh:1,translation:[1,2,3]}],
    meshes:[0,1].map(()=>({primitives:[{attributes:{POSITION:2,COLOR_0:0},indices:1}]})),
    buffers:[{byteLength:54}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:12},{buffer:0,byteOffset:48,byteLength:6}],
    accessors:[
      {bufferView:1,componentType:5121,count:3,type:"VEC4",normalized:true},
      {bufferView:2,componentType:5123,count:3,type:"SCALAR"},
      {bufferView:0,componentType:5126,count:3,type:"VEC3",min:[0,0,0],max:[1,1,0]},
    ],
  };
  const first=container(json,data),second=container(json,data);
  const files=[first,second];
  t.mock.method(globalThis,"fetch",async()=>{const bytes=files.shift();return {ok:true,arrayBuffer:async()=>bytes};});
  const [a,b,stock]=await Promise.all([
    loadPlace("new.glb"),loadPlace("other.glb"),new GLTFLoader().parseAsync(first,""),
  ]);
  const original=stock.scene.children[0];
  assert.ok(original instanceof Mesh);
  for(const [scene,file] of [[a.scene,first],[b.scene,second]] as const){
    const [left,right]=scene.children;
    assert.ok(left instanceof Mesh&&right instanceof Mesh);
    assert.equal(left.geometry.index,right.geometry.index);
    for(const mesh of [left,right]){
      for(const key of ["position","color","index"]){
        const read=(m:Mesh)=>key==="index"?m.geometry.index!:m.geometry.getAttribute(key);
        const attr=read(mesh),expected=read(original);
        assert.equal(attr.array.buffer,file);
        assert.equal(attr.normalized,expected.normalized);
        assert.deepEqual(attr.array,expected.array);
      }
    }
  }
  for(const invalid of [first.slice(0,-1),fixture()])assert.equal(embeddedScene(invalid,""),undefined);
  json.bufferViews[1]!.byteOffset=32; // Overlap would couple otherwise independent attributes.
  files.push(container(json,data));
  const scene=(await loadPlace("overlap.glb")).scene;
  const mesh=scene.children[0];
  assert.ok(mesh instanceof Mesh);
  assert.notEqual(mesh.geometry.attributes.position!.array.buffer,mesh.geometry.attributes.color!.array.buffer);
  json.bufferViews[1]!.byteOffset=36;
  json.accessors[2]!.count=4; // Reading the next view as vertex data must not mask a bad asset.
  files.push(container(json,data));
  await assert.rejects(loadPlace("broken.glb"),RangeError);
});
