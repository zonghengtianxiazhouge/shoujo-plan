import {BatchedMesh,InstancedMesh,Mesh,MeshBasicMaterial,MeshDepthMaterial,MeshLambertMaterial,SkinnedMesh,
 type Material,type Scene,type WebGLRenderer} from "three";
import type {RenderItem} from "three/src/renderers/webgl/WebGLRenderLists.js";
import {facadeDepth} from "./occlusion.ts";
import {specializeCoats,type FinishSources} from "./finish-bands.ts";

// A material's last active program depends on the vertex layout. Alternating
// ordinary and batched objects on the same handle makes Three rebuild its
// program parameters even if both GPU programs are already linked.
type Layout="batch"|"instance"|"morph"|"skin";
function layout(mesh:Mesh):Layout|undefined{
 if(mesh instanceof BatchedMesh)return "batch";
 if(mesh instanceof InstancedMesh)return "instance";
 if(mesh instanceof SkinnedMesh)return "skin";
 if(mesh.geometry.morphAttributes.position?.length)return "morph";
}

// Build the same depth buffer from the foreground out. A seat silhouette
// or a desk can reject many samples of the much larger room shells.
// Only depth masks live at -1; don't reorder any of the colour passes.
function coverOrder({object,material}:RenderItem){
 if(material.colorWrite||!material.depthWrite)return 0;
 return object instanceof SkinnedMesh?-3:object instanceof InstancedMesh?-2:object instanceof BatchedMesh?-1:0;
}

// Aliases keep the source's place in the opaque queue. Sorting by their new
// IDs instead can put the entire street behind the ground in submission
// order. The transparent and transmissive queues are never changed.
export function townOrder(a:RenderItem,b:RenderItem){
 const layer=a.groupOrder-b.groupOrder||a.renderOrder-b.renderOrder;
 if(layer)return layer;
 if(a.renderOrder===-1){
  const cover=coverOrder(a)-coverOrder(b);
  if(cover)return cover;
 }
 if(a.material!==b.material){
  const left=a.material.userData.townCoat??a.material.id;
  const right=b.material.userData.townCoat??b.material.id;
  if(left!==right)return left-right;
 }
 return a.materialVariant-b.materialVariant||a.z-b.z||a.id-b.id;
}

export function paintLayouts(render:WebGLRenderer,walls:MeshLambertMaterial){
 render.setOpaqueSort(townOrder);
 const aliases=new Map<Material,Map<Layout,Material>>();
 const shadows=new Map<Layout,MeshDepthMaterial>();
 function handle(base:Material,kind:Layout){
  let pool=aliases.get(base);
  if(!pool)aliases.set(base,pool=new Map());
  let material=pool.get(kind);
  if(!material){
   material=base.clone();
   material.onBeforeCompile=base.onBeforeCompile;
   material.customProgramCacheKey=base.customProgramCacheKey;
   if(base.defines)material.defines={...base.defines};
   material.userData.townCoat=base.userData.townCoat??base.id;
   pool.set(kind,material);
  }
  return material;
 }
 const street=handle(walls,"batch");
 const facade=facadeDepth(street);
 let attached=false;
 function install(scene:Scene,coats:Iterable<Material>,sources?:FinishSources){
  const shared=new Set(coats);
  const terrain=sources&&specializeCoats(scene,walls,street,sources);
  if(terrain)shared.add(terrain);
  scene.traverse(mesh=>{
   if(!(mesh instanceof Mesh)||Array.isArray(mesh.material))return;
   const m=mesh.material,kind=layout(mesh);
   if(!kind)return;
   if(shared.has(m)||m instanceof MeshBasicMaterial&&!m.colorWrite)mesh.material=handle(m,kind);
   if(mesh.material===street)attached=true;
   // Use the built-in depth shader and Three's shadow-side selection. Leave
   // cutouts, custom depths and any displaced or clipped material alone.
   if(!mesh.castShadow||mesh.customDepthMaterial!==undefined||!(m instanceof MeshLambertMaterial)||
      m.alphaTest||m.alphaToCoverage||m.map||m.alphaMap||m.clipShadows||m.displacementMap)return;
   let depth=shadows.get(kind);
   if(!depth)shadows.set(kind,depth=new MeshDepthMaterial());
   mesh.customDepthMaterial=depth;
  });
 }
 function dispose(){
  for(const depth of shadows.values())depth.dispose();
  // A borrowed batch is back in the observer's scene by this point.
  // The district releases all handles installed on its own meshes.
  if(!attached)street.dispose();
 }
 return {street,facade,install,dispose};
}
