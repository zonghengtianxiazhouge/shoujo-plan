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

test("同学只采样手势和道具所需的骨链；动过座位后手腕仍对准目标",()=>{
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
  assert.equal(hands.rig.getObjectByName("skirt"),undefined);
  const prop=hands.rig.getObjectByName("prop_paper")!;
  for(const t of [.12,.65,.65,.21]){
    parent.position.set(47+t,3.6,-88);parent.rotation.y=t;
    hands.apply(parent,clips,"lesson",t);
    assert.ok(prop.visible);
    assert.ok(Math.abs(prop.parent!.position.z-.4*t)<1e-6);
    for(const side of ["L","R"]){
      const target=hands.rig.getObjectByName("hand"+side)!;
      const wrist=actor.root.getObjectByName("hand"+side)!;
      assert.ok(wrist.getWorldPosition(new Vector3()).distanceTo(target.getWorldPosition(new Vector3()))<1e-6);
      assert.ok(wrist.getWorldQuaternion(new Quaternion()).angleTo(target.getWorldQuaternion(new Quaternion()))<1e-5);
    }
    hands.restore();
    assert.equal(hands.rig.visible,false);
    assert.ok(actor.bones.get("upperarml")!.quaternion.equals(new Quaternion()));
  }
  hands.reset();assert.equal(hands.rig.parent,null);
});
