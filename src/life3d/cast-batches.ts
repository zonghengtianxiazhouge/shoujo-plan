import {
  AttachedBindMode,Bone,BufferAttribute,BufferGeometry,DoubleSide,FloatType,MeshStandardMaterial,Object3D,SkinnedMesh,Uint16BufferAttribute,
} from "three";
import {mergeAttributes,mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import type {GLTF} from "three/addons/loaders/GLTFLoader.js";
import wardrobe from "./cast-wardrobe.json" with {type:"json"};

// Each run has one painted contact profile in LightRig. Head blends by
// joint, the neck has its own weight, and Shoes anchors the PE kit. None
// of those slots can disappear even if they share the same texture.
const runs=[
  ["Face_Eyes","Face_Lashes","Face_Mouth"],
  ["Hair","Hair_Accessory","Hair_Ponytail","Hands"],
  ["Top","Top_Trim"],
];
const layout=[
  ["position",3,Float32Array],["normal",3,Float32Array],["uv",2,Float32Array],
  ["tangent",4,Float32Array],["skinIndex",4,Uint8Array],["skinWeight",4,Float32Array],
] as const;
type Part=SkinnedMesh<BufferGeometry,MeshStandardMaterial>;

function plain(o:Object3D,id:string):o is Part{
  if(!(o instanceof SkinnedMesh)||o.children.length||o.userData.name!==o.name||o.userData.slot!==o.name||
     !o.visible||!o.matrixAutoUpdate||!o.matrixWorldAutoUpdate||o.bindMode!==AttachedBindMode||!o.skeleton||
     o.boundingBox||o.boundingSphere||o.morphTargetInfluences?.length||
     o.customDepthMaterial||o.customDistanceMaterial||o.onBeforeRender!==Object3D.prototype.onBeforeRender||
     o.onAfterRender!==Object3D.prototype.onAfterRender||o.onBeforeShadow!==Object3D.prototype.onBeforeShadow||
     o.onAfterShadow!==Object3D.prototype.onAfterShadow)return false;
  const m=o.material,g=o.geometry;
  if(!(m instanceof MeshStandardMaterial)||m.name!==id+"_"+o.name||!m.map||m.side!==DoubleSide||
     m.transparent||m.opacity!==1||!m.depthWrite||!m.depthTest||m.vertexColors||m.alphaTest||m.alphaMap||
     m.alphaHash||m.alphaToCoverage||m.displacementMap||m.clippingPlanes?.length)return false;
  if(!g.index?.count||g.index.count%3||g.groups.length||g.drawRange.start!==0||g.drawRange.count!==Infinity||
     Object.keys(g.morphAttributes).length||g.morphTargetsRelative||Object.keys(g.attributes).length!==layout.length)return false;
  // Only the unmodified exporter layout: e.g. a hand without tangents
  // stays separate. Never fill missing attributes or convert weights.
  return layout.every(([key,size,ArrayType])=>{
    const a=g.getAttribute(key);
    return a instanceof BufferAttribute&&a.itemSize===size&&a.array instanceof ArrayType&&
      !a.normalized&&a.gpuType===FloatType&&a.count===g.attributes.position!.count;
  });
}

function compatible(a:Part,b:Part){
  const m=a.material,n=b.material;
  return a.skeleton===b.skeleton&&a.bindMatrix.equals(b.bindMatrix)&&a.bindMatrixInverse.equals(b.bindMatrixInverse)&&
    a.matrix.equals(b.matrix)&&a.position.equals(b.position)&&a.quaternion.equals(b.quaternion)&&a.scale.equals(b.scale)&&
    a.layers.mask===b.layers.mask&&a.renderOrder===b.renderOrder&&a.castShadow===b.castShadow&&a.receiveShadow===b.receiveShadow&&
    m.map===n.map&&m.emissiveMap===n.emissiveMap&&m.color.equals(n.color)&&m.emissive.equals(n.emissive);
}

// These runs are indexed with a single vertex layout. Write straight to
// the final index buffer, not a growing JS number[] and then a second copy.
function stitch(pieces:Part[]){
  const shapes=pieces.map(part=>part.geometry);
  const vertices=shapes.reduce((n,g)=>n+g.attributes.position!.count,0);
  // WebGL reserves 65535 for primitive restart. Leave larger runs and
  // nonstandard index encodings to Three's normal index-width selection.
  if(vertices>65535||shapes.some(g=>g.index!.normalized||g.index!.itemSize!==1))return mergeGeometries(shapes);
  const indexBuffer=new Uint16BufferAttribute(shapes.reduce((n,g)=>n+g.index!.count,0),1);
  const indices=indexBuffer.array;
  let next=0,offset=0;
  for(const g of shapes){
    const index=g.index!,rows=g.attributes.position!.count;
    for(let j=0;j<index.count;j++){
      const row=index.getX(j);
      if(!Number.isInteger(row)||row<0||row>=rows)return mergeGeometries(shapes);
      indices[next++]=offset+row;
    }
    offset+=rows;
  }
  const result=new BufferGeometry().setIndex(indexBuffer);
  for(const name of Object.keys(shapes[0]!.attributes)){
    const merged=mergeAttributes(shapes.map(g=>g.attributes[name] as BufferAttribute));
    if(!merged)return;
    result.setAttribute(name,merged);
  }
  return result;
}

// Run once on a fresh companion, before CastActor records wardrobe slots,
// LightRig paints in traversal order and castBounds builds joint envelopes.
export function compactCast({scene,animations}:GLTF){
  const rig=scene.children[0];
  if(!rig||scene.children.length!==1)return;
  const id=Object.keys(wardrobe).find(name=>rig.name===name+"_Rig");
  if(!id)return;
  const joints=new Set<string>();
  scene.traverse(o=>{if(o instanceof Bone)joints.add(o.name);});
  for(const clip of animations)for(const track of clip.tracks){
    const [name,property,...rest]=track.name.split(".");
    if(!name||!joints.has(name)||rest.length||!property||!["position","quaternion","scale"].includes(property))return;
  }
  const clean=(name:string)=>name.toLowerCase().replace(/[^a-z0-9]/g,"");
  const {uniform,training}=wardrobe[id as keyof typeof wardrobe];
  const gates=[uniform.show,uniform.hide,training.show,training.hide].map(list=>new Set(list.map(clean)));
  for(const slots of runs){
    const start=rig.children.findIndex(o=>o.name===slots[0]);
    const first=rig.children[start];
    if(!first||!plain(first,id))continue;
    const pieces=[first];
    // Do not jump over a draw. Preserve both the sequence of material
    // creation and the order of indices, including coplanar facial details.
    for(let i=start+1;i<rig.children.length;i++){
      const part=rig.children[i]!;
      if(!slots.includes(part.name)||!plain(part,id)||!compatible(first,part)||
         gates.some(set=>set.has(clean(first.name))!==set.has(clean(part.name))))break;
      pieces.push(part);
    }
    if(pieces.length===1)continue;
    const geometry=stitch(pieces);
    if(!geometry)continue;
    first.geometry=geometry;
    for(const part of pieces.slice(1))part.removeFromParent();
  }
}
