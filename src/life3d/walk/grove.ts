import * as T from 'three';
import type {Plan} from './path.ts';
import {sightCache} from './sight.ts';
import {fullFrontage} from './sight-cones.ts';
import {drawStream} from './draw-stream.ts';
import {StreetSun} from './street-sun.ts';
import {windowCamera,windowCover} from './window-cover.ts';
import {windowProfiles} from './window-profile.ts';
import {buildingSlot,commuteSlot} from './commute-layout.ts';

type Piece=Plan['items'][number];
type Band='avenue'|'blossoms'|'fixtures'|'treeLine';
type Row={record:Piece;min:number;max:number;near:number};

type Plant={id:number;x:number;z:number;min:number;max:number;near:number;fine:number;mid:number;
 level:number;slot:number;bounds:T.Sphere;visible:boolean};
type Patch={x:number;z:number;reach:number;rows:Plant[];active:Plant[];bounds:T.Sphere;mode:number;
 range?:{x:number;z:number;clearanceSq:number}};

// Cull whole patches only if every active sphere lies on the same side
// of the frustum planes. On a boundary retain the exact per-instance test.
// The batch and its draw order stay intact across eye and shadow cameras.
function coverage(frustum:T.Frustum,{center,radius}:T.Sphere){
 let mode=1;
 for(const plane of frustum.planes){
  const distance=plane.distanceToPoint(center);
  if(distance< -radius)return -1;
  if(distance<radius)mode=0;
 }
 return mode;
}
function steadyBatch(mesh:T.BatchedMesh,sight:ReturnType<typeof sightCache>,offset:number,bounded:boolean){
 const clip=new T.Matrix4(),frustum=new T.Frustum();
 const active:Patch[]=[];
 const last=new T.Matrix4();
 let profiles:ReturnType<typeof windowProfiles>|undefined;
 let reusable=false,reversed=false,coord:number;
 let previous:Uint8Array|undefined;
 mesh.perObjectFrustumCulled=false;
 const mark=drawStream(mesh,(camera,visible)=>{
  const hidden=sight?.read(camera),changed=hidden!==previous;
  previous=hidden;
  clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  const mirror=bounded&&windowCamera(camera)&&mesh.material instanceof T.MeshLambertMaterial&&!mesh.material.displacementMap;
  const cover=mirror?windowCover(camera):undefined;
  // The worker publishes a fresh, immutable mask. Reuse only the
  // immediately preceding selection, never a stale eye list after a
  // mirror, shadow or distance update has changed these instance bits.
  if(reusable&&!changed&&!mirror&&camera.coordinateSystem===coord&&camera.reversedDepth===reversed&&last.equals(clip))return;
  reusable=!mirror;
  if(reusable){last.copy(clip);reversed=camera.reversedDepth;coord=camera.coordinateSystem;}
  frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
  const profile=mirror?(profiles??=windowProfiles(mesh)):undefined;
  profile?.begin();
  for(const patch of active){
   const mode=cover?.covers(patch.bounds)?-1:coverage(frustum,patch.bounds);
   if(mode!==0&&mode===patch.mode&&(mode<0||!cover&&!changed))continue;
   patch.mode=cover&&mode>0?0:mode;
   for(const p of patch.active){
    const show=!hidden?.[offset+p.id]&&(mode!==0?mode>0:frustum.intersectsSphere(p.bounds))&&
     !cover?.covers(p.bounds)&&!profile?.outside(p,frustum.planes[5]!);
    if(p.visible!==show)visible(p.id,p.visible=show);
   }
  }
 });
 return {active,mark,invalidate(){reusable=false;}};
}

// Batch compatible light receivers, not arbitrary square blocks. The view,
// shadow, mirror and work light each get a separate per-instance frustum.
// Large individual landmarks, glass and animated parts keep their meshes.
function* assembleStreet(scene:T.Scene|StreetSun,plan:Plan,shapes:ReadonlyMap<string,T.BufferGeometry>,material:T.Material,canopy:T.Material){
 const rest:Piece[]=[];
 const bands:Record<Band,Row[]>={avenue:[],blossoms:[],fixtures:[],treeLine:[]};
 for(const p of plan.items){
  const [key,x,y,z,angle]=p;
  if(key.startsWith('house')){
   // The two views share the same transformation. Each frontage swaps at
   // its own distance; an entire street no longer pops at a grid boundary.
   bands.fixtures.push({record:p,min:0,max:fullFrontage,near:0});
   bands.treeLine.push({record:[key.replace('house','distantHome'),x,y,z,angle],min:fullFrontage,max:460,near:0});
  }else if(shapes.has('mid_'+key)){
   const crop=key==='seedRows'||key==='wheatRows',wood=key.startsWith('treeWood');
   const tree=key.startsWith('tree'),hedge=key.startsWith('hedge'),orchard=key==='citrus'||key==='willow';
   const near=key==='wisteria'?16:crop?19:wood?32:key==='grassTassels'?17:tree?39:orchard?24:hedge?21:key.startsWith('hydrangea')?14:key==='dogwoodSprays'?16:19;
   const max=key==='wisteria'?46:crop?57:wood?77:key==='grassTassels'?54:tree?83:orchard?96:hedge?64:key==='dogwoodSprays'?27:36;
   bands[tree||hedge||orchard?'avenue':'blossoms'].push({record:p,min:0,max,near});
   if(tree)bands.treeLine.push({record:[key.replace('tree','distantTree'),x,y,z,angle],min:max,max:wood?354:460,near:0});
  }else if((key==='herbBed'||key==='climber'||key==='car3')&&commuteSlot(key,x,z)){
   bands.fixtures.push({record:p,min:0,max:key==='climber'?36:138,near:0});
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
 // Keep the whole batch if either LOD could move outside the sphere
 // plus the window filter's 40 cm guard. Coats 4/23 move < 2 cm,
 // wheat and flowers (29/32) at most .317 m per metre of local Y.
 const boundedFinishes=new Set([0,1,2,3,4,5,6,8,9,11,12,13,15,23,24,27,29,32]);
 function supports(key:string,allowed:Set<number>){
  const g=shapes.get(key)!,attr=g.getAttribute('_surface');
  if(!attr||Object.keys(g.morphAttributes).length)return false;
  for(let i=0;i<attr.count;i++){
   const value=attr.getX(i);
   if(!allowed.has(value)||(value===29||value===32)&&Math.abs(g.attributes.position!.getY(i))>1)return false;
  }
  return true;
 }
 const matrix=new T.Object3D();
 yield;
 const sight=sightCache(plan,shapes,Object.values(bands),rest);
 yield;
 let offset=0;
 function batch(name:Band){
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
  const trees=(name==='treeLine'||name==='avenue')&&[...ids.keys()].every(k=>supports(k,treeFinishes));
  const bounded=trees||[...ids.keys()].every(k=>supports(k,boundedFinishes));
  const mesh=new T.BatchedMesh(records.length,vertices,indices,trees?canopy:material);
  mesh.name=name;
  mesh.sortObjects=false;mesh.frustumCulled=false;
  mesh.castShadow=mesh.receiveShadow=name!=='treeLine';
  if(name==='avenue'||name==='fixtures')mesh.layers.enable(1);
  if(name==='fixtures')mesh.layers.enable(2);
  for(const key of ids.keys())ids.set(key,mesh.addGeometry(shapes.get(key)!));
  const groups=new Map<string,Patch>(),side=name==='treeLine'?48:24;
  const fixed=name==='treeLine'&&records.every(row=>!row.near);
  for(const {record:[k,x,y,z,a],min,max,near} of records){
   const fine=ids.get(k)!,mid=near?ids.get('mid_'+k)!:fine;
   const id=mesh.addInstance(fine);
   // The canopy shader reads two matrix columns: keep these placements
   // to translation + yaw (no pitch, roll or scale).
   matrix.position.set(x,y,z);matrix.rotation.y=a;matrix.updateMatrix();
   mesh.setMatrixAt(id,matrix.matrix);
   mesh.setVisibleAt(id,false);
   const u=Math.floor(x/side),v=Math.floor(z/side),key=u+':'+v;
   let patch=groups.get(key);
   if(!patch){
    patch={x:(u+.5)*side,z:(v+.5)*side,reach:0,rows:[],active:[],bounds:new T.Sphere(),mode:0};
    if(fixed)patch.range={x:0,z:0,clearanceSq:0};
    groups.set(key,patch);
   }
   patch.reach=Math.max(patch.reach,max+side*.5);
   patch.rows.push({id,x,z,min:min**2,max:max**2,near,fine,mid,level:-1,slot:commuteSlot(k,x,z)|buildingSlot(k,x,z,y),bounds:new T.Sphere(),visible:false});
  }
  const stream=steadyBatch(mesh,sight,offset,bounded);
  offset+=records.length;
  return {mesh,patches:[...groups.values()],...stream,trees};
 }
 const batches:ReturnType<typeof batch>[]=[];
 for(const name of Object.keys(bands) as Band[]){
  batches.push(batch(name));
  yield;
 }
 const transform=new T.Matrix4();
 let X=Infinity,Z=Infinity,initialized=false,revision=0,replaced=0;
 function update(x:number,z:number,slots=0,restore?:Set<Plant>){
  const changed=replaced!==slots;
  if(!changed&&(x-X)**2+(z-Z)**2<.043)return;
  X=x;Z=z;replaced=slots;
  for(const {mesh,patches,active,mark,invalidate} of batches){
   invalidate();
   active.length=0;
   for(const patch of patches){
    if(changed&&patch.range)patch.range.clearanceSq=0;
    if(!patch.active.length&&Math.max(Math.abs(x-patch.x),Math.abs(z-patch.z))>patch.reach)continue;
    // A treeLine entry has one fixed LOD. Moving less than the closest
    // min/max boundary cannot change any distance decision in this patch.
    // Keep the last tested point, not the previous frame's position.
    const range=patch.range;
    if(range&&(x-range.x)**2+(z-range.z)**2<range.clearanceSq){
     if(patch.active.length)active.push(patch);
     continue;
    }
    let slack=Infinity;
    patch.active.length=0;
    for(const p of patch.rows){
     const d=(x-p.x)**2+(z-p.z)**2;
     if(range){
      const distance=Math.sqrt(d);
      slack=Math.min(slack,Math.abs(distance-Math.sqrt(p.min)),Math.abs(distance-Math.sqrt(p.max)));
     }
     const fine=restore?restore.has(p):p.level===p.fine||!initialized;
     const level=(p.slot&slots)||d<p.min||d>=p.max?-1:d<(p.near+(fine?1:0))**2?p.fine:p.mid;
     if(level!==p.level){
      if(mesh.castShadow)revision++;
      patch.mode=0;
      if(level<0){
       if(p.visible)mark(p.id,p.visible=false);
      }else if(!range||p.bounds.isEmpty()){
       // Far instances already point at their only prototype. Setting it
       // again invalidates the draw list even for a tree behind the camera.
       if(!range)mesh.setGeometryIdAt(p.id,level);
       mesh.getMatrixAt(p.id,transform);
       mesh.getBoundingSphereAt(level,p.bounds)!.applyMatrix4(transform);
       // Rigid placements: this conservative union grows at most once per LOD.
       patch.bounds.union(p.bounds);
      }
      p.level=level;
     }
     if(level>=0)patch.active.push(p);
    }
    if(patch.active.length)active.push(patch);
    if(range){
     range.x=x;range.z=z;
     range.clearanceSq=Math.max(0,slack-1e-6)**2;
    }
   }
  }
  initialized=true;
 }
 // Only one view owns the canvas. Keep the four large instance buffers
 // on the GPU, and lend them on the first actual walk frame (never while
 // loading). Restore both the original lighting and the one-metre LOD
 // hysteresis; the next camera pass selects its own frustum as usual.
 function attach(to:T.Scene|StreetSun,wall:T.Material,leaves:T.Material){
  for(const {mesh,trees} of batches){
   mesh.material=trees?leaves:wall;
   if(!(to instanceof StreetSun))to.add(mesh);
  }
  if(to instanceof StreetSun){
   const band=(name:Band)=>batches.find(b=>b.mesh.name===name)!.mesh;
   to.install(band('blossoms'),band('avenue'),band('fixtures'),()=>revision);
   to.add(band('treeLine'));
  }
  X=Infinity;initialized=false;
 }
 attach(scene,material,canopy);
 function visit(to:T.Scene|StreetSun,wall:T.Material,leaves:T.Material){
  const fine=new Set<Plant>();
  let x:number,z:number,oldSlots:number;
  let attached=false;
  return {
   update(u:number,v:number,slots=0){
    if(!attached){
     // A visit may have been assembled during an earlier idle interval.
     // Snapshot the observer's actual departure point, not its old camera.
     x=X;z=Z;oldSlots=replaced;
     for(const {active} of batches)for(const patch of active)for(const p of patch.active)
      if(p.level===p.fine&&p.fine!==p.mid)fine.add(p);
     attach(to,wall,leaves);attached=true;
    }
    update(u,v,slots);
   },
   dispose(){
    if(attached){
     attach(scene,material,canopy);attached=false;
     if(Number.isFinite(x))update(x,z,oldSlots,fine);
    }
    leaves.dispose();
   },
  };
 }
 const wallBatches=batches.filter(b=>!b.trees).map(b=>b.mesh.geometry);
 return {rest,update,visit,sight,wallBatches};
}

// Keep the synchronous path for callers that already own the thread.
// The desktop loader can service input between building the visibility
// map and each batch, without exposing a partially populated scene.
export function streetscape(...args:Parameters<typeof assembleStreet>){
 const steps=assembleStreet(...args);
 let state=steps.next();
 while(!state.done)state=steps.next();
 return state.value;
}

export async function stageStreet(next:()=>Promise<void>,...args:Parameters<typeof assembleStreet>){
 const steps=assembleStreet(...args);
 let state=steps.next();
 while(!state.done){
  await next();
  state=steps.next();
 }
 return state.value;
}
