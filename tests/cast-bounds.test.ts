import assert from "node:assert/strict";
import test from "node:test";
import {
  Bone,BufferGeometry,Float32BufferAttribute,Frustum,Group,Matrix4,OrthographicCamera,
  Skeleton,SkinnedMesh,Uint8BufferAttribute,Vector3,
} from "three";
import {castBounds} from "../src/life3d/cast-bounds.ts";

function subject(){
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute([-.08,0,0,.1,.4,.2,-.2,.7,.04],3));
  geometry.setAttribute("skinIndex",new Uint8BufferAttribute([0,0,0,0,0,1,0,0,1,0,0,0],4));
  geometry.setAttribute("skinWeight",new Float32BufferAttribute([1,0,0,0,.35,.65,0,0,1,0,0,0],4));
  const arm=new Bone(),hand=new Bone(),mesh=new SkinnedMesh(geometry),root=new Group();
  arm.position.y=.15;hand.position.y=.5;arm.add(hand);
  root.add(mesh,arm);
  root.position.set(1,3,-2);mesh.position.x=.1;
  root.updateMatrixWorld();
  mesh.bind(new Skeleton([arm,hand]));
  mesh.computeBoundingSphere();
  mesh.frustumCulled=false;
  return {root,arm,hand,mesh};
}

function lens(p:Vector3){
  const camera=new OrthographicCamera(-.001,.001,.001,-.001,.1,1);
  camera.position.copy(p);camera.position.z+=.5;
  camera.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
}

test("随骨骼变形的同伴按各镜头裁剪；混合权重、换位和非均匀缩放不漏画",()=>{
  const {root,arm,hand,mesh}=subject();
  const original=mesh.boundingSphere!.clone();
  castBounds(root);
  assert.equal(mesh.frustumCulled,true);
  for(const angle of [.17,1.91,-2.77,.17]){
    root.scale.set(1.2,.9,1.06);
    root.position.set(156+angle,3.6,-102);
    root.rotation.y=.63*angle;arm.rotation.z=angle;hand.rotation.x=angle*.73;
    root.updateMatrixWorld();
    for(let i=0;i<3;i++){
      const point=mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld);
      assert.equal(mesh.intersectsFrustum(lens(new Vector3())),false);
      assert.ok(mesh.intersectsFrustum(lens(point)));
    }
  }
  assert.deepEqual(mesh.boundingSphere,original);
});

test("近景首个骨骼包围盒中心已入镜时直接保留，不影响下一台相机",()=>{
  const {root,mesh}=subject();
  castBounds(root);
  const close=new Frustum();
  let probes=0;
  close.containsPoint=p=>{probes++;return Number.isFinite(p.y);};
  close.intersectsBox=()=>assert.fail("unnecessary union");
  assert.ok(mesh.intersectsFrustum(close));
  assert.equal(probes,1);
  assert.equal(mesh.intersectsFrustum(lens(new Vector3(10,10,10))),false);
});

test("带表情、额外衣料位移或非归一化权重的网格保留不裁剪路径",()=>{
  for(const kind of ["face","coat","weights"]){
    const {root,mesh}=subject(),g=mesh.geometry;
    if(kind==="face")g.morphAttributes.position=[new Float32BufferAttribute([0,0,0,1,1,1,2,2,2],3)];
    if(kind==="coat")g.setAttribute("_mio_panel",new Float32BufferAttribute([0,0,1],1));
    if(kind==="weights")g.getAttribute("skinWeight").setX(0,.5);
    castBounds(root);
    assert.equal(mesh.frustumCulled,false);
  }
});
