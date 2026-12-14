import test from "node:test";
import assert from "node:assert/strict";
import { Vector3, LineSegments, Scene, ShaderMaterial } from "three";
import { LightRig } from "../src/life3d/lighting.ts";
import { Sheet, type Region } from "../src/life3d/fabric-motion.ts";
import { airLevel, breeze, outdoorAir } from "../src/life3d/wind.ts";

const calm=new Vector3(),gust=new Vector3(0,0,.045);
function patch(type:Region){
  const cloth=new Sheet(type,3,5,false,(_,v)=>v);
  for(const a of cloth.points){
    a.base.set((a.u-.5)*.04,-.12*a.v,0);
    a.normal.set(0,0,1);
  }
  return cloth;
}

test("同一位置的衣发共享平滑阵风，不取真实时钟；窗边强于室内，室外再增大",()=>{
  const p=new Vector3(1.2,0,-.8);
  const air=(anchor:string,rain=false)=>airLevel(true,anchor,rain);
  const outside=airLevel(false,"default",false);
  assert.ok(air("desk")<air("window")&&air("window")<outside);
  assert.equal(air("balcony"),outside);
  assert.ok(air("laundry",true)>outside);
  assert.equal(air("desk",true),air("desk"));
  const wind=(t:number)=>breeze(new Vector3(),t,p,outside);
  assert.ok(wind(2.1).equals(wind(2.1)));
  assert.ok(wind(0).distanceTo(wind(4))>.001);
  for(let i=0;i<400;i++)assert.ok(wind(i/10).distanceTo(wind(i/10+1e-5))<1e-5);
  assert.equal(breeze(p.clone(),1,p,0).length(),0);
});

test("场景：雨丝和衣服接收同一位置的风，关风与同帧还原不依赖上一镜头",()=>{
  const scene=new Scene(),lights=new LightRig(scene),pos=new Vector3(2,.8,-5);
  try{
    const rain=scene.children.find(o=>o instanceof LineSegments);
    assert.ok(rain&&rain.material instanceof ShaderMaterial);
    const flow:Vector3=rain.material.uniforms.gust!.value;
    const at=3.15,air=airLevel(false,"track",true);
    lights.tick(at,pos,air);
    const gust=flow.clone();
    assert.ok(flow.clone().multiplyScalar(outdoorAir).distanceTo(breeze(new Vector3(),at,pos,air))<1e-9);
    lights.tick(at,pos,0);assert.equal(flow.length(),0);
    lights.tick(at,pos,air);assert.ok(flow.equals(gust));
  }finally{lights.release();}
});

test("飘带：结心不移，布面留有惯性；暂停不漂移，切镜头不带走上一镜的速度",()=>{
  const a=patch("tail"),tip=a.at(1,4);
  a.advance(0,0,calm,false);
  a.advance(1/60,0,calm,false);
  for(const p of a.points)p.base.z-=.016;
  a.advance(1/60,0,calm,false);
  assert.ok(tip.offset.z>.001);
  const saved=a.points.map(p=>p.offset.clone());
  for(let i=0;i<10;i++)a.advance(0,3,gust,false);
  assert.deepEqual(a.points.map(p=>p.offset),saved);
  for(let i=0;i<60;i++)a.advance(1/60,0,calm,false);
  assert.ok(tip.offset.z<.0001);
  a.advance(1/30,3,gust,false);
  assert.ok(tip.offset.z>.0001);
  a.reset();a.advance(0,3,calm,false);
  assert.ok(Math.abs(tip.offset.z)<1e-8);
  for(const p of a.points.slice(0,3))assert.equal(p.offset.length(),0);
});

test("同一阵风中缎带比针织袖口轻；桌面接触会收住袖口，坐姿限制裙摆抬升",()=>{
  const tail=patch("tail"),sleeve=patch("sleeve"),held=patch("sleeve"),skirt=patch("skirt");
  for(const p of held.points)p.support=1;
  const lift=new Vector3(0,.04,.07);
  for(let j=0;j<60;j++){
    for(const a of [tail,sleeve,held])a.advance(1/60,j/60,gust,false);
    skirt.advance(1/60,j/60,lift,true);
    for(const p of skirt.points){
      assert.ok(p.offset.y<=0&&p.offset.y>=-.0005);
      assert.ok(p.offset.length()<=p.travel*.18+1e-9);
    }
  }
  assert.ok(tail.at(1,4).offset.z>sleeve.at(1,4).offset.z*2);
  assert.ok(sleeve.at(1,4).offset.z>held.at(1,4).offset.z*2);
  assert.equal(Math.abs(held.at(1,4).offset.y),0);
});

test("受力会传到相邻布点；接触边界抵消向内的位移",()=>{
  const a=patch("skirt"),b=patch("skirt");
  for(const s of [a,b])s.advance(0,0,calm,false);
  a.at(0,4).offset.z=.021;
  for(const s of [a,b])s.advance(1/120,0,calm,false);
  assert.ok(a.at(1,4).offset.z>b.at(1,4).offset.z);
  for(const p of b.points){
    p.contact.set(0,0,-1);p.clearance=.0004;
  }
  for(let i=0;i<15;i++)b.advance(1/30,i/30,gust,false);
  for(const p of b.points)assert.ok(p.offset.z<=.00040001&&p.offset.z>=0);
});
