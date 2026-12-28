import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3, Vector4 } from "three";
import { press, refineSeat } from "../src/life3d/pressure.ts";

test("落座保持受力点，暂停不衰减，接力与场景跳转可立即换点",()=>{
 const p=new Vector3(.13,.535,.26),load=new Vector4();
 press(load,p,.42,1,0,true);
 assert.deepEqual(load.toArray(),[.13,.42,.26,1]);
 p.x=.88;
 for(const seconds of [0,.05]){
   press(load,p,.42,0,seconds,false);
   assert.deepEqual(load.toArray(),[.13,.42,.26,Math.exp(-12*seconds)]);
 }
 assert.ok(load.w>.5&&load.w<.6);
 press(load,p,.42,.86,.05,false);
 assert.deepEqual(load.toArray(),[.88,.42,.26,.86]);
 press(load,p,.42,0,0,true);
 assert.equal(load.w,0);
});

test("回弹只与经过时间有关，帧率和中途暂停不改变结果",()=>{
 for(const fps of [24,60,120]) {
   const p=new Vector3(),load=new Vector4();
   press(load,p,.42,1,0,true);
   for(let i=0;i<fps/4;i++){
     press(load,p,.42,0,1/fps,false);
     press(load,p,.42,0,0,false);
   }
   assert.ok(Math.abs(load.w-Math.exp(-3))<1e-6);
 }
});

test("只有靠近支点的面需要细分，顶点颜色、面积、朝向与包围盒不变",()=>{
  const g=new BoxGeometry(.98,.14,.55);
  g.clearGroups();
  g.setAttribute("color",g.getAttribute("position").clone());
  const seat=new Mesh(g,new MeshBasicMaterial()),root=new Group();
  seat.name="Fabric";seat.position.set(-2.1,.35,-.29);root.add(seat);
  const anchor={position:[-1.99,0,-.29] as [number,number,number],yaw:0,
    fov:35,camera:[0,1,2] as [number,number,number],target:[0,1,0] as [number,number,number]};
  const triangleCount=()=>g.index!.count/3;
  g.computeBoundingBox();
  const original=g.boundingBox!.clone();
  refineSeat(root,undefined);
  refineSeat(root,{...anchor,position:[100,0,100]});
  assert.equal(triangleCount(),12);
  refineSeat(root,anchor);
  g.computeBoundingBox();
  assert.deepEqual(g.boundingBox,original);
  assert.ok(triangleCount()>300&&triangleCount()<8000);
  const p=g.getAttribute("position"),c=g.getAttribute("color"),n=g.getAttribute("normal");
  assert.deepEqual(p.array,c.array);
  assert.equal(p.count,n.count);
  let area=0;
  for(let i=0;i<g.index!.count;i+=3){
    const point=(k:number)=>new Vector3().fromBufferAttribute(p,g.index!.getX(i+k));
    const v=point(0),ab=point(1).sub(v),ac=point(2).sub(v);
    const normal=ab.cross(ac);
    assert.ok(normal.dot(new Vector3().fromBufferAttribute(n,g.index!.getX(i)))>0);
    area+=normal.length()/2;
  }
  assert.ok(Math.abs(area-2*(.98*.14+.98*.55+.14*.55))<.00001);
});
