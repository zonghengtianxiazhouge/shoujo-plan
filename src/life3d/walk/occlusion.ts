import {Box3,DoubleSide,MeshBasicMaterial,Vector3,type Mesh,type BufferGeometry} from "three";

// A near wall or row of desks can hide several more rooms. Draw its exact
// triangles to depth first, before running the expensive town lighting shader
// on fragments that cannot be seen. No substitute geometry or extra target.
// Only static finishes in surface.ts. Do not cover wind, water, rotating
// parts, unknown future finishes, or the animated duvet.
const rigidFinishes=new Set([0,1,2,3,5,6,9,11,12,13,14,15,35,36]);
function rigid(g:BufferGeometry){
  const finish=g.getAttribute("_surface");
  if(!finish||Object.keys(g.morphAttributes).length)return false;
  if(!g.boundingBox)g.computeBoundingBox();
  const size=g.boundingBox!.getSize(new Vector3());
  if(size.y<.4||Math.max(size.x,size.z)<.4)return false;
  for(let i=0;i<finish.count;i++)if(!rigidFinishes.has(finish.getX(i)))return false;
  return true;
}

export function nearCover(){
  const depth=new MeshBasicMaterial({colorWrite:false,side:DoubleSide});
  const checked=new Map<BufferGeometry,boolean>();
  const parts:{bounds:Box3;mask:Mesh}[]=[];
  const last=new Vector3(Infinity,Infinity,Infinity);
  function add(mesh:Mesh){
    const g=mesh.geometry;
    if(!mesh.castShadow||mesh.matrixAutoUpdate||Array.isArray(mesh.material)||mesh.material.transparent||mesh.material.side!==DoubleSide)return;
    if(!checked.has(g))checked.set(g,rigid(g));
    if(!checked.get(g))return;
    const bounds=new Box3().setFromObject(mesh);
    // An instance batch retains its transforms. Inherit visibility from the
    // original; the lamp and roof cameras use separate layers.
    const mask=mesh.clone(false);
    mask.material=depth;mask.layers.set(0);mask.renderOrder=-1;
    mask.castShadow=mask.receiveShadow=false;
    mask.matrix.identity();mask.visible=false;
    // The same fixed bounds work for the eye, each shadow camera and
    // reflections. A sphere over long walls often spans unrelated rooms.
    if(!mesh.matrixWorldAutoUpdate&&mesh.name!=="railNoteApproach"){
      bounds.expandByScalar(.001);
      mesh.intersectsFrustum=mask.intersectsFrustum=frustum=>frustum.intersectsBox(bounds);
    }
    mesh.add(mask);parts.push({bounds,mask});
  }
  function update(eye:Vector3){
    if(last.distanceToSquared(eye)<.25)return;
    last.copy(eye);
    for(const {bounds,mask} of parts)mask.visible=bounds.distanceToPoint(eye)<8;
  }
  return {add,update};
}
