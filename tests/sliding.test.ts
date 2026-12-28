import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {shift} from "../src/life3d/walk/geography.ts";
import type {Plan} from "../src/life3d/walk/path.ts";
import {crossingArms,slidingDoors} from "../src/life3d/walk/sliding.ts";

const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
const floats=(m:T.Matrix4)=>m.elements.map(v=>Math.fround(v)||0);

test("train doors slide on their own coach and leave the original transparent sequence intact",()=>{
 const coaches=[new T.Group(),new T.Group()] as const;
 const g=new T.BoxGeometry(),walls=new T.MeshLambertMaterial();
 const panels=slidingDoors(coaches,plan.consist,g,walls);
 const fixed=plan.consist.filter(([name])=>name!=="saloonDoor");
 const moving=coaches.map((_,side)=>plan.consist.filter(([name,x])=>name==="saloonDoor"&&(x<0?0:1)===side));
 assert.equal(fixed.filter(([name])=>name==="GlassDoorLight").length,24);
 assert.equal(fixed.length+moving.flat().length,plan.consist.length);
 let disposed=0;
 g.addEventListener("dispose",()=>{disposed++;});
 const m=new T.Matrix4(),original=new T.Object3D();
 for(const [tick,amount] of [0,.38,.38,1,.26,0].entries()){
  panels.move(amount);
  assert.deepEqual(panels.rest,fixed);
  for(const [side,coach] of coaches.entries()){
   coach.position.set(29+tick,0,-17);coach.rotation.y=(side?1:-1)*(.13+tick*.02);coach.updateMatrixWorld();
   const mesh=coach.children[0];
   assert.ok(mesh instanceof T.BatchedMesh);
   const rows=moving[side]!;
   assert.equal(mesh.material,walls);
   assert.deepEqual([mesh.layers.mask,mesh.castShadow,mesh.receiveShadow,mesh.perObjectFrustumCulled,
     mesh.sortObjects,mesh.instanceCount],[5,true,true,true,true,rows.length]);
   assert.ok(mesh.matrixWorld.equals(coach.matrixWorld),"doors must use their own coach's exact transform");
   const expected=rows.map(([,x,y,z,yaw,travel])=>{
    original.position.set(x+travel*amount,y,z);original.rotation.y=yaw;original.updateMatrix();
    return floats(original.matrix);
   });
   const actual=rows.map((_,id)=>{mesh.getMatrixAt(id,m);return floats(m);});
   assert.deepEqual(actual,expected,"coach "+side+" at "+amount);
  }
 }
 for(const coach of coaches)coach.traverse(o=>{if(o instanceof T.BatchedMesh)o.dispose();});
 assert.equal(disposed,0);
});

test("mirrored booms preserve winding and flash poses through both ends of the swing",()=>{
 const scene=new T.Scene(),g=new T.BoxGeometry(),walls=new T.MeshLambertMaterial();
 const update=crossingArms(scene,plan.railStops,g,g,walls);
 const [regular,mirror,lights]=scene.children;
 assert.ok(regular instanceof T.BatchedMesh&&mirror instanceof T.BatchedMesh&&lights instanceof T.BatchedMesh);
 const batches=[regular,mirror,lights];
 assert.deepEqual(batches.map(b=>[b.layers.mask,b.castShadow]),[[5,true],[5,true],[5,false]]);
 assert.equal(lights.receiveShadow,true);
 assert.ok(lights.material instanceof T.MeshLambertMaterial);
 assert.equal(lights.material.emissive.getHex(),0xff310a);
 assert.equal(lights.instanceCount,plan.railStops.length*4);
 const pose=new T.Object3D(),matrix=new T.Matrix4();
 for(const [step,fraction] of [0,.43,1,.5,0,.38,.38].entries()){
  const time=step*.31;
  const signals=plan.railStops.map((_,i)=>step>0&&step<4&&(i+step)%2===0);
  const arms=plan.railStops.map((_,i)=>step>4&&i%2?1-fraction:fraction);
  update({arms,signals},time);
  scene.updateMatrixWorld(true);
  assert.equal(lights.visible,signals.some(Boolean));
  let lamp=0;
  for(const [j,[,X,Z,A]] of plan.railStops.entries())for(const [k,s] of [-1,1].entries())for(const q of [-1,1]){
   const f=arms[j]!;
   const [x,z]=shift([X,Z,A],5.31*q,3.756*s);
   pose.position.set(x,.935,z);pose.scale.y=q>0?-1:1;
   pose.rotation.set(0,A,q<0?(1-f)*1.51:Math.PI-(1-f)*1.51);pose.updateMatrix();
   const mesh:T.BatchedMesh=q>0?mirror:regular;
   mesh.getMatrixAt(j*2+k,matrix);
   const world=matrix.clone().premultiply(mesh.matrixWorld);
   assert.ok(matrix.determinant()>0);
   assert.equal(world.determinant()<0,q>0);
   assert.deepEqual(floats(world),floats(pose.matrix),"crossing "+j+" / "+f);
   const [bx,bz]=shift([X,Z,A],5.306*q,4.021*s),flash=Math.sin(time*9)>0?.196:-.196;
   pose.position.set(bx+Math.cos(A)*flash,2.39,bz-Math.sin(A)*flash);
   pose.scale.y=1;pose.rotation.set(0,A+(s>0?0:Math.PI),0);pose.updateMatrix();
   assert.equal(lights.getVisibleAt(lamp),signals[j]);
   lights.getMatrixAt(lamp++,matrix);
   assert.deepEqual(floats(matrix),floats(pose.matrix));
  }
 }
});
