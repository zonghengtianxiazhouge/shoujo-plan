import {ArrayCamera,Box3,Frustum,InstancedMesh,Matrix4,Vector3,type Camera,type Mesh,type Scene} from "three";
import {schoolRuns} from "./school-runs.ts";

// Banks, parapets and ridgelines are indexed in survey order. A single
// bounding sphere therefore spans almost the entire map in every pass.
// Keep the original vertex/index buffers, transforms and triangle order;
// trim only runs of whole triangles beyond the camera's clipping planes.
export function addRibbon(scene:Scene,mesh:Mesh){
 if(mesh.name==="schoolWing"&&schoolRuns(mesh)){
  scene.add(mesh);
  return true;
 }
 const g=mesh.geometry,index=g.index;
 if(!/^(roadBank|roadQuay|hillValley)\d+$/.test(mesh.name)||mesh instanceof InstancedMesh||
    !index||index.count<12000||g.groups.length||g.drawRange.start||g.drawRange.count!==Infinity)return false;
 const stride=384*3,point=new Vector3(),positions=g.getAttribute("position");
 const clip=new Matrix4(),frustum=new Frustum();
 const half=Math.floor(index.count/6)*3;
 for(const [part,from,to] of [[mesh,0,half],[mesh.clone(false),half,index.count]] as const){
  const boxes:Box3[]=[];
  for(let i=from;i<to;i+=stride){
   const bounds=new Box3(),end=Math.min(to,i+stride);
   for(let j=i;j<end;j++)bounds.expandByPoint(point.fromBufferAttribute(positions,index.getX(j)));
   boxes.push(bounds.applyMatrix4(part.matrixWorld).expandByScalar(.1));
  }
  part.intersectsFrustum=view=>boxes.some(box=>view.intersectsBox(box));
  // Render lists can nest (water, glass). Select at the actual draw and
  // restore immediately: both halves and a borrowed district share g.
  function select(camera:Camera){
   let first=0,last=boxes.length;
   if(!(camera instanceof ArrayCamera)){
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
    while(first<last&&!frustum.intersectsBox(boxes[first]!))first++;
    while(last>first&&!frustum.intersectsBox(boxes[last-1]!))last--;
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
