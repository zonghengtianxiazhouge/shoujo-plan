import * as T from 'three';
import type {Plan} from './path.ts';

type Piece=Plan['items'][number];
type Band='avenue'|'blossoms'|'fixtures'|'treeLine';
type Row={record:Piece;min:number;max:number;near:number};

// BatchedMesh normally transforms every active sphere for every camera.
// Our instance matrices never move. Keep the same per-view tests, including
// the shadow camera, but project each sphere once per change of detail.
function steadyBatch(mesh:T.BatchedMesh){
 const clip=new T.Matrix4(),frustum=new T.Frustum();
 const active:{id:number;bounds:T.Sphere}[]=[];
 const select=(camera:T.Camera)=>{
  clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
  for(const p of active)mesh.setVisibleAt(p.id,frustum.intersectsSphere(p.bounds));
 };
 const view=mesh.onBeforeRender,shadow=mesh.onBeforeShadow;
 mesh.perObjectFrustumCulled=false;
 mesh.onBeforeRender=function(...args){select(args[2]);view.apply(this,args);};
 mesh.onBeforeShadow=function(...args){select(args[3]);shadow.apply(this,args);};
 return active;
}

// Batch compatible light receivers, not arbitrary square blocks. The view,
// shadow, mirror and work light each get a separate per-instance frustum.
// Large individual landmarks, glass and animated parts keep their meshes.
export function streetscape(scene:T.Scene,plan:Plan,shapes:ReadonlyMap<string,T.BufferGeometry>,material:T.Material,canopy:T.Material){
 const rest:Piece[]=[];
 const bands:Record<Band,Row[]>={avenue:[],blossoms:[],fixtures:[],treeLine:[]};
 for(const p of plan.items){
  const [key,x,y,z,angle]=p;
  if(key.startsWith('house')){
   // The two views share the same transformation. Each frontage swaps at
   // its own distance; an entire street no longer pops at a grid boundary.
   bands.fixtures.push({record:p,min:0,max:121,near:0});
   bands.treeLine.push({record:[key.replace('house','distantHome'),x,y,z,angle],min:121,max:460,near:0});
  }else if(shapes.has('mid_'+key)){
   const crop=key==='seedRows'||key==='wheatRows',wood=key.startsWith('treeWood');
   const tree=key.startsWith('tree'),hedge=key.startsWith('hedge'),orchard=key==='citrus'||key==='willow';
   const near=key==='wisteria'?16:crop?19:wood?32:key==='grassTassels'?17:tree?39:orchard?24:hedge?21:key.startsWith('hydrangea')?14:key==='dogwoodSprays'?16:19;
   const max=key==='wisteria'?46:crop?57:wood?77:key==='grassTassels'?54:tree?83:orchard?96:hedge?64:key==='dogwoodSprays'?27:36;
   bands[tree||hedge||orchard?'avenue':'blossoms'].push({record:p,min:0,max,near});
   if(tree)bands.treeLine.push({record:[key.replace('tree','distantTree'),x,y,z,angle],min:max,max:wood?354:460,near:0});
  }else if(/^(meadow|rootBed|verge)/.test(key)){
   bands.blossoms.push({record:p,min:0,max:key.startsWith('meadow')?36:27,near:0});
  }else if(/^(fence|stoneFence|cedarFence|fernFence|wallAc|airCabinet|gardenLight|flagstones|streetPlanter|pot\w+|lamp|tvMast|drive|planterWall|flue|wirepole|rainTank|towels|cycle\w*|riverRail|terraceHerbs|crate|yardNet|grate|sewer|poleMirror|crosswalkSign)$/.test(key)){
   const max=/^(terraceHerbs|grate|sewer)/.test(key)?36:/^(cycle|pot|lamp|flue|airCabinet|wallAc|towels|gardenLight|tvMast)/.test(key)?64:138;
   bands.fixtures.push({record:p,min:0,max,near:0});
  }else rest.push(p);
 }
 // Only specialize batches whose actual prototypes (including every LOD)
 // use this subset of coats. A new finish falls back to the complete shader.
 const treeFinishes=new Set([0,3,4,9,11,13,24]);
 function treeOnly(key:string){
  const attr=shapes.get(key)!.getAttribute('_surface');
  if(!attr)return false;
  for(let i=0;i<attr.count;i++)if(!treeFinishes.has(attr.getX(i)))return false;
  return true;
 }
 const matrix=new T.Object3D();
 const batches=(Object.keys(bands) as Band[]).map(name=>{
  const records=bands[name];
  const ids=new Map<string,number>();
  for(const {record:[k],near} of records){
   ids.set(k,0);
   if(near)ids.set('mid_'+k,0);
  }
  let vertices=0,indices=0;
  for(const key of ids.keys()){
   const geo=shapes.get(key);
   if(!geo)throw Error('缺少模型 '+key);
   vertices+=geo.attributes.position!.count;
   indices+=geo.index!.count;
  }
  const trees=(name==='treeLine'||name==='avenue')&&[...ids.keys()].every(treeOnly);
  const mesh=new T.BatchedMesh(records.length,vertices,indices,trees?canopy:material);
  mesh.name=name;
  const active=steadyBatch(mesh);
  mesh.sortObjects=false;mesh.frustumCulled=false;
  mesh.castShadow=mesh.receiveShadow=name!=='treeLine';
  if(name==='avenue'||name==='fixtures')mesh.layers.enable(1);
  if(name==='fixtures')mesh.layers.enable(2);
  scene.add(mesh);
  for(const key of ids.keys())ids.set(key,mesh.addGeometry(shapes.get(key)!));
  const pieces=records.map(({record:[k,x,y,z,a],min,max,near})=>{
   const fine=ids.get(k)!,mid=near?ids.get('mid_'+k)!:fine;
   const id=mesh.addInstance(fine);
   matrix.position.set(x,y,z);matrix.rotation.y=a;matrix.updateMatrix();
   mesh.setMatrixAt(id,matrix.matrix);
   mesh.setVisibleAt(id,false);
   return {id,x,z,min:min**2,max:max**2,near,fine,mid,level:fine,bounds:new T.Sphere()};
  });
  return {mesh,pieces,active};
 });
 const transform=new T.Matrix4();
 let X=Infinity,Z=Infinity;
 function update(x:number,z:number){
  if((x-X)**2+(z-Z)**2<.043)return;
  const first=X===Infinity;
  X=x;Z=z;
  for(const {mesh,pieces,active} of batches){
   active.length=0;
   for(const p of pieces){
    const d=(x-p.x)**2+(z-p.z)**2;
    const level=d<p.min||d>=p.max?-1:d<(p.near+(p.level===p.fine?1:0))**2?p.fine:p.mid;
    if(first||level!==p.level){
     if(level<0)mesh.setVisibleAt(p.id,false);
     else{
      mesh.setGeometryIdAt(p.id,level);
      mesh.getMatrixAt(p.id,transform);
      mesh.getBoundingSphereAt(level,p.bounds)!.applyMatrix4(transform);
     }
     p.level=level;
    }
    if(level>=0)active.push(p);
   }
  }
 }
 return {rest,update};
}
