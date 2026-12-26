import {AttachedBindMode,Box3,SkinnedMesh,Vector3,type Bone,type Object3D} from "three";
import {castView} from "./cast-views.ts";
import {shadowCover} from "./walk/shadow-cover.ts";

// Each vertex is a non-negative blend of positions supplied by its joints.
// Enclose each joint's contributions in bind space, not the bind-pose mesh
// in one fixed sphere: a seated arm or running shoe can leave that sphere.
function contributions(mesh:SkinnedMesh){
  const {geometry,skeleton}=mesh;
  if(mesh.bindMode!==AttachedBindMode||geometry.morphAttributes.position?.length||
    geometry.hasAttribute("_mio_panel")||mesh.name.startsWith("prop_")||mesh.customDepthMaterial)return;
  const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  if(materials.some(m=>"displacementMap" in m&&m.displacementMap))return;
  const positions=geometry.getAttribute("position"),weights=geometry.getAttribute("skinWeight");
  const indices=geometry.getAttribute("skinIndex"),ranges=new Map<Bone,Box3>();
  const p=new Vector3(),local=new Vector3();
  for(let i=0;i<positions.count;i++){
    p.fromBufferAttribute(positions,i).applyMatrix4(mesh.bindMatrix);
    let sum=0;
    for(let j=0;j<4;j++){
      const weight=weights.getComponent(i,j);
      if(weight===0)continue;
      if(weight<0)return;
      sum+=weight;
      const index=indices.getComponent(i,j),bone=skeleton.bones[index]!;
      let box=ranges.get(bone);
      if(!box)ranges.set(bone,box=new Box3());
      box.expandByPoint(local.copy(p).applyMatrix4(skeleton.boneInverses[index]!));
    }
    if(!Number.isFinite(sum)||Math.abs(sum-1)>1e-6)return;
  }
  return Array.from(ranges,([bone,box])=>({
    bone,center:box.getCenter(new Vector3()),half:box.getSize(new Vector3()).multiplyScalar(.5),
  }));
}

// Only regular companion skins. Keep the original sorting centres and test
// each camera separately, including the work light, sunlight and mirrors.
export function castBounds(root:Object3D){
  const point=new Vector3();
  root.traverse(mesh=>{
    if(!(mesh instanceof SkinnedMesh))return;
    const parts=contributions(mesh);
    if(!parts?.length)return;
    const world=new Box3();
    let built=0;
    mesh.intersectsFrustum=view=>{
      // Only the enclosing world box is shared, never a camera's decision.
      const cover=shadowCover(view);
      if(castView&&built===castView)return view.intersectsBox(world)&&!cover?.hides(world);
      world.makeEmpty();
      const {min,max}=world;
      for(const {bone,center,half} of parts){
        const matrix=bone.matrixWorld;
        point.copy(center).applyMatrix4(matrix);
        // A centre inside this view guarantees the final union intersects.
        // For a covered light the blocker must hide the whole skin.
        if(!cover&&bone===parts[0]!.bone&&view.containsPoint(point))return true;
        // Transform the half-extents with the absolute linear matrix.
        // This encloses all eight corners, even under non-uniform scale.
        const e=matrix.elements,{x,y,z}=half;
        const dx=Math.abs(e[0])*x+Math.abs(e[4])*y+Math.abs(e[8])*z;
        const dy=Math.abs(e[1])*x+Math.abs(e[5])*y+Math.abs(e[9])*z;
        const dz=Math.abs(e[2])*x+Math.abs(e[6])*y+Math.abs(e[10])*z;
        min.x=Math.min(min.x,point.x-dx);max.x=Math.max(max.x,point.x+dx);
        min.y=Math.min(min.y,point.y-dy);max.y=Math.max(max.y,point.y+dy);
        min.z=Math.min(min.z,point.z-dz);max.z=Math.max(max.z,point.z+dz);
      }
      // Allow for float32 bone textures and normalized weights at town scale.
      world.expandByScalar(.005);
      built=castView;
      return view.intersectsBox(world)&&!cover?.hides(world);
    };
    mesh.frustumCulled=true;
  });
}
