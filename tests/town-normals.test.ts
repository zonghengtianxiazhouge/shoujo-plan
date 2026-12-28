import test from "node:test";
import assert from "node:assert/strict";
import {BufferAttribute,BufferGeometry,Mesh,Group} from "three";
import {batches,prepareShapes} from "../src/life3d/walk/prepare-shapes.ts";
import {normals,type Surface} from "../src/life3d/walk/town-normals.ts";

test("parallel town batches preserve indexed seams, area weighting and original position buffers",()=>{
  const shapes=Array.from({length:11},(_,i)=>{
    const g=new BufferGeometry();
    g.setAttribute("position",new BufferAttribute(new Float32Array([0,0,0,1,0,0,0,i+1,0,0,0,2,0,0,0]),3));
    const Index=i%2?Uint16Array:Uint32Array;
    g.setIndex(new BufferAttribute(new Index([0,1,2,0,2,3,4,4,4]),1));
    return g;
  });
  for(const count of [1,3,6]){
    const jobs=batches(shapes,count);
    const sizes=jobs.map(j=>j.meshes.length);
    if(count===3)assert.deepEqual(sizes,[4,4,3]);
    assert.equal(sizes.reduce((total,n)=>total+n,0),shapes.length);
    assert.deepEqual(new Set(jobs.flatMap(j=>j.meshes)),new Set(shapes));
    for(const job of jobs)for(const [i,surface] of job.data.entries()){
      const shape=job.meshes[i]!;
      const original=shape.getAttribute("position").array.slice();
      const expected=shape.clone();expected.computeVertexNormals();
      const normal=normals(structuredClone(surface));
      assert.deepEqual(normal,expected.getAttribute("normal").array);
      assert.equal(original.byteLength,60);
      assert.deepEqual(shape.getAttribute("position").array,original);
    }
  }
});

test("no workers: use the original non-indexed geometry path, including shared meshes",async()=>{
  const root=new Group(),g=new BufferGeometry();
  g.setAttribute("position",new BufferAttribute(new Float32Array([0,0,0,1,0,0,0,1,0]),3));
  const reversed=g.clone().setIndex([0,2,1]);
  root.add(new Mesh(g),new Mesh(g),new Mesh(reversed));
  const stats=await prepareShapes(root);
  assert.equal(stats.workers,0);
  const at=(geometry:BufferGeometry)=>[0,1,2].map(i=>geometry.getAttribute("normal").getZ(i));
  assert.deepEqual([at(g),at(reversed)],[[1,1,1],[-1,-1,-1]]);
});

test("town kernel rounds every triangle contribution like Three.js, including cancellation and isolated vertices",()=>{
  const position=new Float32Array([
    1.1,-.7,.125, 8.1,-37.14,12.31, 4.4,1.82,-.97, -.143,.018,.382,
    0,0,0, 1.1,-.7,.125,
  ]);
  const triangles=[0,2,1, 0,1,3, 0,1,2, 3,0,1, 3,3,1, 5,1,2];
  for(const order of [triangles,triangles.slice().reverse()])for(const Index of [Uint16Array,Uint32Array]){
    const index=new Index(order);
    const g=new BufferGeometry();
    g.setAttribute("position",new BufferAttribute(position,3));
    g.setIndex(new BufferAttribute(index,1));
    g.computeVertexNormals();
    assert.deepEqual(normals({position,index}),g.getAttribute("normal").array);
  }
});

for(const failure of ["none","missing","truncated"])
test("双 Worker 传输后共享索引仍可用于主线程重算："+failure,async t=>{
  let stopped=0;
  const index=new Uint16Array([0,1,2]);
  const root=new Group();
  const shapes=Array.from({length:4},()=>{
    const g=new BufferGeometry();
    g.setAttribute("position",new BufferAttribute(new Float32Array([0,0,0,1,0,0,0,1,0]),3));
    g.setIndex(new BufferAttribute(index,1));
    root.add(new Mesh(g));
    return g;
  });
  const messages:Surface[][]=[];
  class PartialWorker {
    onmessage!:(e:{data:Float32Array[]})=>void;
    postMessage(job:Surface[],transfer:ArrayBuffer[]){
      const received=structuredClone(job,{transfer});
      messages.push(received);
      const output=received.map(normals);
      if(messages.length===2&&failure==="missing")output.pop();
      if(messages.length===2&&failure==="truncated")output[0]=output[0]!.slice(0,-1);
      this.onmessage({data:output});
    }
    terminate(){stopped++;}
  }
  for(const [key,value] of Object.entries({Worker:PartialWorker,location:{protocol:"shoujo:"},navigator:{hardwareConcurrency:4}})){
    const saved=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(saved)Object.defineProperty(globalThis,key,saved);else Reflect.deleteProperty(globalThis,key)});
  }
  const warning=t.mock.method(console,"warn",()=>{});
  assert.equal((await prepareShapes(root)).workers,failure==="none"?2:0);
  assert.equal(warning.mock.callCount(),Number(failure!=="none"));
  assert.equal(stopped,2);
  assert.equal(messages.length,2);
  for(const job of messages){
    assert.equal(job.length,2);
    assert.equal(job[0]!.index,job[1]!.index);
  }
  assert.equal(index.byteLength,6);
  assert.notEqual(messages[0]![0]!.index,messages[1]![0]!.index);
  for(const g of shapes){
    assert.equal(g.getAttribute("position").array.byteLength,36);
    assert.equal(g.getAttribute("normal").getZ(0),1);
  }
});
