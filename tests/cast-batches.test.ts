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
  function sample(t:number){
    head.position.y=.71*t;head.rotation.x=-.46*t;base.rotation.z=.2*t;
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

for(const id of ["rina","chinatsu","new_friend"])test(id+"：合批后的连续蒙皮、换装与接触光对照独立原件",t=>{
  const names=["Face_Eyes","Face_Lashes","Face_Mouth","Hair","Hair_Accessory","Hair_Ponytail","Hands",
    "Head","Head_NeckInset","Shoes","Top","Top_Trim"];
  const lights=new LightRig(new T.Scene());
  t.after(()=>lights.release());
  const before=subject(names,id),after=subject(names,id);
  const {rig,data}=after;
  compactCast(data);
  assert.deepEqual(rig.children.map(o=>o.name),["spine","Face_Eyes","Hair","Head","Head_NeckInset","Shoes","Top"]);
  assert.ok(after.meshes[0]!.geometry.index instanceof T.Uint16BufferAttribute);
  for(const equipped of [true,false,true]){
    for(const root of [before.rig,after.rig]){
      for(const name of ["Top","Top_Trim"]){
        const piece=root.getObjectByName(name);
        if(piece)piece.visible=equipped;
      }
    }
    for(const frame of [0,.35,1,.35]){
      const expected=before.sample(frame);
      assert.deepEqual(after.sample(frame),expected,id+" "+equipped+" @ "+frame);
    }
  }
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
});

// Last addressable 16-bit vertex, the restart marker and a larger mesh.
for(const count of [65532,65533,65535])test("衣片拼接保留三角形与索引宽度："+count,()=>{
  const {meshes,data}=subject(["Top","Top_Trim"]);
  const first=meshes[0]!,g=first.geometry;
  for(const [name,a] of Object.entries(g.attributes)){
    const Type=a.array instanceof Uint8Array?Uint8Array:Float32Array;
    g.setAttribute(name,new T.BufferAttribute(new Type(count*a.itemSize),a.itemSize));
  }
  compactCast(data);
  assert.equal(first.geometry.index!.array.BYTES_PER_ELEMENT,count+2>=65535?4:2);
  assert.deepEqual([...first.geometry.index!.array],[2,0,1,count+2,count,count+1]);
});

test("连续性边界：布局、身份和轨道不明时不跨片压缩",()=>{
  const split=subject(["Hair","Hair_Accessory","Hands","Top","Skirt","Top_Trim"]);
  split.meshes[2]!.geometry.deleteAttribute("tangent");
  const foreign=subject(["Hair","Hair_Accessory"],"unknown");
  const animated=subject(["Face_Eyes","Face_Lashes"]);
  animated.track.name="Face_Lashes.position";
  for(const [model,pieces,firstCount] of [
    [split,["Hair","Hands","Top","Skirt","Top_Trim"],6],
    [foreign,["Hair","Hair_Accessory"],3],
    [animated,["Face_Eyes","Face_Lashes"],3],
  ] as const){
    const original=model.sample(.8);
    compactCast(model.data);
    assert.deepEqual(model.rig.children.map(o=>o.name),["spine",...pieces]);
    assert.equal(model.meshes[0]!.geometry.index!.count,firstCount);
    assert.deepEqual(model.sample(.8),original);
  }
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
  const reference=subject(["Top","Top_Trim"]);
  compactCast(reference.data);
  assert.equal(reference.meshes[0]!.geometry.index!.count,6);
  for(const mutate of changes){
    const probe=subject(["Top","Top_Trim"]);
    mutate(probe.meshes[1]!);
    const before=probe.rig.children.slice();
    compactCast(probe.data);
    assert.deepEqual(probe.rig.children,before,mutate.toString());
    assert.deepEqual(probe.meshes.map(piece=>piece.geometry.index!.count),[3,3]);
  }
});
