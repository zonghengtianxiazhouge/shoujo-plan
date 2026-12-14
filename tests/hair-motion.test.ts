import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { Guide, HairMotion, type ContactSurface } from "../src/life3d/hair-motion.ts";

const empty:ContactSurface={
  o:new Vector3(),x:new Vector3(1,0,0),up:new Vector3(0,1,0),back:new Vector3(0,0,1),
  surface:()=>-1,blouse:()=>-1,collar:()=>{}
};
function lock(x=0){
  const g=new Guide(.012,1,true);
  g.points.forEach((p,i)=>p.p.set(x,-.04*i,0));
  return g;
}

test("发链：发根跟随，发梢滞后再收敛；暂停不漂移，跳转不继承上个镜头的速度",()=>{
  const g=lock(),solver=new HairMotion(),tip=g.points.at(-1)!;
  const frame=(dt:number)=>solver.step([g],empty,dt,0,0);
  frame(0);
  for(const a of g.points)a.p.x+=.024;
  frame(1/30);
  assert.equal(g.points[0]!.offset.length(),0);
  assert.ok(tip.offset.x<-.005);
  const still=tip.offset.clone();
  for(let i=0;i<12;i++)frame(0);
  assert(tip.offset.equals(still));
  for(let i=0;i<90;i++)frame(1/60);
  assert(tip.offset.length()<.0001);
  for(const a of g.points)a.p.x+=.02;
  frame(1/60);
  assert.ok(tip.offset.length()>.001);
  solver.clear();frame(0);
  assert.ok(tip.offset.length()<1e-6);
});

test("发链：重力让斜束下垂；衣面限制穿透，前后两侧按各自方向接触",()=>{
  const free=lock();
  for(let j=1;j<free.points.length;j++)free.points[j]!.p.z=.016*j;
  const solver=new HairMotion();
  solver.step([free],empty,0,0,0);
  assert.ok(free.points.at(-1)!.offset.y<0);
  const front=lock(.05),rear=lock(-.05);
  front.front=true;
  const cloth={...empty,surface:()=>0,blouse:()=>0};
  solver.clear();
  solver.step([front,rear],cloth,0,0,0);
  assert.ok(solver.contacts>0);
  assert.ok(front.points[6]!.offset.z<-.005);
  assert.ok(rear.points[6]!.offset.z>.005);
});

test("发链：相邻两束受压后分开，不能把连在一起的发根扯开",()=>{
  const a=lock(-.009),b=lock(.009),solver=new HairMotion();
  const frame=(dt:number)=>solver.step([a,b],empty,dt,0,0);
  frame(0);
  const u=a.points[5]!,v=b.points[5]!;
  u.offset.x=.007;v.offset.x=-.007;
  frame(1/120);
  assert.ok(solver.pairs>0);
  assert.ok(u.position.distanceTo(v.position)>.012);
  for(const g of [a,b])assert.ok(g.points[0]!.position.equals(g.points[0]!.p));
});
