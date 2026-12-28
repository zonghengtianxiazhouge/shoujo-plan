import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {BufferGeometry,Float32BufferAttribute,Frustum,Matrix4,MeshLambertMaterial,
  OrthographicCamera,Scene,SkinnedMesh,Vector3} from "three";
import {bell,classmates} from "../src/life3d/walk/classmates.ts";
import {TownPath,type Plan,type Point} from "../src/life3d/walk/path.ts";
import {dressWalker} from "../src/life3d/walk/stroll-pose.ts";
import {seatDepth} from "../src/life3d/walk/surface.ts";
import type {Daylight} from "../src/life3d/walk/daylight.ts";

function lesson(){
  const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
  const scene=new Scene(),shapes=new Map<string,BufferGeometry>();
  for(const kind of ["pupil","packed","diner","hall","tray"])for(let i=0;i<8;i++){
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute([0,0,0,0,.7,.1,0,.7,.2,0,.4,.27],3));
    g.setAttribute("_surface",new Float32BufferAttribute([40,41,42,43],1));
    shapes.set(kind+i,g);
  }
  const school=classmates(scene,new TownPath(plan),shapes,new MeshLambertMaterial(),(_x,_z,y)=>y);
  const depth=seatDepth({uniforms:{lead:{value:new Vector3()}}} as Daylight);
  school.addDepth(depth);
  const point=plan.sites.classroom!.slice(0,3) as Point;
  const draw=(t:number,hour:number)=>{
    school.update(point,t,0,1,hour,false,bell(1,hour,false),[],true);
    scene.updateMatrixWorld();
  };
  draw(0,9);
  const pupil=scene.children.find(m=>m.visible&&m.name.startsWith("pupil"));
  assert.ok(pupil instanceof SkinnedMesh);
  const skin=pupil.skeleton;
  skin.computeBoneTexture();
  assert.ok(skin.boneMatrices);
  const upload=()=>{skin.update();return skin.boneTexture!.version;};
  return {scene,pupil,draw,skin,depth,upload};
}

function inspectSeat(depth:ReturnType<typeof seatDepth>){
  const camera=new OrthographicCamera(-.01,.01,.01,-.01,.1,1);
  const lens=(point:Vector3)=>{
    camera.position.copy(point);camera.position.z+=.5;
    camera.updateMatrixWorld();
    return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  };
  const visible=(mesh:SkinnedMesh,index:number)=>{
    const pos=mesh.getVertexPosition(index,new Vector3()).applyMatrix4(mesh.matrixWorld);
    assert.ok(mesh.intersectsFrustum(lens(pos)));
    const mask=mesh.getObjectByName("seatDepth");
    assert.ok(mask instanceof SkinnedMesh);
    assert.equal(mask.skeleton,mesh.skeleton);
    assert.equal(mask.material,depth);
    assert.ok(!mask.castShadow&&!depth.colorWrite&&mask.layers.mask===1&&mask.renderOrder<mesh.renderOrder);
    assert.equal(mask.geometry,mesh.geometry);
    assert.deepEqual(mask.getVertexPosition(index,new Vector3()).applyMatrix4(mask.matrixWorld),pos);
    assert.ok(mask.intersectsFrustum(lens(pos)));
  };
  return {visible,lens};
}

test("在校每个座位的四点权重、变换和深度通道实测",t=>{
  const {scene,pupil,skin,depth,upload}=lesson();
  t.after(()=>{depth.dispose();skin.dispose();});
  const {visible,lens}=inspectSeat(depth);
  const version=upload();
  const peers=scene.children.filter((m):m is SkinnedMesh=>m instanceof SkinnedMesh&&m.visible&&m.name.startsWith("pupil"));
  assert.ok(new Set(peers.map(p=>p.skeleton)).size<peers.length);
  const below=lens(new Vector3(0,-.715,.186).applyMatrix4(pupil.matrixWorld));
  assert.ok(below.intersectsObject(pupil));
  for(const object of [pupil,pupil.getObjectByName("seatDepth")!]){
    assert.equal(object.intersectsFrustum(below),false);
  }
  for(const actor of peers){
    const rig=actor.skeleton,weights=actor.geometry.getAttribute("skinIndex");
    const seat=rig.bones.findIndex(bone=>bone.parent===actor);
    assert.ok(seat>=0);
    rig.update();
    for(const row of [0,1,2,3]){
      const channel=seat+row;
      assert.deepEqual([weights.getX(row),weights.getY(row)],[channel,seat]);
      const inverse=rig.boneInverses[channel]!;
      const world=rig.bones[channel]!.matrixWorld.clone().multiply(inverse);
      const actual=rig.boneMatrices!.slice(channel*16,(channel+1)*16);
      assert.deepEqual(actual,Float32Array.from(world.elements));
      visible(actor,row);
    }
  }
  assert.equal(upload(),version);
});

test("同一姿态多镜头只上传一次，动画、移位、课后离场再上课各自刷新",t=>{
  const {scene,pupil,skin,depth,upload,draw}=lesson();
  t.after(()=>{depth.dispose();skin.dispose();});
  const {visible}=inspectSeat(depth);
  const version=upload(),before=skin.boneMatrices!.slice();
  for(const [time,x,revision] of [[0,0,0],[0,0,0],[.6,0,1],[.6,0,1],[.6,1,2]] as const){
    scene.position.x=x;draw(time,9);
    for(const vertex of [3,1,0,2]){
      visible(pupil,vertex);
      assert.equal(upload(),version+revision);
    }
    if(revision)assert.notDeepEqual(skin.boneMatrices,before);
  }
  draw(.6,20);assert.equal(pupil.visible,false);
  draw(0,9);assert.equal(pupil.visible,true);
  assert.equal(upload(),version+3);
});

for(const jog of [false,true])test("行人投影按姿态而非视图数更新：跑步="+jog,t=>{
  const shape=new BufferGeometry();
  shape.setAttribute("position",new Float32BufferAttribute([0,.4,0,0,.4,.1,0,.08,.16],3));
  shape.setAttribute("_surface",new Float32BufferAttribute([45,46,48],1));
  const {mesh,pose}=dressWalker(shape,new MeshLambertMaterial(),.95,.37,jog);
  const indices=shape.getAttribute("skinIndex"),skin=mesh.skeleton;
  assert.ok(indices.array instanceof Uint8Array);
  assert.equal(indices.getX(2),15);
  skin.computeBoneTexture();t.after(()=>skin.dispose());
  const project=()=>{mesh.updateMatrixWorld();skin.update();return skin.boneTexture!.version;};
  pose(.83,1/60,.019,.95,.16,true);
  const version=project(),initial=skin.boneMatrices!.slice();
  assert.equal(project(),version);
  pose(.85,1/60,.021,.97,.14,false);
  for(const [x,revision] of [[0,1],[.1,2],[.1,2],[0,3],[0,3]] as const){
    mesh.position.x=x;
    assert.equal(project(),version+revision);
    assert.notDeepEqual(skin.boneMatrices,initial);
  }
});
