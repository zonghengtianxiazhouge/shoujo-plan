import test from "node:test";
import assert from "node:assert/strict";
import {Bone,BufferAttribute,Group,Skeleton,SkinnedMesh} from "three";
import {fitCloth} from "../src/life3d/mio-fit/cloth.ts";

// A minimal rest pose with the real pin row counts. No LFS assets or renderer.
function fixture(){
  const names=["hips","spine","chest","upper_arm.L","forearm.L","hand.L","upper_arm.R","forearm.R","hand.R","shin.L","shin.R"];
  const root=new Group(),cardigan=new SkinnedMesh();
  const bones=Array.from({length:565},(_,i)=>{
    const b=new Bone();b.name=names[i]??"joint"+i;root.add(b);return b;
  });
  const rig=new Skeleton(bones);
  const count=35771,position=new BufferAttribute(new Float32Array(count*3),3);
  const panel=new BufferAttribute(new Uint8Array(count),1),joint=new BufferAttribute(new Uint16Array(count*4),4);
  const weight=new BufferAttribute(new Float32Array(count*4),4);
  cardigan.geometry.setAttribute("position",position).setAttribute("_mio_panel",panel)
    .setAttribute("skinIndex",joint).setAttribute("skinWeight",weight);
  for(let i=0;i<567;i++){
    const pin=i<197?0:i<382?1:2;
    position.setXYZ(i,-.00184,[.741722,.80892,.8789803][pin]!,.132);
    joint.setX(i,11+pin);weight.setX(i,1);
  }
  for(const i of [567,568]){
    position.setXYZ(i,-.00184,.80892,.132);
    panel.setX(i,i===567?1:3);joint.setX(i,12);weight.setX(i,1);
  }
  root.add(cardigan);cardigan.bind(rig);
  function top(prefix:string,keys:string[]){
    const mesh=new SkinnedMesh();root.add(mesh);mesh.bind(rig);
    const slots=keys.flatMap(k=>[prefix+k+"_R",prefix+k+"_L"]);
    mesh.morphTargetDictionary=Object.fromEntries(slots.map((key,i)=>[key,i]));
    mesh.morphTargetInfluences=slots.map(()=>0);
    return mesh;
  }
  const home=top("Mio10_",["Side","Lap","Fold","Reach","Cross","Bend","Cuff","Close","Knee"]);
  const pe=top("Mio11_",["Elbow","Side","Reach","Brace","Curl","Near"]);
  function pose(){root.updateMatrixWorld(true);rig.update();}
  return {cardigan,home,pe,position,root,bones,pose};
}

test("校服弯腰扣距留足，连续采样不累加，直立和手动复位还原衣片",()=>{
  const {cardigan,bones,position,pose}=fixture();
  const fit=fitCloth(cardigan),bind=position.array.slice();
  const middle=bones[12]!;
  middle.position.y=-.06;pose();
  fit.apply("uniform");
  assert.ok(position.getY(197)+middle.position.y-position.getY(0)>=.0258-1e-6);
  for(const i of [197,567,568])assert.ok(position.getZ(i)>bind[i*3+2]!);
  const bent=position.array.slice();
  fit.apply("uniform");assert.deepEqual(position.array,bent);
  fit.restore();assert.deepEqual(position.array,bind);
  fit.apply("uniform");middle.position.y=0;pose();fit.apply("uniform");
  assert.deepEqual(position.array,bind);
  assert.throws(()=>fit.apply("home"),/尚未装入/);
  assert.throws(()=>fit.apply("pe"),/尚未装入/);
});

test("睡衣和运动服按名称驱动左右袖，转向和换装不残留形态",()=>{
  const {cardigan,home,pe,root,bones,pose}=fixture();
  const fit=fitCloth(cardigan,home,pe);
  bones[1]!.position.set(0,.1,0);bones[2]!.position.set(0,.3,0);
  bones[3]!.position.set(.1,.3,0);bones[4]!.position.set(.05,.2,0);bones[5]!.position.set(.05,.3,0);
  bones[6]!.position.set(-.1,.3,0);bones[7]!.position.set(-.37,.185,0);bones[8]!.position.set(-.5,.3,0);
  const weight=(top:SkinnedMesh,key:string)=>top.morphTargetInfluences![top.morphTargetDictionary![key]!];
  pose();fit.apply("home");
  assert.equal(weight(home,"Mio10_Bend_L"),1);assert.equal(weight(home,"Mio10_Bend_R"),0);
  const local=home.morphTargetInfluences!.slice();
  root.position.set(100,7.2,-115);root.rotation.y=1.4;pose();fit.apply("home");
  assert.ok(home.morphTargetInfluences!.every((v,i)=>Math.abs(v-local[i]!)<1e-9));
  fit.apply("pe");
  assert.ok(home.morphTargetInfluences!.every(x=>x===0));
  assert.equal(weight(pe,"Mio11_Elbow_L"),1);assert.equal(weight(pe,"Mio11_Elbow_R"),0);
  assert.equal(weight(pe,"Mio11_Near_L"),1);
  fit.restore();assert.ok(pe.morphTargetInfluences!.every(x=>x===0));
  pe.morphTargetDictionary!.Mio11_Near_R=pe.morphTargetDictionary!.Mio11_Near_L!;
  assert.throws(()=>fitCloth(cardigan,home,pe),/形态不匹配/);
  assert.throws(()=>fitCloth(cardigan,new SkinnedMesh()),/同一骨架/);
});
