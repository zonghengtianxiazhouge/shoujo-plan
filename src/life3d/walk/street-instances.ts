import {Box3,DirectionalLight,DynamicDrawUsage,Frustum,Group,InstancedMesh,Matrix4,
 MeshStandardMaterial,Object3D,PCFShadowMap,REVISION,type Scene} from 'three';

// The road fittings span the whole town. The tree batches span many crowns.
// Only rigid, opaque or alpha-tested prototypes from the surveyed files.
// In particular STREET_GRAIN is displaced, even where its stalk looks still.
const drains=/^(Inlet(Iron|Packing|Steel)|Rain(Iron|Packing|Steel|Medallion))$/;
const foliage=/^(Yard(ZelkovaLeaves|CherryBlossoms|CherryLeaves)|AvenueLeaves|GardenLeaves|CherryBlossom|LaceLeaves|Mophead)\d+$/;

function submission(mesh:InstancedMesh,boxes:Box3[],source:Float32Array){
 const {instanceMatrix:stream,count:total}=mesh;
 const rows=new Float32Array(source.length);
 stream.array=source;
 stream.setUsage(DynamicDrawUsage);
 let version=stream.version;
 function restore(){
  if(stream.array!==rows)return;
  mesh.count=total;
  stream.array=source;
  stream.clearUpdateRanges();
  stream.needsUpdate=true;version=stream.version;
 }
 function select(view:Frustum){
  let count=0;
  for(let i=0;i<total;i++){
   if(!view.intersectsBox(boxes[i]!))continue;
   for(let j=0;j<16;j++)rows[count*16+j]=source[i*16+j]!;
   count++;
  }
  if(!count)return false;
  if(count<total){
   mesh.count=count;
   stream.array=rows;
   stream.clearUpdateRanges();stream.addUpdateRange(0,count*16);
   stream.needsUpdate=true;
  }
  return true;
 }
 return {restore,select,valid:()=>mesh.instanceMatrix===stream&&stream.array===source&&
   stream.version===version&&mesh.count===total};
}

function prepare(mesh:InstancedMesh,root:Group,scene:Scene,light:DirectionalLight|undefined,shadows:Group,nested:()=>boolean){
 const {geometry,material,instanceMatrix:stream,count:total}=mesh;
 const test=mesh.intersectsFrustum,source=stream.array;
 if(!(material instanceof MeshStandardMaterial)||test!==InstancedMesh.prototype.intersectsFrustum||
    !(source instanceof Float32Array)||stream.itemSize!==16||total!==stream.count||total<2||
    Object.keys(geometry.morphAttributes).length)return;
 const compile=material.onBeforeCompile;
 const rigid=()=>!material.transparent&&!material.displacementMap&&material.defines?.STREET_GRAIN===undefined&&
  !mesh.instanceColor&&!mesh.morphTexture&&mesh.castShadow===!!light&&mesh.frustumCulled&&
  !mesh.customDepthMaterial&&mesh.onBeforeShadow===Object3D.prototype.onBeforeShadow&&
  mesh.onAfterShadow===Object3D.prototype.onAfterShadow&&material.onBeforeCompile===compile;
 if(!rigid())return;
 if(!geometry.boundingBox)geometry.computeBoundingBox();
 const world=mesh.matrixWorld.clone(),matrix=new Matrix4(),boxes:Box3[]=[];
 for(let i=0;i<total;i++){
  mesh.getMatrixAt(i,matrix);
  const box=geometry.boundingBox!.clone().applyMatrix4(matrix.premultiply(world));
  boxes.push(box.expandByScalar(.125));
 }
 const eye=submission(mesh,boxes,source);
 let use=false;
 // r187 uploads each InstancedMesh only once per render, before the sun
 // traversal. Give that traversal its own buffer. Share the exact geometry,
 // alpha mask and shadow material, and keep this draw out of the GLB tree.
 const caster=light?new InstancedMesh(geometry,material,total):undefined;
 const sun=caster&&submission(caster,boxes,source);
 if(caster&&sun&&light){
  caster.matrixAutoUpdate=caster.matrixWorldAutoUpdate=false;
  caster.matrixWorld.copy(world);
  caster.castShadow=true;
  caster.visible=false;
  caster.intersectsFrustum=view=>{
   if(!use||view!==light.shadow.getFrustum()||!test.call(mesh,view))return false;
   if(nested()){sun.restore();return true;}
   return sun.select(view);
  };
  shadows.add(caster);
 }
 mesh.intersectsFrustum=view=>{
  if(use&&light&&view===light.shadow.getFrustum())return false;
  if(!test.call(mesh,view))return false;
  if(!use)return true;
  // A nested render can overwrite an outer draw's GPU buffer. If this
  // batch occurs in both, upload the uncut original for both render lists.
  if(nested()||!(view instanceof Frustum)){eye.restore();return true;}
  return eye.select(view);
 };
 function begin(){
  use=mesh.visible&&root.visible&&root.parent===scene&&mesh.parent===root&&
   mesh.geometry===geometry&&mesh.material===material&&mesh.matrixWorld.equals(world)&&
   eye.valid()&&rigid()&&(!light||light.parent===scene);
  if(caster){caster.visible=use;caster.layers.mask=mesh.layers.mask;}
 }
 function end(){
  use=false;
  if(caster)caster.visible=false;
  eye.restore();sun?.restore();
 }
 return {begin,end,dispose(){end();mesh.intersectsFrustum=test;caster?.dispose();}};
}

// r187 increments its frame and uploads instance attributes immediately
// after the frustum test in each renderer.render. Scope selection to the
// entire scene pass, including any second opaque draw for transmission.
export function streetInstances(scene:Scene){
 let depth=0,enabled=false;
 const nested=()=>depth!==1;
 const shadows=new Group();
 shadows.matrixAutoUpdate=shadows.matrixWorldAutoUpdate=false;
 shadows.visible=false;
 const batches:NonNullable<ReturnType<typeof prepare>>[]=[];
 const before=scene.onBeforeRender,after=scene.onAfterRender;
 const begin:typeof before=(...args)=>{
  before.apply(scene,args);
  if(++depth!==1)return;
  enabled=!scene.overrideMaterial&&args[0].shadowMap.type===PCFShadowMap;
  if(!enabled)return;
  shadows.visible=true;
  for(const batch of batches)batch.begin();
 };
 const end:typeof after=(...args)=>{
  if(!--depth&&enabled){
   shadows.visible=false;
   for(const batch of batches)batch.end();
  }
  after.apply(scene,args);
 };
 return {
  include(file:string,root:Group){
   if(REVISION!=='187')return;
   const paving=file==='ultra-paving.glb';
   if(!paving&&file!=='ultra-campus.glb'&&file!=='ultra-yards.glb'&&file!=='commute.glb')return;
   const light=paving?undefined:scene.children.find(o=>o instanceof DirectionalLight&&o.castShadow);
   if(!paving&&!(light instanceof DirectionalLight))return;
   for(const o of root.children){
    if(!(o instanceof InstancedMesh)||!(o.material instanceof MeshStandardMaterial))continue;
    const label=o.material.name;
    if(paving?!(drains.test(o.name)&&label===o.name):
       file==='commute.glb'?!(/^StreetLeaves\d+$/.test(o.name)&&label==='volunteer-crown-018'):
       !(foliage.test(o.name)&&/^Campus(Leaf|Petals|Bud)$/.test(label)))continue;
    const batch=prepare(o,root,scene,light instanceof DirectionalLight?light:undefined,shadows,nested);
    if(!batch)continue;
    if(!batches.length){scene.onBeforeRender=begin;scene.onAfterRender=end;}
    batches.push(batch);
   }
   if(shadows.children.length&&!shadows.parent)scene.add(shadows);
  },
  dispose(){
   if(scene.onBeforeRender===begin)scene.onBeforeRender=before;
   if(scene.onAfterRender===end)scene.onAfterRender=after;
   shadows.removeFromParent();
   for(const batch of batches)batch.dispose();
   shadows.clear();batches.length=0;
  }
 };
}
