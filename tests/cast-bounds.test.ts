import assert from "node:assert/strict";
import test from "node:test";
import {
  Bone,BufferGeometry,Float32BufferAttribute,Frustum,Group,Matrix4,OrthographicCamera,
  DirectionalLight,DoubleSide,Mesh,MeshDepthMaterial,MeshLambertMaterial,Scene,Texture,
  Skeleton,SkinnedMesh,Uint8BufferAttribute,Vector3,
} from "three";
import {castBounds} from "../src/life3d/cast-bounds.ts";
import {LightRig} from "../src/life3d/lighting.ts";
import {beginCastViews,endCastViews,prepareCastViews} from "../src/life3d/cast-views.ts";
import {installShadowCover} from "../src/life3d/walk/shadow-cover.ts";
import {solidPanels} from "../src/life3d/walk/sight.ts";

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
  for(const [angle,x,y,z] of [[.17,1.2,.9,1.06],[1.91,.73,1.3,1.12],[-2.77,1.2,.9,1.06],[.17,1,1,1]] as const){
    root.scale.set(x,y,z);
    root.position.set(156+angle,3.6,-102);
    root.rotation.y=.63*angle;arm.rotation.z=angle;hand.rotation.x=angle*.73;
    root.updateMatrixWorld();
    const posed=Array.from({length:mesh.geometry.attributes.position!.count},
      (_,i)=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld));
    // The centre of a weighted triangle can hit a narrow lens even if all three corners miss.
    const centre=posed.reduce((p,v)=>p.add(v),new Vector3()).divideScalar(posed.length);
    const far=lens(new Vector3());
    assert.equal(mesh.intersectsFrustum(far),false);
    for(const point of [centre,...posed])assert.ok(mesh.intersectsFrustum(lens(point)));
    assert.equal(mesh.intersectsFrustum(far),false);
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
  const miss=lens(new Vector3(10,10,10));
  for(const view of [close,miss,close]){
    assert.equal(mesh.intersectsFrustum(view),view===close);
  }
  assert.equal(probes,2);
});

for(const kind of ["face","coat","weights","displaced","depth","ordinary"]){
  test("骨骼包围盒只接管已知布局："+kind,()=>{
    const {root,mesh}=subject(),g=mesh.geometry;
    if(kind==="face")g.morphAttributes.position=[new Float32BufferAttribute([0,0,0,1,1,1,2,2,2],3)];
    if(kind==="coat")g.setAttribute("_mio_panel",new Float32BufferAttribute([0,0,1],1));
    if(kind==="weights")g.getAttribute("skinWeight").setX(0,.5);
    if(kind==="displaced")mesh.material=new MeshLambertMaterial({displacementMap:new Texture()});
    if(kind==="depth")mesh.customDepthMaterial=new MeshDepthMaterial();
    castBounds(root);
    assert.equal(mesh.frustumCulled,kind==="ordinary");
  });
}

test("澪的衣片保留桌边抬袖和坐垫回弹，镜头切换不复用剔除结果",()=>{
  const {root,mesh}=subject(),g=mesh.geometry;
  // All vertices are below the desktop before the garment shader runs.
  g.setAttribute("_mio_panel",new Float32BufferAttribute([2,1,4],1));
  g.getAttribute("position").setY(2,.2);
  const rig=new LightRig(new Scene());
  rig.paint(root,true,false);
  assert.equal(mesh.frustumCulled,true);
  for(const angle of [-1.3,0,.87,0,-1.3]){
    root.rotation.z=angle;
    root.scale.set(.7,1.35,1.18);
    root.updateMatrixWorld();
    const sleeve=mesh.getVertexPosition(0,new Vector3()).setY(.73825).applyMatrix4(mesh.matrixWorld);
    const seam=mesh.getVertexPosition(1,new Vector3()).add(new Vector3(0,.064,0)).applyMatrix4(mesh.matrixWorld);
    beginCastViews();
    try{
      const miss=new Vector3(30,12,-7);
      const visible=[miss,sleeve,seam,miss,seam,sleeve].map(point=>mesh.intersectsFrustum(lens(point)));
      assert.deepEqual(visible,[false,true,true,false,true,true]);
    }finally{endCastViews();}
  }
  rig.release();
});

test("复用衣片的探索角色按自己的关节、逆绑定和顶点版本建立范围",()=>{
  const rig=new LightRig(new Scene()),first=subject();
  const g=first.mesh.geometry;
  g.setAttribute("_mio_panel",new Float32BufferAttribute([0,1,4],1));
  rig.paint(first.root,true,false);
  const visit=subject();
  visit.mesh.geometry=g;
  visit.mesh.skeleton.boneInverses[1]!.premultiply(new Matrix4().makeTranslation(17,0,0));
  visit.hand.position.y+=.8;
  visit.root.updateMatrixWorld();
  rig.paint(visit.root,true,false);
  const hand=visit.mesh.getVertexPosition(2,new Vector3()).applyMatrix4(visit.mesh.matrixWorld);
  const inFrame=(point:Vector3,...cast:ReturnType<typeof subject>[])=>{
    const f=lens(point);
    return cast.map(actor=>actor.mesh.intersectsFrustum(f));
  };
  assert.deepEqual(inFrame(hand,first,visit),[false,true]);

  const next=subject(),pos=g.getAttribute("position");
  pos.setX(2,-12);pos.needsUpdate=true;
  next.mesh.geometry=g;
  rig.paint(next.root,true,false);
  const changed=next.mesh.getVertexPosition(2,new Vector3()).applyMatrix4(next.mesh.matrixWorld);
  assert.deepEqual(inFrame(changed,next,first),[true,true],"新旧实例都不能按过期顶点剔除");
  rig.release();
});

test("只有日光能略过屋顶下的投影；同一姿态的普通视图及下一帧伸出的手不受影响",()=>{
  const {root,mesh,hand}=subject();
  const scene=new Scene(),light=new DirectionalLight();
  const roof=new BufferGeometry().setIndex([0,1,2,0,2,3]);
  roof.setAttribute("position",new Float32BufferAttribute([-8,0,-7,8,0,-7,8,0,7,-8,0,7],3));
  roof.setAttribute("_surface",new Float32BufferAttribute([0,0,0,0],1));
  const wing=new Mesh(roof,new MeshLambertMaterial({side:DoubleSide}));
  wing.name="schoolWing";wing.position.y=4.2;wing.layers.mask=7;wing.castShadow=true;
  light.position.set(1,16,-1.5);light.target.position.copy(root.position);
  scene.add(root,wing,light,light.target);scene.updateMatrixWorld(true);
  wing.matrixAutoUpdate=wing.matrixWorldAutoUpdate=false;
  light.shadow.updateMatrices(light);
  installShadowCover(scene,light,solidPanels);
  const view=light.shadow.getFrustum(),eye=view.clone();
  castBounds(root);
  for(const raised of [false,true,false,true,false]){
    hand.position.y=raised?1.6:.5;
    root.updateMatrixWorld();
    beginCastViews();
    try{
      const passes=[eye,view,eye,view].map(f=>mesh.intersectsFrustum(f));
      assert.deepEqual(passes,[true,raised,true,raised]);
    }finally{endCastViews();}
  }
});

test("同次姿态的各视图共用骨骼上传与世界包围盒，但分别判断入镜；域外保持逐次更新",()=>{
  const {root,mesh,hand}=subject();
  const free=prepareCastViews(root);
  castBounds(root);
  const rig=mesh.skeleton;
  rig.computeBoneTexture();
  const upload=()=>{rig.update();return rig.boneTexture!.version;};
  let version=upload();
  for(const x of [4,65,-71,4]){
    root.position.x=x;
    hand.rotation.x=x*.03;
    root.updateMatrixWorld();
    const point=mesh.getVertexPosition(2,new Vector3()).applyMatrix4(mesh.matrixWorld);
    beginCastViews();
    try{
      const outside=lens(new Vector3()),inside=lens(point);
      inside.containsPoint=()=>assert.fail("rebuilding an unchanged world envelope");
      const passes=[outside,inside,outside,inside].map(f=>[mesh.intersectsFrustum(f),upload()]);
      version++;
      assert.deepEqual(passes,[[false,version],[true,version],[false,version],[true,version]]);
      const matrix=new Matrix4().multiplyMatrices(hand.matrixWorld,rig.boneInverses[1]!);
      assert.deepEqual(rig.boneMatrices!.slice(16,32),Float32Array.from(matrix.elements));
    }finally{endCastViews();}
  }
  assert.deepEqual([upload(),upload()],[version+1,version+2]);
  free();
  assert.equal(rig.update,Skeleton.prototype.update);
  rig.dispose();
});

test("仅同一角色中指向相同关节顺序和逆绑数据的空白克隆共用骨骼纹理",()=>{
  const {root,mesh,arm,hand}=subject();
  const same=mesh.clone(),other=mesh.clone(),reversed=mesh.clone(),fresh=mesh.clone();
  same.skeleton=mesh.skeleton.clone();
  same.bindMatrix.makeTranslation(1,0,0);
  other.skeleton=new Skeleton([arm,hand],mesh.skeleton.boneInverses.slice());
  reversed.skeleton=new Skeleton([hand,arm],mesh.skeleton.boneInverses);
  fresh.skeleton=mesh.skeleton.clone();
  fresh.skeleton.computeBoneTexture();
  root.add(same,other,reversed,fresh);
  const free=prepareCastViews(root);
  const sharing=[same,other,reversed,fresh].map(candidate=>candidate.skeleton===mesh.skeleton);
  assert.deepEqual(sharing,[true,false,false,false]);
  assert.equal(same.bindMatrix.elements[12],1,"局部偏移不可被共享骨架覆盖");
  free();fresh.skeleton.dispose();
});

test("无挂件骨链仍更新矩阵，深层临时添加挂件立即恢复投影；卸载拆除监听",()=>{
  const {root,arm,hand}=subject();
  const tip=new Bone(),other=new Bone(),end=new Bone(),held=new Group();
  tip.position.x=.2;
  hand.add(tip);other.add(end);root.add(other);
  const free=prepareCastViews(root);
  const projection=()=>{
    const visible=new Set<Group>();
    root.traverseVisible(node=>{if(node instanceof Group)visible.add(node);});
    return [arm.visible,other.visible,visible.has(held)];
  };
  assert.deepEqual(projection(),[false,false,false]);
  for(const x of [0,-4,12]){
    root.position.x=x;root.updateMatrixWorld();
    assert.equal(tip.matrixWorld.elements[12],x+.2);
  }
  tip.add(held);
  assert.deepEqual(projection(),[true,false,true]);
  free();assert.deepEqual(projection(),[true,true,true]);
  other.visible=false;end.add(new Group());
  assert.equal(other.visible,false,"卸载后不再监听新挂件");
});
