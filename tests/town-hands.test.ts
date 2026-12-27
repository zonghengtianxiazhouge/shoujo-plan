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

test("直连双臂只在第一次采样时回溯躯干，插入中间关节时仍能正确解算",()=>{
  const source=skeleton(),direct=skeleton(),extra=skeleton(),seat=new Group();
  const q=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),.36);
  const clip=new AnimationClip("read",1,[
    new QuaternionKeyframeTrack("forearmR.quaternion",[0,1],[0,0,0,1,...q.toArray()]),
  ]);
  const clips:Clips={read:{label:"看书",posture:"sit",loop:true,seconds:1,stride:0,
    props:[],bones:[],facilities:[]}};
  const book={root:source.root,motionClip:()=>clip};
  const a=new SchoolHands(direct,book),b=new SchoolHands(extra,book);
  seat.add(direct.root,extra.root);
  // Keep the same arm lengths and insert identity twist joints at both
  // possible boundaries. The two hierarchies must reach the same solution.
  for(const name of ["forearml","handr"]){
    const child=extra.bones.get(name)!,twist=new Bone();
    child.parent!.add(twist);twist.add(child);
  }
  for(const actor of [direct,extra])actor.bones.get("forearmr")!.position.y-=.05;
  const hips=direct.bones.get("hips")!;
  let visits=0;
  hips.updateMatrix=()=>{visits++;Bone.prototype.updateMatrix.call(hips);};
  for(const t of [.2,.8,.8,.34]){
    seat.position.set(t,3.6,-92);seat.rotation.y=.8*t;
    visits=0;
    a.apply(seat,clips,"read",t);
    assert.equal(visits,2);
    b.apply(seat,clips,"read",t);
    seat.updateMatrixWorld(true);
    for(const [key,bone] of direct.bones)
      assert.ok(bone.matrixWorld.equals(extra.bones.get(key)!.matrixWorld),key);
    a.restore();b.restore();
  }
});

test("采样副本只传播可见道具链；同一动作中切换托盘或重新入座也不沿用旧矩阵",()=>{
  const source=skeleton(),actor=skeleton(),seat=new Group();
  const tray=new Mesh(),meal=new Mesh();
  tray.name="prop_tray";meal.name="prop_bento";
  source.bones.get("handr")!.add(tray);
  source.bones.get("papermount")!.add(meal);
  const tracks=[new VectorKeyframeTrack("paperMount.position",[0,1],[0,0,0,0,.2,.4])];
  const actions=new Map(["eat","read"].map(id=>[id,new AnimationClip(id,1,tracks)] as const));
  const hands=new SchoolHands(actor,{root:source.root,motionClip:id=>actions.get(id)!});
  const sitting={label:"午休",posture:"sit" as const,loop:true,seconds:1,stride:0,bones:[],facilities:[]};
  const clips:Clips={eat:{...sitting,props:["prop_bento"]},read:{...sitting,props:["prop_paper"]}};
  seat.add(actor.root);
  let visits=0;
  const unused=hands.rig.getObjectByName("handL")!;
  unused.updateMatrix=()=>{visits++;Bone.prototype.updateMatrix.call(unused);};
  for(const [id,t,hot] of [["eat",.1,false],["eat",.6,true],["eat",.8,false],["read",.2,false],["read",.7,false]] as const){
    seat.position.set(4+t,1,-40);seat.rotation.y=t;
    hands.apply(seat,clips,id,t,hot);
    visits=0;
    seat.updateMatrixWorld(true);
    assert.equal(visits,0);
    const names:string[]=[];
    hands.rig.traverseVisible(node=>{
      if(!(node instanceof Mesh))return;
      names.push(node.name);
      const rendered=node.matrixWorld.clone();
      node.updateWorldMatrix(true,false);
      assert.ok(node.matrixWorld.equals(rendered),node.name);
    });
    assert.deepEqual(names.sort(),[...clips[id]!.props,...hot?["prop_tray"]:[]]);
    if(id==="read")hands.reset();else hands.restore();
  }
});
