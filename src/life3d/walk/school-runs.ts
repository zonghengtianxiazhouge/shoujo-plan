import {ArrayCamera,Box3,Frustum,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,MeshLambertMaterial,Vector3,
 type BufferGeometry,type Camera,type Material,type Scene,type WebGLRenderer} from "three";

// The school is one rigid mesh, but large runs of indices follow different
// wings. Keep the original object and order. Spend at most two extra calls,
// and only for gaps of at least 9,216 wholly clipped triangles apiece.
const stride=1152*3;
const span=()=>({start:0,count:0,materialIndex:0});
const entry=()=>({start:0,count:0,used:0,runs:[span(),span(),span()]});
const shared=new WeakMap<BufferGeometry,ReturnType<typeof partition>>();

function partition(g:BufferGeometry){
 const index=g.index!,positions=g.getAttribute("position"),boxes:Box3[]=[];
 const p=new Vector3();
 for(let i=0;i<index.count;i+=stride){
  const box=new Box3(),end=Math.min(index.count,i+stride);
  for(let j=i;j<end;j++)box.expandByPoint(p.fromBufferAttribute(positions,index.getX(j)));
  boxes.push(box.expandByScalar(.1));
 }
 const clip=new Matrix4(),view=new Frustum();
 // The observer, borrowed walk and depth child share this geometry. A
 // nested draw must restore the enclosing selection, not the whole mesh.
 const stack:ReturnType<typeof entry>[]=[];
 let depth=0;
 function begin(mesh:Mesh,renderer:WebGLRenderer,camera:Camera){
  const current=stack[depth++]??=entry();
  current.start=g.drawRange.start;current.count=g.drawRange.count;current.used=0;
  const outer=stack[0]!;
  if(mesh.geometry!==g||outer.start!==0||outer.count<index.count)return;
  if(camera instanceof ArrayCamera||!renderer.renderBufferDirect){g.setDrawRange(0,Infinity);return;}
  clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  view.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
  let end=0;
  for(let i=0;i<boxes.length;i++){
   if(!view.intersectsBox(boxes[i]!))continue;
   const start=i*stride;
   if(!current.used||(current.used<current.runs.length&&start-end>=8*stride)){
    current.runs[current.used++]!.start=start;
   }
   end=Math.min(index.count,start+stride);
   const run=current.runs[current.used-1]!;
   run.count=end-run.start;
  }
  const first=current.runs[0]!;
  if(current.used)g.setDrawRange(first.start,first.count);
  else g.setDrawRange(0,0);
 }
 function finish(mesh:Mesh,renderer:WebGLRenderer,scene:Scene|null,camera:Camera,material:Material){
  const current=stack[depth-1]!;
  try{
   // After Three's first draw the matrices and actual override/depth
   // material are current. Use explicit groups, never mutate g.groups.
   if(current.used>1)g.setDrawRange(0,Infinity);
   for(let i=1;i<current.used;i++){
    // WebGLShadowMap passes null for the scene despite the public types.
    renderer.renderBufferDirect(camera,scene!,g,material,mesh,current.runs[i]!);
   }
  }finally{
   g.setDrawRange(current.start,current.count);depth--;
  }
 }
 return (mesh:Mesh)=>{
  mesh.onBeforeRender=(r,_s,c)=>begin(mesh,r,c);
  mesh.onAfterRender=(r,s,c,_g,m)=>finish(mesh,r,s,c,m);
  mesh.onBeforeShadow=(r,_o,_c,c)=>begin(mesh,r,c);
  mesh.onAfterShadow=(r,_o,_c,c,_g,m)=>finish(mesh,r,null,c,m);
 };
}

// nearCover attaches this child only after checking every finish for
// rigidity. Leave its visibility, frustum test and eight-metre gate intact.
export function schoolRuns(mesh:Mesh){
 const g=mesh.geometry,mask=mesh.children[0];
 if(mesh instanceof InstancedMesh||mesh.matrixWorldAutoUpdate||!(mesh.material instanceof MeshLambertMaterial)||
    !g.index||g.index.count<stride*8||g.groups.length||g.drawRange.start||g.drawRange.count!==Infinity||
    mesh.children.length!==1||!(mask instanceof Mesh)||mask.geometry!==g||mask.renderOrder!==-1||
    !(mask.material instanceof MeshBasicMaterial)||mask.material.colorWrite)return false;
 let install=shared.get(g);
 if(!install)shared.set(g,install=partition(g));
 install(mesh);install(mask);
 return true;
}
