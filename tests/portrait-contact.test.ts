import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { LightRig } from "../src/life3d/lighting.ts";

// Exercise the converted material, including the uniform handed to the
// shared actor program. Separate GLBs can reuse or rename their mesh nodes.
const rig=new LightRig(new T.Scene());
function contact(id:string|undefined,meshName:string,materialName:string){
  const root=new T.Group();
  if(id)root.userData.castAsset=id;
  const base=new T.MeshStandardMaterial();
  base.name=materialName;
  const mesh=new T.SkinnedMesh(new T.BufferGeometry(),base);
  const head=new T.Bone();head.name="head";
  mesh.bind(new T.Skeleton([new T.Bone(),head]));
  mesh.name=meshName;root.add(mesh);
  rig.paint(root,true,false);
  const shader={...T.ShaderLib.toon!,uniforms:{}} as T.WebGLProgramParametersWithUniforms;
  mesh.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  assert.ok(mesh.castShadow && mesh.receiveShadow && mesh.layers.isEnabled(2));
  assert.match(shader.fragmentShader,/gl_FragColor\.a\+=paintedContact/);
  return (shader.uniforms.contactProfile!.value as T.Vector2).toArray();
}

for(const id of ["chinatsu","rina","new_friend"]){
  test(id+": the painted face and all its features get Mio's contact strength, not the hair or clothes",()=>{
    assert.deepEqual(contact(id,"Head_1",id+"_Head"),[.9,1]); // actual head joint, not a fixed index
    assert.deepEqual(contact(id,"Neck",id+"_Head_NeckInset"),[.52,-1]);
    for(const layer of ["Face_Eyes","Face_Lashes","Face_Mouth"])
      assert.deepEqual(contact(id,layer+"_1",id+"_"+layer),[.9,-1],layer);
    for(const layer of ["Hair","Hair_Accessory","Hands","Uniform"])
      assert.deepEqual(contact(id,layer,id+"_"+layer),[0,-1],layer);
  });
}

test("Mio's shared atlas keeps distinct face and body weights; stray names do not opt in",()=>{
  assert.deepEqual(contact(undefined,"Mio_Face","Mio • Portrait"),[.9,-1]);
  assert.deepEqual(contact("mio","Mio_Mesh","Mio • Portrait"),[.52,-1]);
  assert.deepEqual(contact(undefined,"Head","chinatsu_Head"),[0,-1]);
  assert.deepEqual(contact("rina","Head","other_Head"),[0,-1]);
});
