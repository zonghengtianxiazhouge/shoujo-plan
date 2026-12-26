import {BufferAttribute,Mesh,MeshLambertMaterial,type BufferGeometry,type Material,type Scene} from "three";

// Bound the number of programs independently of the number of prototypes.
// A bit means the *entire* triangle can use that version of coats in surface.ts.
// Unknown finishes or a new mix of finishes keep the unabridged program.
const town=1,land=2,vehicle=4;
const supported=new Uint8Array(53);
for(const k of [0,1,2,3,4,5,6,8,9,11,12,13,14,15,18,19,20,21,22,23,24,25,26,27,28,29,32,34,35,36,37,50])
 supported[k]!|=town;
for(const k of [0,7,8,10,11,16,17,30,31,33,48,52])supported[k]!|=land;
for(const k of [0,2,11,12,14,18,19,20,21,22,26,27,28,34])supported[k]!|=vehicle;

const known=new WeakMap<BufferGeometry,{tag:BufferAttribute;index:BufferAttribute;tags:number;indices:number;mask:number}>();
function scan(values:Float32Array,indices:Uint16Array|Uint32Array){
 let mask=town|land|vehicle;
 // The shader rounds finish after interpolation. Do not choose a band
 // based only on the three endpoint tags of a cross-finish triangle.
 for(let i=0;i<indices.length;i+=3){
  const a=values[indices[i]!]!,b=values[indices[i+1]!]!,c=values[indices[i+2]!]!;
  const k=Math.round(a);
  if(!(Math.abs(a-k)<.47&&Math.abs(b-k)<.47&&Math.abs(c-k)<.47))return 0;
  mask&=supported[k]??0;
  if(!mask)break;
 }
 return mask;
}

export function finishMask(g:BufferGeometry){
 const tag=g.getAttribute("_surface"),index=g.index;
 if(!(tag instanceof BufferAttribute&&tag.array instanceof Float32Array&&tag.itemSize===1&&!tag.normalized&&
  tag.count===g.getAttribute("position")?.count&&index?.itemSize===1&&!index.normalized&&index.count>0&&index.count%3===0&&
  (index.array instanceof Uint16Array||index.array instanceof Uint32Array)))return 0;
 const prior=known.get(g);
 if(prior&&prior.tag===tag&&prior.index===index&&prior.tags===tag.version&&prior.indices===index.version)return prior.mask;
 const mask=scan(tag.array,index.array);
 known.set(g,{tag,index,tags:tag.version,indices:index.version,mask});
 return mask;
}

export type FinishSources={
 // A borrowed visit does not reparent the large batches until its first draw.
 shared:readonly BufferGeometry[];
 // Include the alternative geometry even if it is not attached on entry.
 changing:ReadonlySet<BufferGeometry>;
};

export function specializeCoats(scene:Scene,walls:MeshLambertMaterial,street:Material,{shared,changing}:FinishSources){
 let buildings=shared.every(g=>finishMask(g)&town);
 for(const g of changing)if(!(finishMask(g)&town))buildings=false;
 const traffic=new Map<Material,number>();
 let terrain:MeshLambertMaterial|undefined;
 scene.traverse(mesh=>{
  if(!(mesh instanceof Mesh)||!(mesh.material instanceof MeshLambertMaterial))return;
  const {material:m,geometry:g}=mesh;
  if(m===walls){
   const mask=finishMask(g);
   if(mask&town)return;
   if(!(mask&land)||changing.has(g)){buildings=false;return;}
   if(!terrain){
    terrain=walls.clone();
    terrain.onBeforeCompile=walls.onBeforeCompile;
    terrain.customProgramCacheKey=walls.customProgramCacheKey;
    terrain.userData.townCoat=walls.id;
    terrain.defines={COAT_LAND:1};
   }
   mesh.material=terrain;
  }else if(m===street){
   if(!(finishMask(g)&town))buildings=false;
  }else{
   const kind=m.customProgramCacheKey();
   if(kind==="motor"||kind==="commuters")traffic.set(m,(traffic.get(m)??vehicle)&finishMask(g));
  }
 });
 if(buildings)walls.defines=street.defines={COAT_TOWN:1};
 for(const [m,mask] of traffic)if(mask)m.defines={COAT_VEHICLE:1};
 return terrain;
}
