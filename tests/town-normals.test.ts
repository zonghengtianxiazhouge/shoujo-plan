import test from "node:test";
import assert from "node:assert/strict";
import {BufferAttribute,BufferGeometry,Mesh,Group} from "three";
import {batches,prepareShapes} from "../src/life3d/walk/prepare-shapes.ts";
import {normals} from "../src/life3d/walk/town-normals.ts";

test("parallel town batches preserve indexed seams, area weighting and original position buffers",()=>{
  const shapes=Array.from({length:11},(_,i)=>{
    const g=new BufferGeometry();
    g.setAttribute("position",new BufferAttribute(new Float32Array([0,0,0,1,0,0,0,i+1,0,0,0,2,0,0,0]),3));
    const Index=i%2?Uint16Array:Uint32Array;
    g.setIndex(new BufferAttribute(new Index([0,1,2,0,2,3,4,4,4]),1));
    return g;
  });
  const jobs=batches(shapes,3);
  assert.deepEqual(jobs.map(j=>j.meshes.length),[4,4,3]);
  assert.equal(new Set(jobs.flatMap(j=>j.meshes)).size,shapes.length);
  for(const job of jobs)job.meshes.forEach((geometry,i)=>{
    geometry.computeVertexNormals();
    const expected=geometry.getAttribute("normal").array;
    assert.deepEqual(normals(structuredClone(job.data[i]!)),expected);
    assert.equal(geometry.getAttribute("position").array.byteLength,60);
  });
});

test("no workers: use the original non-indexed geometry path, including shared meshes",async()=>{
  const root=new Group(),g=new BufferGeometry();
  g.setAttribute("position",new BufferAttribute(new Float32Array([0,0,0,1,0,0,0,1,0]),3));
  root.add(new Mesh(g),new Mesh(g));
  assert.equal((await prepareShapes(root)).workers,0);
  assert.equal(g.getAttribute("normal").getZ(0),1);
});
