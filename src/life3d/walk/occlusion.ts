import {BatchedMesh,Box3,DoubleSide,MeshBasicMaterial,Vector3,type Mesh,type BufferGeometry,type Material,type WebGLRenderer} from "three";
import {shadowCover} from "./shadow-cover.ts";
import {windowCover} from "./window-cover.ts";

// Fences, fittings and walls overlap heavily within a single multidraw.
// Reuse its already selected, ordered commands rather than projecting a
// second town. Keep the actual vertex motion (including wind) in depth.
export function facadeDepth(walls:Material){
 const depth=new MeshBasicMaterial({colorWrite:false,side:DoubleSide});
 depth.onBeforeCompile=(shader,renderer)=>{
  walls.onBeforeCompile(shader,renderer);
  shader.fragmentShader="void main(){gl_FragColor=vec4(0.);}";
 };
 depth.customProgramCacheKey=()=>"town-facade-depth";
 const before=walls.onBeforeRender;
 walls.onBeforeRender=function(...args){
  before.apply(this,args);
  const [render,scene,camera,g,object,group]=args;
  if(object.name!=="fixtures"||!(object instanceof BatchedMesh)||camera.layers.mask!==1)return;
  // Three calls the material after the object's culling and matrix update.
  // The runtime group passed through both APIs is null for this single
  // material batch; its two TypeScript declarations disagree on the type.
  type DrawGroup=Parameters<WebGLRenderer["renderBufferDirect"]>[5];
  render.renderBufferDirect(camera,scene,g,depth,object,group as unknown as DrawGroup);
 };
 walls.addEventListener("dispose",()=>depth.dispose());
 return depth;
}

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
      // The wing itself certifies the shadow cover. It must only test
      // its bounds, including when checking whether the cover is present.
      const shell=mesh.name==="schoolWing";
      mesh.intersectsFrustum=mask.intersectsFrustum=frustum=>frustum.intersectsBox(bounds)&&
        (shell||!(shadowCover(frustum)??windowCover(frustum))?.hides(bounds));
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
