import assert from "node:assert/strict";
import test from "node:test";
import {Bone,Group,Matrix4} from "three";
import {sampleJoints} from "../src/life3d/drape.ts";

test("衣料与接触骨链只刷新一次公共父节点；换场、缩放和暂停后仍与全骨架一致",()=>{
  const root=new Group(),chest=new Bone(),lock=new Bone(),end=new Bone(),arm=new Bone(),skirt=new Bone();
  root.add(chest,skirt);chest.add(lock,arm);lock.add(end);
  const sample=sampleJoints(root,[end,arm,chest,lock,end]);
  let shared=0,unused=0;
  chest.updateMatrix=()=>{shared++;Bone.prototype.updateMatrix.call(chest);};
  skirt.updateMatrix=()=>{unused++;Bone.prototype.updateMatrix.call(skirt);};
  const scene=new Group(),seat=new Group();
  scene.add(root,seat);
  for(const [t,parent] of [[0,scene],[.62,seat],[.62,seat],[.25,scene]] as const){
    if(root.parent!==parent)parent.add(root);
    parent.position.set(42+t,3.6,-89);parent.rotation.y=t;
    root.scale.set(.98,1.02,1.04);
    chest.rotation.set(.06,t*.24,.17);
    lock.position.set(.08,.15,-.05);lock.rotation.z=t;
    end.position.y=.34;arm.position.set(.20,-.1*t,.13);
    shared=unused=0;
    sample();
    assert.equal(shared,1);assert.equal(unused,0);
    const joints=[root,chest,lock,end,arm];
    const matrices:Matrix4[]=joints.map(j=>j.matrixWorld.clone());
    scene.updateMatrixWorld(true);
    joints.forEach((joint,i)=>assert.ok(joint.matrixWorld.equals(matrices[i]!)));
  }
});
