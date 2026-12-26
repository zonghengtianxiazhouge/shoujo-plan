import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import type {GLTF} from "three/addons/loaders/GLTFLoader.js";
import {compactCast} from "../src/life3d/cast-batches.ts";
import {LightRig} from "../src/life3d/lighting.ts";

function subject(names:string[],id="rina"){
  const scene=new T.Group(),rig=new T.Object3D(),map=new T.Texture();
  rig.name=id+"_Rig";scene.add(rig);
  const base=new T.Bone(),head=new T.Bone();
  base.name="spine";head.name="head";
  base.add(head);rig.add(base);
  const bones=new T.Skeleton([base,head]);
  const meshes=names.map((name,i)=>{
    const g=new T.BufferGeometry().setIndex([2,0,1]);
    g.setAttribute("position",new T.Float32BufferAttribute([i,0,0,i,1,.2,i,.2,.6],3));
    g.setAttribute("normal",new T.Float32BufferAttribute([1,0,0,1,0,0,1,0,0],3));
    g.setAttribute("tangent",new T.Float32BufferAttribute([0,1,0,1,0,1,0,1,0,1,0,1],4));
    g.setAttribute("uv",new T.Float32BufferAttribute([0,0,1,0,0,1],2));
    g.setAttribute("skinIndex",new T.Uint8BufferAttribute([0,0,0,0,0,1,0,0,1,0,0,0],4));
    g.setAttribute("skinWeight",new T.Float32BufferAttribute([1,0,0,0,.25,.75,0,0,1,0,0,0],4));
    const m=new T.MeshStandardMaterial({side:T.DoubleSide,map});
    m.name=id+"_"+name;
    const mesh=new T.SkinnedMesh(g,m);
    mesh.name=name;mesh.userData={name,slot:name};mesh.bind(bones,new T.Matrix4());rig.add(mesh);
    return mesh;
  });
  const track=new T.VectorKeyframeTrack("head.position",[0,1],[0,0,0,0,1,0]);
  const data={scene,animations:[new T.AnimationClip("sit",1,[track])]} as GLTF;
  function sample(){
    head.position.y=.71;head.rotation.x=-.46;base.rotation.z=.2;
    scene.updateMatrixWorld(true);
    const values:number[]=[];
    scene.traverseVisible(m=>{
      if(!(m instanceof T.SkinnedMesh))return;
      const index=m.geometry.index!;
      for(let j=0;j<index.count;j++){
        const i=index.getX(j),point=m.getVertexPosition(i,new T.Vector3());
        values.push(...point.toArray(),m.geometry.attributes.uv!.getX(i),m.geometry.attributes.uv!.getY(i));
      }
    });
    return values;
  }
  return {rig,data,meshes,track,sample};
}

test("同一贴图的连续衣片保持蒙皮、三角顺序、人物接触光与换装挂点",()=>{
  const names=["Face_Eyes","Face_Lashes","Face_Mouth","Hair","Hair_Accessory","Hair_Ponytail","Hands",
    "Head","Head_NeckInset","Shoes","Top","Top_Trim"];
  const lights=new LightRig(new T.Scene());
  for(const id of ["rina","chinatsu","new_friend"]){
    const before=subject(names,id),after=subject(names,id);
    const {rig,data}=after;
    compactCast(data);
    assert.deepEqual(rig.children.map(o=>o.name),["spine","Face_Eyes","Hair","Head","Head_NeckInset","Shoes","Top"]);
    assert.ok(after.meshes[0]!.geometry.index instanceof T.Uint16BufferAttribute);
    assert.deepEqual(after.sample(),before.sample());
    for(const root of [before.rig,after.rig]){
      root.getObjectByName("Top")!.visible=false;
      const trim=root.getObjectByName("Top_Trim");
      if(trim)trim.visible=false;
    }
    assert.deepEqual(after.sample(),before.sample());
    data.scene.userData.castAsset=id;
    lights.paint(data.scene,true,false);
    const profiles=rig.children.filter((o):o is T.SkinnedMesh=>o instanceof T.SkinnedMesh).map(mesh=>{
      assert.ok(mesh.castShadow&&mesh.receiveShadow&&mesh.layers.isEnabled(2));
      assert.ok(mesh.material instanceof T.MeshToonMaterial);
      const shader={...T.ShaderLib.toon!,uniforms:{}} as T.WebGLProgramParametersWithUniforms;
      mesh.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
      return shader.uniforms.contactProfile!.value.toArray();
    });
    assert.deepEqual(profiles,[[.9,-1],[0,-1],[.9,1],[.52,-1],[0,-1],[0,-1]]);
  }
  lights.release();
});

test("衣片偏移越过 16 位保留索引时不截断后续三角形",()=>{
  const {meshes,data}=subject(["Top","Top_Trim"]);
  const first=meshes[0]!,g=first.geometry;
  for(const [name,a] of Object.entries(g.attributes)){
    const Type=a.array instanceof Uint8Array?Uint8Array:Float32Array;
    g.setAttribute(name,new T.BufferAttribute(new Type(65535*a.itemSize),a.itemSize));
  }
  compactCast(data);
  assert.ok(first.geometry.index!.array instanceof Uint32Array);
  assert.deepEqual([...first.geometry.index!.array],[2,0,1,65537,65535,65536]);
});

test("缺少切线的手单独保留；不越过其他绘制、身份不明的模型或非骨骼轨道",()=>{
  const {meshes,data,rig}=subject(["Hair","Hair_Accessory","Hands","Top","Skirt","Top_Trim"]);
  meshes[2]!.geometry.deleteAttribute("tangent");
  compactCast(data);
  assert.deepEqual(rig.children.map(o=>o.name),["spine","Hair","Hands","Top","Skirt","Top_Trim"]);
  assert.equal(meshes[0]!.geometry.index!.count,6);
  const other=subject(["Hair","Hair_Accessory"],"unknown");
  compactCast(other.data);assert.equal(other.rig.children.length,3);
  const animated=subject(["Face_Eyes","Face_Lashes"]);
  animated.track.name="Face_Lashes.position";
  compactCast(animated.data);assert.equal(animated.rig.children.length,3);
});

test("不同的层、骨架、材质、显隐、绑定、形变和裁段不能合并",()=>{
  type Piece=ReturnType<typeof subject>["meshes"][number];
  const changes:((o:Piece)=>void)[]=[
    o=>o.layers.enable(3),o=>o.renderOrder++,o=>o.castShadow=true,o=>o.customDepthMaterial=new T.MeshDepthMaterial(),
    o=>o.skeleton=new T.Skeleton(o.skeleton.bones),o=>o.bindMatrix.elements[12]=.04,o=>o.position.x=.01,
    o=>o.add(new T.Group()),o=>o.visible=false,o=>o.userData.name="Skirt",o=>o.material.name="rina_Head",
    o=>o.material.transparent=true,o=>o.material.map=new T.Texture(),o=>o.material.emissive.set(0xff0000),
    o=>o.geometry.morphAttributes.position=[o.geometry.attributes.position!],o=>o.geometry.setDrawRange(0,0),
  ];
  for(const change of changes){
    const {meshes,data,rig}=subject(["Top","Top_Trim"]);
    change(meshes[1]!);compactCast(data);
    assert.equal(rig.children.length,3,change.toString());
    assert.equal(meshes[0]!.geometry.index!.count,3);
  }
});
