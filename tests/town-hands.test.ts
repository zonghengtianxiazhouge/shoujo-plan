import assert from "node:assert/strict";
import test from "node:test";
import {AnimationClip,Bone,Group,Mesh,Quaternion,QuaternionKeyframeTrack,Vector3,VectorKeyframeTrack} from "three";
import type {Clips} from "../src/life3d/catalog.ts";
import {SchoolHands} from "../src/life3d/walk/school-hands.ts";

function skeleton(){
  const root=new Group(),bones=new Map<string,Bone>();
  function joint(parent:Group|Bone,name:string,x=0,y=0,z=0){
    const node=new Bone();node.name=name;node.position.set(x,y,z);
    parent.add(node);bones.set(name.replace("_","").toLowerCase(),node);return node;
  }
  const hips=joint(joint(root,"base"),"hips");
  joint(hips,"skirt");
  for(const side of ["L","R"]){
    const arm=joint(hips,"upper_arm"+side,side==="L"?-.17:.17,.5);
    const elbow=joint(arm,"forearm"+side,0,-.25,.09);
    joint(elbow,"hand"+side,0,-.17,.21);
  }
  const mount=joint(hips,"paperMount"),paper=new Mesh();
  paper.name="prop_paper";mount.add(paper);
  return {root,bones};
}

function lesson(){
  const source=skeleton(),actor=skeleton(),parent=new Group();
  parent.add(actor.root);
  const q=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-.42);
  const clip=new AnimationClip("lesson",1,[
    new QuaternionKeyframeTrack("upper_armL.quaternion",[0,1],[0,0,0,1,...q.toArray()]),
    new VectorKeyframeTrack("paperMount.position",[0,1],[0,0,0,0,.2,.4]),
    new VectorKeyframeTrack("skirt.position",[0,1],[0,0,0,1,2,3]),
  ]);
  const hands=new SchoolHands(actor,{root:source.root,motionClip:()=>clip});
  const clips:Clips={lesson:{label:"上课",posture:"sit",loop:true,seconds:1,stride:0,
    props:["prop_paper"],bones:[],facilities:[]}};
  return {actor,hands,clips,parent};
}

test("只采样手臂和道具，移动座位、重复帧、倒带后仍在目标位置",()=>{
  const {hands,actor,parent,clips}=lesson();
  assert.equal(hands.rig.getObjectByName("skirt"),undefined);
  const prop=hands.rig.getObjectByName("prop_paper")!;
  for(const [t,offset] of [[.12,0],[.65,4],[.65,-5],[.21,2]] as const){
    parent.position.set(47+t+offset,3.6,-88);
    parent.rotation.y=t;
    hands.apply(parent,clips,"lesson",t);
    assert.ok(prop.visible);
    assert.ok(Math.abs(prop.parent!.position.z-.4*t)<1e-6);
    assert.ok(Math.abs(prop.parent!.position.y-.2*t)<1e-6);
    for(const side of ["L","R"]){
      const target=hands.rig.getObjectByName("hand"+side)!;
      const wrist=actor.root.getObjectByName("hand"+side)!;
      const distance=wrist.getWorldPosition(new Vector3()).distanceTo(target.getWorldPosition(new Vector3()));
      const angle=wrist.getWorldQuaternion(new Quaternion()).angleTo(target.getWorldQuaternion(new Quaternion()));
      assert.ok(distance<1e-6&&angle<1e-5,side+" at "+t);
    }
    hands.restore();
    assert.equal(hands.rig.visible,false);
    assert.ok(actor.bones.get("upperarml")!.quaternion.equals(new Quaternion()));
  }
  hands.reset();
  assert.equal(hands.rig.parent,null);
});
