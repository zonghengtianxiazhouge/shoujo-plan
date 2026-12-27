import {DataTexture,RedIntegerFormat,REVISION,UnsignedIntType,
 type BatchedMesh,type Camera,type Material,type WebGLRenderer} from 'three';

type Mark=(id:number,show:boolean)=>void;
type Select=(camera:Camera,mark:Mark)=>void;

// The fixed town batches never add, retire or reorder slots after installation.
// r187's unsorted WebGL list is three parallel arrays: byte offset, element
// count and matrix ID. Limit knowledge of that layout to this adapter. Keep
// the public BatchedMesh state authoritative for all other render paths.
type Commands={
 _multiDrawStarts:Int32Array;
 _multiDrawCounts:Int32Array;
 _multiDrawCount:number;
 _multiDrawBytesPerElement:number;
 _indirectTexture:DataTexture;
 _visibilityChanged:boolean;
};

function compact(mesh:BatchedMesh){
 const commands=mesh as unknown as Commands;
 const original=commands._indirectTexture;
 const index=mesh.geometry.index,capacity=mesh.maxInstanceCount;
 if(REVISION!=='187'||capacity<256||mesh.instanceCount!==capacity||!index||
    !(original?.image.data instanceof Uint32Array)||
    !(commands._multiDrawStarts instanceof Int32Array)||!(commands._multiDrawCounts instanceof Int32Array))return;

 const words=new Uint32Array(Math.ceil(capacity/32)),bytes=index.array.BYTES_PER_ELEMENT;
 for(let i=0;i<capacity;i++)if(mesh.getVisibleAt(i))words[i>>>5]!|=1<<(i&31);
 const mark:Mark=(id,show)=>{
  mesh.setVisibleAt(id,show);
  if(show)words[id>>>5]!|=1<<(id&31);
  else words[id>>>5]!&=~(1<<(id&31));
 };

 // The eye, glass, work light and sun often alternate the same four
 // selections. A texture belongs to a slot, not to a particular camera:
 // compare its actual IDs before reusing it, even on a cut or a LOD swap.
 const tiles:{ids:Uint32Array;texture:DataTexture}[]=[];
 function restore(){
  if(commands._indirectTexture!==original){
   commands._indirectTexture=original;
   commands._visibilityChanged=true;
  }
 }
 mesh.addEventListener('dispose',()=>{
  restore();
  for(const tile of tiles)tile?.texture.dispose();
  tiles.length=0;
 });
 const list=original.image.data;
 const range=mesh.getGeometryRangeAt(mesh.getGeometryIdAt(0));
 function draw(render:WebGLRenderer,camera:Camera,material:Material,shadow:boolean){
  if(!('isWebGLRenderer' in render&&render.isWebGLRenderer)||mesh.sortObjects||mesh.perObjectFrustumCulled||
     ('wireframe' in material&&material.wireframe)){
   restore();return false;
  }
  if(!commands._visibilityChanged&&commands._indirectTexture!==original)return true;

  // Visit set bits in the original placement order. Even the 19,660-slot
  // flower batch now needs just 615 word checks plus its visible entries.
  let count=0;
  for(let i=0;i<words.length;i++){
   for(let bits=words[i]!;bits;bits&=bits-1){
    const id=32*i+31-Math.clz32(bits&-bits);
    mesh.getGeometryRangeAt(mesh.getGeometryIdAt(id),range);
    commands._multiDrawStarts[count]=range.start*bytes;
    commands._multiDrawCounts[count]=range.count;
    list[count++]=id;
   }
  }
  const key=shadow?1:camera.layers.mask===1?0:camera.layers.isEnabled(0)?2:3;
  let tile=tiles[key];
  if(!tile||tile.ids.length<count){
   tile?.texture.dispose();
   let width=16;
   while(width*width<count)width*=2;
   // A nearly full selection must not upload the next power-of-two
   // square when the original atlas already fits all placements.
   width=Math.min(width,original.image.width);
   const ids=new Uint32Array(width*width);
   const texture=new DataTexture(ids,width,width,RedIntegerFormat,UnsignedIntType);
   tiles[key]=tile={ids,texture};
  }
  let dirty=tile.texture.version===0;
  for(let i=0;i<count;i++)if(tile.ids[i]!==list[i]){
   tile.ids[i]=list[i]!;
   dirty=true;
  }
  if(dirty)tile.texture.needsUpdate=true;
  commands._indirectTexture=tile.texture;
  commands._multiDrawBytesPerElement=bytes;
  commands._multiDrawCount=count;
  commands._visibilityChanged=false;
  return true;
 }
 return {mark,draw};
}

// Both regular and depth passes select at the actual draw, after any
// nested view. The returned writer also records distance-gate changes.
export function drawStream(mesh:BatchedMesh,select:Select){
 const fast=compact(mesh);
 const mark:Mark=fast?.mark??((id,show)=>mesh.setVisibleAt(id,show));
 const view=mesh.onBeforeRender,shadow=mesh.onBeforeShadow;
 mesh.onBeforeRender=function(...args){
  select(args[2],mark);
  if(!fast?.draw(args[0],args[2],args[4],false))view.apply(this,args);
 };
 mesh.onBeforeShadow=function(...args){
  select(args[3],mark);
  if(!fast?.draw(args[0],args[3],args[5],true))shadow.apply(this,args);
 };
 return mark;
}
