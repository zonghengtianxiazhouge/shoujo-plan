import {ArrayCamera,Box3,Frustum,InstancedMesh,Matrix4,Vector3,type BufferGeometry,type Camera,type Mesh,type Scene} from "three";
import {schoolRuns} from "./school-runs.ts";
import {windowCover} from "./window-cover.ts";

const stride=384*3;
function partition(g:BufferGeometry){
 const index=g.index!,position=g.getAttribute("position"),point=new Vector3();
 const half=Math.floor(index.count/6)*3;
 const parts=([[0,half],[half,index.count]] as const).map(([from,to])=>{
  const local:Box3[]=[];
  for(let i=from;i<to;i+=stride){
   const bounds=new Box3(),end=Math.min(to,i+stride);
   for(let j=i;j<end;j++)bounds.expandByPoint(point.fromBufferAttribute(position,index.getX(j)));
   local.push(bounds);
  }
  return {from,to,local};
 });
 return {index,position,vertices:revision(position),indices:index.version,parts};
}
function revision(a:ReturnType<BufferGeometry["getAttribute"]>){
 return "data" in a?a.data.version:a.version;
}
// A borrowed visit reuses the model's local survey. Never share the
// camera's clipping planes, transformed bounds or mutable draw range.
const surveys=new WeakMap<BufferGeometry,ReturnType<typeof partition>>();

// Banks, parapets and ridgelines are indexed in survey order. A single
// bounding sphere therefore spans almost the entire map in every pass.
// Keep the original vertex/index buffers, transforms and triangle order;
// trim only runs of whole triangles outside the view or proved hidden
// through every glass sample in this specific reflection pass.
export function addRibbon(scene:Scene,mesh:Mesh){
 if(mesh.name==="schoolWing"&&schoolRuns(mesh)){
  scene.add(mesh);
  return true;
 }
 const g=mesh.geometry,index=g.index;
 if(!/^(roadBank|roadQuay|hillValley)\d+$/.test(mesh.name)||mesh instanceof InstancedMesh||
    !index||index.count<12000||g.groups.length||g.drawRange.start||g.drawRange.count!==Infinity)return false;
 let survey=surveys.get(g);
 const position=g.getAttribute("position");
 if(!survey||survey.index!==index||survey.position!==position||survey.vertices!==revision(position)||survey.indices!==index.version)
  surveys.set(g,survey=partition(g));
 const clip=new Matrix4(),frustum=new Frustum();
 for(const {from,to,local} of survey.parts){
  const part=from?mesh.clone(false):mesh;
  const boxes=local.map(b=>b.clone().applyMatrix4(part.matrixWorld).expandByScalar(.1));
  part.intersectsFrustum=view=>{
   const cover=windowCover(view);
   for(const box of boxes)if(!cover?.hides(box)&&view.intersectsBox(box))return true;
   return false;
  };
  // Render lists can nest (water, glass). Select at the actual draw and
  // restore immediately: both halves and a borrowed district share g.
  function select(camera:Camera){
   let first=0,last=boxes.length;
   if(!(camera instanceof ArrayCamera)){
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
    const cover=windowCover(camera);
    while(first<last&&(!frustum.intersectsBox(boxes[first]!)||cover?.hides(boxes[first]!)))first++;
    while(last>first&&(!frustum.intersectsBox(boxes[last-1]!)||cover?.hides(boxes[last-1]!)))last--;
   }
   const start=Math.min(to,from+first*stride);
   g.setDrawRange(start,Math.min(to,from+last*stride)-start);
  }
  part.onBeforeRender=(_r,_s,camera)=>select(camera);
  part.onBeforeShadow=(_r,_o,_c,camera)=>select(camera);
  part.onAfterRender=part.onAfterShadow=()=>g.setDrawRange(0,Infinity);
  scene.add(part);
 }
 return true;
}
