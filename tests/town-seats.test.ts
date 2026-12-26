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

test("背景座位骨骼纹理在多视角和暂停时复用，动作或位置改变及时重传",()=>{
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
  const version=upload(),before=skin.boneMatrices.slice();
  const peers=scene.children.filter((m):m is SkinnedMesh=>m instanceof SkinnedMesh&&m.visible&&m.name.startsWith("pupil"));
  assert.ok(new Set(peers.map(p=>p.skeleton)).size<peers.length);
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
  const below=lens(new Vector3(0,-.715,.186).applyMatrix4(pupil.matrixWorld));
  assert.ok(below.intersectsObject(pupil));
  assert.equal(pupil.intersectsFrustum(below),false);
  assert.equal(pupil.getObjectByName("seatDepth")!.intersectsFrustum(below),false);
  for(const peer of peers){
    const rig=peer.skeleton,indices=peer.geometry.getAttribute("skinIndex");
    const first=rig.bones.findIndex(b=>b.parent===peer);
    assert.ok(first>=0);
    rig.update();
    assert.ok(rig.boneMatrices);
    for(let j=0;j<4;j++){
      const i=first+j;
      assert.equal(indices.getX(j),i);
      // The weighted sleeve blends toward the same pupil's stationary seat.
      assert.equal(indices.getY(j),first);
      const matrix=new Matrix4().multiplyMatrices(rig.bones[i]!.matrixWorld,rig.boneInverses[i]!);
      assert.deepEqual(rig.boneMatrices.slice(16*i,16*i+16),Float32Array.from(matrix.elements));
      visible(peer,j);
    }
  }
  assert.equal(upload(),version);
  draw(0,9);assert.equal(upload(),version);
  draw(.6,9);assert.equal(upload(),version+1);
  assert.notDeepEqual(skin.boneMatrices,before);
  scene.position.x+=1;draw(.6,9);assert.equal(upload(),version+2);
  visible(pupil,3);
  draw(.6,20);assert.equal(pupil.visible,false);
  draw(0,9);assert.equal(pupil.visible,true);
  assert.equal(upload(),version+3);
  depth.dispose();skin.dispose();
});

test("同一帧的路人与跑者复用骨骼纹理，新步态和外部位移仍更新",()=>{
  const shape=new BufferGeometry();
  shape.setAttribute("position",new Float32BufferAttribute([0,.4,0,0,.4,.1,0,.08,.16],3));
  shape.setAttribute("_surface",new Float32BufferAttribute([45,46,48],1));
  for(const jog of [false,true]){
    const {mesh,pose}=dressWalker(shape,new MeshLambertMaterial(),.95,.37,jog);
    const indices=shape.getAttribute("skinIndex");
    assert.ok(indices.array instanceof Uint8Array);
    assert.equal(indices.getX(2),15);
    const skin=mesh.skeleton;
    skin.computeBoneTexture();
    const draw=()=>{mesh.updateMatrixWorld();skin.update();return skin.boneTexture!.version;};
    pose(.83,1/60,.019,.95,.16,true);
    const version=draw();
    assert.ok(skin.boneMatrices);
    const before=skin.boneMatrices.slice();
    assert.equal(draw(),version);
    pose(.85,1/60,.021,.97,.14,false);
    assert.equal(draw(),version+1);
    assert.notDeepEqual(skin.boneMatrices,before);
    mesh.position.x+=.1;
    assert.equal(draw(),version+2);
    skin.dispose();
  }
});
