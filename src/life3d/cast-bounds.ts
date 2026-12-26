import {AttachedBindMode,Box3,BufferAttribute,Matrix4,SkinnedMesh,Vector3,type BufferGeometry,type Object3D} from "three";
import {castView} from "./cast-views.ts";
import {shadowCover} from "./walk/shadow-cover.ts";

// A borrowed walker shares the garment's mesh-space ranges, never the
// skeleton, bind transforms or view decisions of the original actor.
const garments=new WeakMap<BufferGeometry,{current:()=>boolean;ranges:Box3[]}>();
const identity=new Matrix4();

function jointRanges(g:BufferGeometry,exact?:SkinnedMesh){
  const {position:p,skinWeight:w,skinIndex:b}=g.attributes;
  if(!p||!w||!b||p.itemSize!==3||w.itemSize!==4||b.itemSize!==4||p.count!==w.count||p.count!==b.count)return;
  const packed=p instanceof BufferAttribute&&w instanceof BufferAttribute&&b instanceof BufferAttribute&&
    p.array instanceof Float32Array&&w.array instanceof Float32Array&&
    (b.array instanceof Uint8Array||b.array instanceof Uint16Array)&&!p.normalized&&!w.normalized&&!b.normalized;
  if(!exact){
    if(!packed)return;
    const saved=garments.get(g);
    if(saved?.current())return saved.ranges;
  }
  const positions=p.array,weights=w.array,indices=b.array,ranges:Box3[]=[];
  const point=new Vector3(),local=new Vector3();
  const bind=exact&&!exact.bindMatrix.equals(identity)?exact.bindMatrix:undefined;
  for(let i=0,k=0;i<p.count;i++,k+=4){
    if(packed)point.fromArray(positions,i*3);
    else point.fromBufferAttribute(p,i);
    if(bind)point.applyMatrix4(bind);
    let sum=0;
    for(let j=0;j<4;j++){
      const weight=packed?weights[k+j]!:w.getComponent(i,j);
      if(weight===0)continue;
      if(weight<0)return;
      sum+=weight;
      const index=packed?indices[k+j]!:b.getComponent(i,j);
      const box=ranges[index]??=new Box3();
      // Companions have small, separately drawn parts: preserve their
      // tight joint-local bounds, even for an obliquely bound arm.
      if(exact){
        const inverse=exact.skeleton.boneInverses[index];
        if(!inverse)return;
        box.expandByPoint(local.copy(point).applyMatrix4(inverse));
      }else box.expandByPoint(point);
    }
    if(!Number.isFinite(sum)||Math.abs(sum-1)>1e-6)return;
  }
  if(!exact&&packed){
    const pv=p.version,wv=w.version,bv=b.version;
    garments.set(g,{ranges,current:()=>p.version===pv&&w.version===wv&&b.version===bv&&
      g.attributes.position===p&&g.attributes.skinWeight===w&&g.attributes.skinIndex===b&&
      positions===p.array&&weights===w.array&&indices===b.array});
  }
  return ranges;
}

// A non-negative blend stays in the union's enclosing box. Dense garments
// can use a slightly broader box, transforming once per joint rather than
// once per influence. The cloth shader's additional motion is bounded below.
function contributions(mesh:SkinnedMesh,tailored:boolean){
  const {geometry,skeleton}=mesh;
  if(!skeleton||mesh.bindMode!==AttachedBindMode||geometry.morphAttributes.position?.length||
    geometry.hasAttribute("_mio_panel")!==tailored||mesh.name.startsWith("prop_")||mesh.customDepthMaterial)return;
  const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  if(materials.some(m=>"displacementMap" in m&&m.displacementMap))return;
  const ranges=jointRanges(geometry,tailored?undefined:mesh);
  if(!ranges)return;
  const toJoint=new Matrix4(),converted=new Box3(),parts=[];
  for(let i=0;i<ranges.length;i++){
    let box=ranges[i];
    if(!box)continue;
    const bone=skeleton.bones[i],inverse=skeleton.boneInverses[i];
    if(!bone||!inverse)return;
    if(tailored)box=converted.copy(box).applyMatrix4(toJoint.multiplyMatrices(inverse,mesh.bindMatrix));
    parts.push({bone,center:box.getCenter(new Vector3()),half:box.getSize(new Vector3()).multiplyScalar(.5)});
  }
  return parts;
}

// Tailoring displaces a sleeve by at most 1.58 * 1.85 mm, then 2.8 mm
// sideways and 5.8 mm down. Pressure is bounded by 27 mm sink or 64 mm
// recovery. The one larger movement lifts a sleeve up to desk + paper
// (0.73825 m); bound it from the minimum LOCAL height of the world box.
function includeCloth(world:Box3,mesh:SkinnedMesh,sleeve:boolean){
  const {min,max}=world,m=mesh.matrixWorld.elements;
  let y=.08;
  if(sleeve){
    const e=mesh.bindMatrixInverse.elements;
    const low=e[1]*(e[1]>0?min.x:max.x)+e[5]*(e[5]>0?min.y:max.y)+e[9]*(e[9]>0?min.z:max.z)+e[13];
    y+=Math.max(0,.74-low);
  }
  const dx=.007*(Math.abs(m[0])+Math.abs(m[8]))+y*Math.abs(m[4]);
  const dy=.007*(Math.abs(m[1])+Math.abs(m[9]))+y*Math.abs(m[5]);
  const dz=.007*(Math.abs(m[2])+Math.abs(m[10]))+y*Math.abs(m[6]);
  min.x-=dx;max.x+=dx;
  min.y-=dy;max.y+=dy;
  min.z-=dz;max.z+=dz;
}

// Keep the original sorting centres and test each camera separately.
export function boundSkin(mesh:SkinnedMesh,tailored=false){
  const shape=mesh.geometry;
  const parts=contributions(mesh,tailored);
  if(!parts?.length)return;
  let sleeve=false,current:(()=>boolean)|undefined;
  if(tailored){
    const panels=shape.attributes._mio_panel;
    if(!(panels instanceof BufferAttribute&&panels.array instanceof Float32Array)||
       panels.itemSize!==1||panels.normalized||panels.count!==shape.attributes.position!.count)return;
    const cache=garments.get(shape),version=panels.version;
    if(!cache)return;
    sleeve=panels.array.includes(2);
    current=()=>shape.attributes._mio_panel===panels&&panels.version===version&&cache.current();
  }
  const point=new Vector3(),world=new Box3();
  let built=0;
  mesh.intersectsFrustum=view=>{
    if(mesh.geometry!==shape||!mesh.bindMatrixInverse.elements[15]||current&&!current())return true;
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
    if(tailored)includeCloth(world,mesh,sleeve);
    built=castView;
    return view.intersectsBox(world)&&!cover?.hides(world);
  };
  mesh.frustumCulled=true;
}

export function castBounds(root:Object3D){
  root.traverse(mesh=>{if(mesh instanceof SkinnedMesh)boundSkin(mesh);});
}
