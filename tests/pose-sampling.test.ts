import assert from "node:assert/strict";
import test from "node:test";
import {Bone,Group,Matrix4} from "three";
import {sampleJoints} from "../src/life3d/drape.ts";

for(const reverse of [true,false])test("骨链采样对照全量更新，反序："+reverse,()=>{
  const root=new Group(),chest=new Bone(),lock=new Bone(),end=new Bone(),arm=new Bone(),skirt=new Bone();
  root.add(chest,skirt);chest.add(lock,arm);lock.add(end);
  const requests=[end,arm,chest,lock,end];
  const sample=sampleJoints(root,reverse?requests.reverse():requests);
  let shared=0,unused=0;
  chest.updateMatrix=()=>{shared++;Bone.prototype.updateMatrix.call(chest);};
  skirt.updateMatrix=()=>{unused++;Bone.prototype.updateMatrix.call(skirt);};
  const scene=new Group(),seat=new Group();
  scene.add(root,seat);
  for(const [t,parent] of [[0,scene],[.62,seat],[.62,seat],[.25,scene],[-.41,seat],[0,scene]] as const){
    if(root.parent!==parent)parent.add(root);
    parent.position.set(42+t,3.6,-89);parent.rotation.y=t;
    root.scale.set(.98,1.02+t*.1,1.04);
    chest.rotation.set(.06,t*.24,.17);
    lock.position.set(.08,.15,-.05);lock.rotation.z=t;
    end.position.y=.34;arm.position.set(.20,-.1*t,.13);
    const nodes=[root,chest,arm,lock,end];
    const capture=():Matrix4[]=>nodes.map(j=>j.matrixWorld.clone());
    shared=unused=0;
    sample();
    const partial=capture();
    assert.deepEqual([shared,unused],[1,0],"shared chain and unrelated skirt");
    scene.updateMatrixWorld(true);
    assert.deepEqual(partial,capture(),"reference full traversal at "+t);
  }
});
