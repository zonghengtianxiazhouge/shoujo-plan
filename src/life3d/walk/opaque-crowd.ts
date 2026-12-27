import {MeshBasicMaterial,SkinnedMesh,DoubleSide,type Vector3,type Scene,type MeshLambertMaterial,type Material} from "three";

// The feather shader compares one model origin (not each posed vertex)
// with a point ON the eye-to-lead segment. Distance to that segment in
// the horizontal plane is already a lower bound. Ignore height entirely
// and leave 4 cm beyond the full-coverage threshold for float roundoff.
export function clearOfLens(eye:Vector3,lead:Vector3,x:number,z:number){
 if(Math.max(Math.abs(x),Math.abs(z),Math.abs(eye.x),Math.abs(eye.z),Math.abs(lead.x),Math.abs(lead.z))>4096)return false;
 const dx=lead.x-eye.x,dz=lead.z-eye.z,u=x-eye.x,v=z-eye.z;
 const d=dx*dx+dz*dz;
 const t=d>0?Math.min(1,Math.max(0,(u*dx+v*dz)/d)):0;
 return (u-dx*t)**2+(v-dz*t)**2>.52**2;
}

// An actual discard, even behind a conditional, can prevent early depth
// rejection on the whole crowd. Keep it on BOTH passes near the camera.
// Selection is only for the eye; do not lend its result to a mirror.
export function opaqueCrowd(scene:Scene,cloth:MeshLambertMaterial){
 const solid=cloth.clone();
 solid.defines={...cloth.defines,FULL_COVER:1};
 solid.onBeforeCompile=cloth.onBeforeCompile;
 solid.customProgramCacheKey=cloth.customProgramCacheKey;
 solid.userData.townCoat=cloth.id;
 const depth=new MeshBasicMaterial({colorWrite:false,side:DoubleSide});
 const rows:{body:SkinnedMesh;mask?:SkinnedMesh;finish?:Material}[]=[];
 scene.traverse(o=>{
  if(!(o instanceof SkinnedMesh)||o.material!==cloth)return;
  const mask=o.children.find(child=>child.name==="seatDepth");
  if(mask instanceof SkinnedMesh&&mask.material instanceof MeshBasicMaterial&&!mask.material.colorWrite){
   depth.userData.townCoat=mask.material.userData.townCoat??mask.material.id;
   rows.push({body:o,mask,finish:mask.material});
  }else rows.push({body:o});
 });
 const changed:typeof rows=[];
 return {
  // Both variants must be linked before any pupil comes into view.
  sample:rows[0]&&new SkinnedMesh(rows[0].body.geometry,[solid,depth]),
  select(eye:Vector3,lead:Vector3){
   for(const row of rows){
    const {body,mask}=row;
    if(!body.visible)continue;
    const at=body.matrixWorld.elements;
    if(!clearOfLens(eye,lead,at[12],at[14]))continue;
    body.material=solid;
    if(mask)mask.material=depth;
    changed.push(row);
   }
  },
  restore(){
   for(const {body,mask,finish} of changed){
    body.material=cloth;
    if(mask&&finish)mask.material=finish;
   }
   changed.length=0;
  },
  dispose(){solid.dispose();depth.dispose();},
 };
}
