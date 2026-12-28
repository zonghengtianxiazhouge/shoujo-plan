import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { LightRig } from "../src/life3d/lighting.ts";

// Exercise the converted material, including the uniform handed to the
// shared actor program. Separate GLBs can reuse or rename their mesh nodes.
const rig=new LightRig(new T.Scene());
function contact(id:string|undefined,meshName:string,materialName:string,index=1){
  const root=new T.Group();
  if(id)root.userData.castAsset=id;
  const base=new T.MeshStandardMaterial();
  base.name=materialName;
  const mesh=new T.SkinnedMesh(new T.BufferGeometry(),base);
  const head=new T.Bone();head.name="head";
  mesh.bind(new T.Skeleton([...Array.from({length:index},()=>new T.Bone()),head]));
  mesh.name=meshName;root.add(mesh);
  rig.paint(root,true,false);
  const shader={...T.ShaderLib.toon!,uniforms:{}} as T.WebGLProgramParametersWithUniforms;
  mesh.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  assert.ok(mesh.castShadow && mesh.receiveShadow && mesh.layers.isEnabled(2));
  assert.match(shader.fragmentShader,/gl_FragColor\.a\+=paintedContact/);
  return (shader.uniforms.contactProfile!.value as T.Vector2).toArray();
}

test("头部使用实际骨骼序号，材质槽决定脸和颈部权重，不依赖网格名",()=>{
  for(const [index,id] of ["chinatsu","rina","new_friend"].entries()){
    for(const joint of [index,1,4]) assert.deepEqual(contact(id,"Head_1",id+"_Head",joint),[.9,joint]);
    for(const [layer,weight] of [
      ["Head_NeckInset",.52],["Face_Eyes",.9],["Face_Lashes",.9],["Face_Mouth",.9],
      ["Hair",0],["Hair_Accessory",0],["Hands",0],["Uniform",0]
    ] as const) assert.deepEqual(contact(id,layer+"_1",id+"_"+layer),[weight,-1],layer);
  }
});

test("同张澪图集的脸和身体分开处理；没有匹配人物时不得借用他人材质",()=>{
 for (const [id,mesh,material,expected] of [
   [undefined,"Mio_Face","Mio • Portrait",.9],["mio","Mio_Mesh","Mio • Portrait",.52],
   [undefined,"Head","chinatsu_Head",0],["rina","Head","other_Head",0]
 ] as const) assert.deepEqual(contact(id,mesh,material),[expected,-1]);
});
