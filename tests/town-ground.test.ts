import assert from "node:assert/strict";
import test from "node:test";
import {BufferAttribute,BufferGeometry} from "three";
import {makeGround} from "../src/life3d/walk/ground.ts";
import type {Plan} from "../src/life3d/walk/path.ts";

function shape(values:number[]){
 return new BufferGeometry().setAttribute("position",new BufferAttribute(new Float64Array(values),3));
}
const soil=shape([0,0,0]);

test("同一模型多次放置：旋转、高低层和不同坡度规则仍各算各的",()=>{
 const floor=shape([0,.125,0, 1,.125,0, 0,.125,1]).setIndex([0,1,2]);
 const ramp=shape([0,.0625,0, 1,.125,0, 0,.0625,1]);
 const items:Plan["items"]=[
  ["homeroom",0,0,0,0],["homeroom",8,0,-4,Math.PI/2],
  ["homeroom",0,3.6,0,0],["homeroom",12,7.3,0,0],["homeroom",4,0,0,0],
  ["roadTest",-4,0,0,0],["gate",-8,0,0,0],
 ];
 const geometry=new Map([["ground",soil],["homeroom",floor],["roadTest",ramp],["gate",ramp]]);
 const samples=[
  [.2,.2,0,.125],[8.2,-4.2,0,.125],[8.2,-3.8,0,0],[.2,.2,3.6,3.725],
  [12.2,.2,7.3,7.3],[4.2,.2,0,.125],[-3.75,.25,0,.078125],[-7.75,.25,0,0],
 ] as const;
 for(const order of [items,items.slice().reverse()]){
  const surface=makeGround({items:order} as Plan,geometry);
  for(const [x,z,y,height] of samples)assert.equal(surface(x,z,y),height,[x,z,y].join(","));
 }
});

test("三角形面积接近阈值时以放置后的值为准，扩容保留之前的面",()=>{
 const width=.002-Number.EPSILON/512;
 assert.ok(width<.002&&8+width-8>.002);
 const tiny=shape([0,.125,0, 1,.125,0, 0,.125,width]);
 const normal=shape([0,.0625,0, 1,.0625,0, 0,.0625,1]);
 const items:Plan["items"]=[["gate",4,0,0,0],["rail",0,0,0,0],["rail",0,0,8,0]];
 const shapes=new Map([["ground",soil],["rail",tiny],["gate",normal]]);
 for(const order of [items,items.slice().reverse()]){
  const floor=makeGround({items:order} as Plan,shapes);
  const threshold=[.0005,8.0005].map(z=>floor(.25,z,0));
  assert.deepEqual(threshold,[0,.125]);
  assert.equal(floor(4.25,.25,0),.0625);
 }
});

test("排水缝两侧的采样跨格仍能托住脚底，但不会填平高台阶",()=>{
 const tile=shape([.03,0,-1, .97,0,-1, .03,0,1]);
 const items:Plan["items"]=[
  ["rail",0,.02,0,0],["rail",0,.02,0,Math.PI],
  ["rail",4,.08,0,0],["rail",4,.08,0,Math.PI],
  ["rail",8,.02,0,Math.PI/2],["rail",8,.02,0,-Math.PI/2],
 ];
 const surface=makeGround({items} as Plan,new Map([["ground",soil],["rail",tile]]));
 for(const x of [0,4,8,4,0]){
  const sampled=surface(x,0,0);
  assert.equal(sampled,x===4?0:.02,"seam "+x);
 }
});
