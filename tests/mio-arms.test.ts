import test from "node:test";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {Bone,Group,Skeleton,Vector3,type Object3D} from "three";
import {fitArms} from "../src/life3d/mio-fit/arms.ts";
import {sampleLap} from "../src/life3d/mio-fit/lap.ts";

// Minimal bind pose with the same sibling controls as Mio. Keep this test
// usable without the large LFS assets on the simulation runner.
function fixture(){
  const root=new Group(),bones:Bone[]=[];
  function add(parent:Object3D,name:string,x=0,y=0,z=0){
    const b=new Bone();b.name=name.replaceAll(".","");b.position.set(x,y,z);
    bones.push(b);parent.add(b);
    return b;
  }
  const chest=add(root,"chest");
  function arm(side:string,sign:number){
    const upper=add(chest,"upper_arm"+side,sign*.165,1.04);
    const elbow=add(upper,"forearm"+side,sign*.155,-.18,.07);
    const hand=add(elbow,"hand"+side,sign*.18,-.16,-.07);
    for(const n of ["upper_arm.cap.in","arc.upper_arm","upper_arm.cap.out"])add(chest,n+side);
    for(const n of ["forearm.sleeve.in","arc.forearm","forearm.sleeve.out","forearm.press"])add(upper,n+side);
    for(const n of ["arc.carpus.in","arc.hand","arc.carpus.out"])add(elbow,n+side);
    return {upper,elbow,hand};
  }
  const left=arm("L",1),right=arm("R",-1);
  const tip=add(right.hand,"index.03.R",.0869696,-.0525038,-.0197315);
  root.updateMatrixWorld(true);
  const rig=new Skeleton(bones);
  root.position.set(31,.35,-83);root.rotation.y=1.65;
  root.updateMatrixWorld(true);
  return {root,rig,left,right,tip,pose:()=>bones.map(b=>b.quaternion.toArray())};
}
const point=(b:Bone)=>b.getWorldPosition(new Vector3());

test("搭膝按衣装和片内时间查表，跳帧、半帧、两端和没有修正的动作各自独立",()=>{
  const a:number[]=[];
  assert.equal(sampleLap(a,"home","sit",-1),true);
  assert.deepEqual(a,[-.048265,-.0320073,.302,.263]);
  sampleLap(a,"pe","sit",999);
  assert.deepEqual(a,[-.064547,-.0543065,.302,.263]);
  sampleLap(a,"home","sit__think",38.5/24);
  assert.deepEqual(a,[(-.0005201+0)/2,(-.0326244-.0326863)/2,(.0028179+.0001611)/2,.263]);
  sampleLap(a,"uniform","sit__curl",91/24);
  assert.deepEqual(a,[0,.2270524,0,0]);
  assert.equal(sampleLap(a,"uniform","sit",0),false);
  assert.equal(sampleLap(a,"home","walk",0),false);
  assert.equal(sampleLap(a,"home","sit",NaN),false);
});

test("全动作搭膝曲线可连续采样，每帧校正增量小于三度",()=>{
  const clips:Record<string,{seconds:number}>=JSON.parse(
    readFileSync(new URL("../assets/life3d/motions.json",import.meta.url),"utf8")).clips;
  const count={uniform:0,home:0,pe:0};
  for(const [clip,{seconds}] of Object.entries(clips)){
    for(const mode of ["uniform","home","pe"] as const){
      const current:number[]=[],previous:number[]=[];
      if(!sampleLap(current,mode,clip,0))continue;
      count[mode]++;
      for(let i=0;i<=Math.round(seconds*24);i++){
        sampleLap(current,mode,clip,i/24);
        for(let k=0;k<4;k++){
          const angle=current[k]!;
          assert.ok(Number.isFinite(angle),clip);
          if(i)assert.ok(Math.abs(angle-previous[k]!)<Math.PI/60,clip);
          previous[k]=angle;
        }
      }
    }
  }
  assert.deepEqual(count,{uniform:1,home:70,pe:70});
});

test("三套衣装换回原姿态，校服交臂时肩袖和搭膝修正都能撤销",()=>{
  const {rig,root,pose,right}=fixture(),fit=fitArms(rig);
  right.hand.position.set(.388,.06,.004);
  const authored=pose();
  for(const mode of ["home","uniform","pe","home"] as const){
    root.updateMatrixWorld(true);
    fit.apply(mode,mode==="uniform"?"sit__curl":"sit",91/24);
    assert.notDeepEqual(pose(),authored);
    if(mode==="uniform"){
      assert.notEqual(right.upper.quaternion.w,1);
      assert.notEqual(right.elbow.quaternion.w,1);
    }
    assert.throws(()=>fit.apply(mode,"sit",0),/复位/);
    fit.restore();fit.restore();
    assert.deepEqual(pose(),authored);
  }
  right.elbow.name="elbow";
  assert.throws(()=>fitArms(rig),/forearm/);
});

test("转身后翻页会腾出手腕空间，指尖仍贴在原处",()=>{
  const {rig,root,tip,right,pose}=fixture(),fit=fitArms(rig);
  right.upper.position.z=.1;
  root.updateMatrixWorld(true);
  const authored=pose(),contact=point(tip),hand=point(right.hand);
  for(const clip of ["read__turn","flip"]){
    fit.apply("home",clip,.5);
    assert.ok(hand.distanceTo(point(right.hand))>.01);
    assert.ok(contact.distanceTo(point(tip))<1e-10);
    fit.restore();root.updateMatrixWorld(true);
    assert.deepEqual(pose(),authored);
  }
});

test("并手行走只调整校服袖口，手掌和手持物保持在原位置",()=>{
  const {rig,left,right,root,tip,pose}=fixture(),fit=fitArms(rig);
  left.hand.position.x=-.24;right.hand.position.x=.24;
  root.updateMatrixWorld(true);
  const hand=point(right.hand),finger=point(tip),authored=pose();
  fit.apply("pe","walk__gather",.5);
  assert.deepEqual(pose(),authored);
  fit.apply("uniform","walk__gather",.5);
  assert.notEqual(left.upper.quaternion.w,1);
  assert.notEqual(right.upper.quaternion.w,1);
  assert.ok(hand.distanceTo(point(right.hand))<1e-10);
  assert.ok(finger.distanceTo(point(tip))<1e-10);
  fit.restore();
  assert.deepEqual(pose(),authored);
});
