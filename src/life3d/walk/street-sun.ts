import * as T from "three";
import {shadowCover} from "./shadow-cover.ts";

// The WebGL shadow pass visits scene children in hierarchy order. Keep
// rigid scenery together, before ANY actor, train, door or moving prop.
// PCF samples only the depth attachment. A depth blit restores this prefix
// exactly; Three still renders every dynamic caster on every refresh.
export class StreetSun extends T.Group {
 private renderer:T.WebGLRenderer;
 private sun:T.DirectionalLightShadow;
 private saved:T.WebGLRenderTarget|undefined;
 private target:T.DepthTexture|undefined;
 private view=new T.Matrix4();
 private projection=new T.Matrix4();
 private revision=-1;
 private ready=false;
 private fixed=new T.Group();
 private cover:ReturnType<typeof shadowCover>;
 private anchor=new T.Vector3(NaN,NaN,NaN);
 private stationary=false;
 // The actual light is snapped to 1/16 m. Two equal light matrices
 // during a walk need not imply a third use of a full depth copy.
 focusAt(x:number,y:number,z:number){
  this.stationary=this.anchor.x===x&&this.anchor.y===y&&this.anchor.z===z;
  this.anchor.set(x,y,z);
 }
 constructor(renderer:T.WebGLRenderer,light:T.DirectionalLight){
  super();
  this.renderer=renderer;
  this.sun=light.shadow;
  // This root never moves. The fixed placements are already in world
  // space, including on a visit before it borrows the street batches.
  this.matrixAutoUpdate=this.matrixWorldAutoUpdate=false;
  this.add(this.fixed);
  renderer.domElement?.addEventListener("webglcontextlost",this.invalidate);
 }
 // Only district's immutable placement list, not its actors or later
 // additions. Leave the school in the scene root: its roof certifies
 // occlusion. Doorways, changing signs and bedding must stay dynamic.
 includeFixed(placements:readonly T.Object3D[]){
  if(!this.supported())return;
  for(const mesh of placements){
   if(!(mesh instanceof T.Mesh)||mesh.matrixAutoUpdate||mesh.matrixWorldAutoUpdate||
      mesh.name==="schoolWing"||mesh.name==="railNoteApproach"||mesh instanceof T.SkinnedMesh||
      Object.keys(mesh.geometry.morphAttributes).length||!this.rigid(mesh)||
      mesh.children.some(child=>child.castShadow||child.children.length))continue;
   // These two fixed batches select their original instances per light.
   // Other draw hooks might change the depth geometry at any time.
   if(mesh instanceof T.BatchedMesh){
    if(mesh.name!=="townFittings"&&mesh.name!=="bankPlants")continue;
   }else if(mesh.onBeforeShadow!==T.Object3D.prototype.onBeforeShadow||
            mesh.onAfterShadow!==T.Object3D.prototype.onAfterShadow)continue;
   this.fixed.add(mesh);
  }
  this.fixedChanged();
 }
 // Distance gates hide both individual placements and internal batch
 // rows. They can switch within one snapped 1/16 m solar cell.
 fixedChanged(){this.ready=false;}
 private supported(){
  return T.REVISION==="187"&&!!this.renderer.copyTextureToTexture&&!!this.renderer.initRenderTarget;
 }
 private invalidate=()=>{
  this.saved?.dispose();
  this.saved=undefined;
  this.target=undefined;
  this.ready=false;
 };
 dispose(){
  this.renderer.domElement?.removeEventListener("webglcontextlost",this.invalidate);
  this.invalidate();
 }
 private transfer(save:boolean,map:T.WebGLRenderTarget){
  const r=this.renderer;
  // WebGLRenderer.copyTextureToTexture uses a nearest full depth blit
  // for these identical, non-multisampled depth attachments. It unbinds
  // both framebuffers: rebind the light target before resuming traversal.
  try{
   if(!this.saved){
    const {width,height}=map;
    this.saved=new T.WebGLRenderTarget(width,height,{
     format:T.RedFormat,depthTexture:new T.DepthTexture(width,height,T.UnsignedIntType),
    });
    r.initRenderTarget(this.saved);
   }
   const stored=this.saved.depthTexture!,active=map.depthTexture!;
   if(save)r.copyTextureToTexture(active,stored);
   else r.copyTextureToTexture(stored,active);
  }finally{r.setRenderTarget(map);}
 }
 private rigid(mesh:T.Mesh){
  const m=mesh.material,d=mesh.customDepthMaterial;
  // Wind is a colour-pass effect. Only Three's plain, rigid shadow
  // vertex path is cacheable. No cutouts, deformation or custom shader.
  return mesh.castShadow&&mesh.layers.isEnabled(0)&&m instanceof T.MeshLambertMaterial&&m.visible&&!m.transparent&&
   m.side===T.DoubleSide&&(m.shadowSide===null||m.shadowSide===T.DoubleSide)&&
   !m.wireframe&&!m.alphaTest&&!m.alphaToCoverage&&!m.map&&!m.alphaMap&&!m.clipShadows&&!m.displacementMap&&
   (!d||d instanceof T.MeshDepthMaterial&&d.onBeforeCompile===T.Material.prototype.onBeforeCompile&&
    d.depthWrite&&d.depthTest&&d.depthFunc===T.LessEqualDepth&&!d.polygonOffset);
 }
 install(blossoms:T.BatchedMesh,avenue:T.BatchedMesh,fixtures:T.BatchedMesh,version:()=>number){
  // The first batch has only layer 0. If it participates then the other
  // two must participate as well. Never reuse for a layer-only survey.
  const prefix=[blossoms,avenue,this.fixed,fixtures];
  this.add(...prefix);
  this.ready=false;this.revision=-1;
  const r=this.renderer,shadow=this.sun,camera=shadow.camera;
  if(!this.supported())return;
  let replay=-1,capture=-1;
  const begin=()=>{
   replay=capture=-1;
   const map=r.getRenderTarget(),z=map?.depthTexture;
   if(!map||!z||r.shadowMap.type!==T.PCFShadowMap||map.samples||z.type!==T.UnsignedIntType||
      z.format!==T.DepthFormat||shadow.getViewportCount()!==1||this.parent?.children[0]!==this||
      blossoms.layers.mask!==1||!prefix.every((m,i)=>this.children[i]===m&&m.visible&&m.matrixWorld.equals(identity)&&
       (m===this.fixed||m instanceof T.BatchedMesh&&m.frustumCulled&&!m.children.length&&this.rigid(m))))return;
   if(this.saved&&(this.saved.width!==map.width||this.saved.height!==map.height))this.invalidate();
   const revision=version(),cover=shadowCover(camera);
   if(this.target!==z||revision!==this.revision||cover!==this.cover||!this.view.equals(camera.matrixWorldInverse)||
      !this.projection.equals(camera.projectionMatrix)){
    // Wait for two matching refreshes before copying. A moving walk
    // normally needs a new light transform on almost every update.
    this.ready=false;this.target=z;this.revision=revision;this.cover=cover;
    this.view.copy(camera.matrixWorldInverse);this.projection.copy(camera.projectionMatrix);
    return;
   }
   if(!this.ready&&!this.stationary)return;
   for(const mesh of this.fixed.children)if(mesh.visible&&(!(mesh instanceof T.Mesh)||!this.rigid(mesh))){
    this.ready=false;return;
   }
   if(this.ready){
    this.transfer(false,map);
    replay=r.info.render.frame;
   }else capture=r.info.render.frame;
  };
  for(const mesh of [blossoms,avenue,fixtures]){
   mesh.frustumCulled=true;
   mesh.intersectsFrustum=frustum=>{
    // Only this light owns this frustum, after the target was cleared.
    if(frustum!==shadow.getFrustum()||r.getRenderTarget()!==shadow.map)return true;
    if(mesh===blossoms)begin();
    if(replay!==r.info.render.frame)return true;
    // In this exact traversal the next two siblings after avenue are
    // fixed and fixtures. A replay skips the entire fixed subtree; the
    // fixtures test restores it before any dynamic draw or other pass.
    if(mesh===avenue)this.fixed.visible=false;
    if(mesh===fixtures)this.fixed.visible=true;
    return false;
   };
  }
  fixtures.onAfterShadow=(_r,_m,_eye,light)=>{
   if(light!==camera||capture!==r.info.render.frame)return;
   capture=-1;
   const map=r.getRenderTarget();
   if(!map||map!==shadow.map)return;
   this.transfer(true,map);
   this.ready=true;
  };
 }
}
const identity=new T.Matrix4();
