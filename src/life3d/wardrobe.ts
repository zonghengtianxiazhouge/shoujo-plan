import { SkinnedMesh } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

/** The normal scene renders just the uniform. The other scene contains a fitted,
 * independently bound garment. Share the live skeleton, not a copy of its pose. */
export function mioOutfits(data:GLTF) {
  const uniform=data.scene.getObjectByName("Mio_Uniform");
  const pajamas=data.scenes.find(s=>s.name==="Wardrobe")?.getObjectByName("Mio_Pajamas");
  if(!(uniform instanceof SkinnedMesh) || !(pajamas instanceof SkinnedMesh))
    throw Error("澪的模型缺少校服或雾蓝睡衣");
  const rig=uniform.skeleton, garment=pajamas.skeleton;
  if(rig.bones.length!==garment.bones.length ||
     rig.bones.some((bone,i)=>garment.bones[i]!.name!=="Sleep_"+bone.name ||
       !rig.boneInverses[i]!.equals(garment.boneInverses[i]!)))
    throw Error("澪的睡衣与角色骨架不匹配");
  pajamas.bind(rig,uniform.bindMatrix);
  pajamas.visible=false;
  pajamas.frustumCulled=false;
  uniform.parent!.add(pajamas);
  return {uniform,pajamas};
}
