import {DataTexture,FloatType,RGBAFormat,Vector2,Vector4,type Texture} from 'three';
import {poolShader} from './pool.ts';
import {headlights} from './motoring.ts';
import type {Plan} from './path.ts';

// A compact spatial index, not an image. A street lamp illuminating the
// pavement across the river must not pop off when the camera nears a shop.
// Each 3 m tile has an offset and count; a normal light uses two records.
// Its sphere is indexed in every tile it overlaps, so tile seams are invisible.
const side=3, width=512,west=352,north=219;
// The school is dense on both floors. Give its interior a directly
// addressed one-metre grid so a fragment needs just one header lookup.
const schoolWest=16,schoolEast=96,schoolNorth=-98.1,schoolSouth=-83.9;
const firstRow=Math.floor(schoolNorth),lastRow=Math.ceil(schoolSouth);
type Lamp=Plan['lamps'][number];

// Ceiling and window fixtures recur in long rows. Share only exactly
// identical profiles; positions are still accumulated in source order.
function profileIndex(bank:Lamp[],lamp:Lamp){
 return bank.findIndex(a=>a[3]===lamp[3]&&a[4]===lamp[4]&&a[5]===lamp[5]&&a[6]===lamp[6]);
}
function profiles(list:Lamp[]){
 if(list.length<8)return;
 const bank:Lamp[]=[];
 for(const lamp of list)if(profileIndex(bank,lamp)<0){
  if(bank.length===3)return;
  bank.push(lamp);
 }
 return bank;
}

export function lightTable(records:Plan['lamps']){
 let pos=width*(width+lastRow-firstRow);
 // Direct indexing avoids hashing every lamp overlap. Visit only the
 // occupied keys when writing the table, in their original order.
 const cells=new Array<Plan['lamps']|undefined>(pos);
 const keys:number[]=[];
 for(const light of records){
  const [x,,z,r]=light;
  for(let i=Math.floor((x-r)/side);i<=Math.floor((x+r)/side);i++)
   for(let j=Math.floor((z-r)/side);j<=Math.floor((z+r)/side);j++){
    const dx=Math.max(0,Math.abs(x-(i+.5)*side)-side/2);
    const dz=Math.max(0,Math.abs(z-(j+.5)*side)-side/2);
    if(dx*dx+dz*dz>r*r)continue;
    if(i< -west||j< -north||i>=width-west||j>=width-north)continue;
    const k=i+west+(j+north)*width;
    if(cells[k])cells[k].push(light);
    else {keys.push(k);cells[k]=[light];}
   }
 }
 for(let z=firstRow;z<lastRow;z++)for(let x=schoolWest;x<schoolEast;x++){
  const parent=cells[Math.floor(x/side)+west+(Math.floor(z/side)+north)*width];
  if(!parent)continue;
  // Keep the parent's order, with a millimetre of slack for float32 edges.
  const list=parent.filter(lamp=>{
   const dx=Math.max(0,Math.abs(lamp[0]-x-.5)-.501);
   const dz=Math.max(0,Math.abs(lamp[2]-z-.5)-.501);
   return dx*dx+dz*dz<=(lamp[3]+.001)**2;
  });
  if(!list.length)continue;
  const key=x-schoolWest+(width+z-firstRow)*width;
  keys.push(key);cells[key]=list;
 }
 // Keep the complete list for street fragments on the same tile. Append
 // the two school floors in the original summation order, so a classroom
 // fragment need not walk lights behind a solid slab. Near a slab boundary
 // use the original shader test rather than relying on CPU/GPU rounding.
 const floors=new Map<number,[Plan['lamps'],Plan['lamps']]>();
 const banks=new Map<number,Lamp[]>();
 let needed=pos;
 for(const key of keys){
  const list=cells[key]!;
  needed+=list.length*2;
  const x=(key%width-west)*side,z=(Math.floor(key/width)-north)*side;
  if(key<width*width&&(x+side<schoolWest||x>schoolEast||z+side<schoolNorth||z>schoolSouth))continue;
  const pair:[Plan['lamps'],Plan['lamps']]=[[],[]];
  let ambiguous=false;
  for(const lamp of list){
   const level=(lamp[1]+.08)/3.6;
   if(Math.abs(level-Math.round(level))<.0001){ambiguous=true;break;}
   const floor=Math.floor(level);
   if(floor===0||floor===1)pair[floor].push(lamp);
  }
  if(ambiguous)continue;
  floors.set(key,pair);
  // Interior keys never serve the street. If the pair covers all lights,
  // the roof and basement can use the empty fallback list.
  const paired=pair[0].length+pair[1].length;
  if(key>=width*width&&paired===list.length){
   const bank=profiles(list);
   if(bank){
    banks.set(key,bank);
    needed-=paired-bank.length;
   }
   list.length=0;
  }
  else needed+=paired*2;
 }
 const height=Math.ceil(needed/width);
 const data=new Float32Array(width*height*4);
 function append(group:Plan['lamps'],bank?:Lamp[]){
  for(const a of group){
   if(bank){
    const i=4*pos++;
    data[i]=a[0];data[i+1]=a[1];data[i+2]=a[2];data[i+3]=profileIndex(bank,a);
   }else{
    for(let i=0;i<a.length;i++)data[4*pos+i]=a[i]!;
    pos+=2;
   }
  }
 }
 for(const k of keys){
  const list=cells[k]!;
  const pair=floors.get(k),bank=banks.get(k);
  // Negative y replaces an empty exterior list with -profileCount.
  // z=-2 marks tiles with neither a work shadow nor a daytime source.
  const streetOnly=!pair&&list.every(a=>Math.fround(a[5])>2.5&&a[6]<=0);
  data[4*k]=pos;data[4*k+1]=bank?-bank.length:list.length;
  data[4*k+2]=pair?pair[0].length:streetOnly?-2:-1;data[4*k+3]=pair?pair[1].length:0;
  if(bank)for(const lamp of bank){
   for(let i=0;i<4;i++)data[4*pos+i]=lamp[i+3]!;
   pos++;
  }
  append(list);
  if(pair){append(pair[0],bank);append(pair[1],bank);}
 }
 const t=new DataTexture(data,width,height,RGBAFormat,FloatType);
 t.needsUpdate=true;
 return t;
}

export const lighting=`
 ${headlights}
 ${poolShader}
 uniform highp sampler2D lightRecords;
 vec4 lightAt(int i){
  return texelFetch(lightRecords,ivec2(i%${width},i/${width}),0);
 }
 vec4 illumination(vec3 p,vec3 N,float dim,float rainAmount){
  ivec2 key=ivec2(floor(p.xz/${side}.))+ivec2(${west},${north});
  if(any(lessThan(key,ivec2(0)))||any(greaterThanEqual(key,ivec2(${width}))))return vec4(0.);
  bool school=p.x>${schoolWest}.&&p.x<${schoolEast}.&&p.z> ${schoolNorth}&&p.z< ${schoolSouth};
  if(school)key=ivec2(floor(p.xz))+ivec2(-${schoolWest},${width-firstRow});
  ivec4 tile=ivec4(texelFetch(lightRecords,key,0));
  bool indexed=tile.y<0;
  ivec2 cell=ivec2(tile.x,max(0,tile.y));
  if(tile.z==-2&&dim<=.09&&rainAmount==0.)cell.y=0;
  float occluded=0.;
  vec3 extra=lowBeams(p,N,dim,rainAmount);
  float level=floor((p.y+.08)/3.6);
  vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.);
  if(school&&tile.z>=0&&(level==0.||level==1.)){
   int skip=level==1.?tile.z:0;
   if(indexed){
    a=lightAt(tile.x);
    if(tile.y<=-2)b=lightAt(tile.x+1);
    if(tile.y<=-3)c=lightAt(tile.x+2);
    cell.x+=skip-tile.y;
   }else cell.x+=2*(cell.y+skip);
   cell.y=level==1.?tile.w:tile.z;
   school=false;
  }
  for(int i=0;i<cell.y;i++){
   vec4 source=lightAt(cell.x+(indexed?i:2*i));
   vec4 profile=source.w<.5?a:source.w<1.5?b:c;
   if(indexed)source.w=profile.x;
   vec3 l=source.xyz-p;
   float ds=dot(l,l);
   if(ds>=source.w*source.w)continue;
   // The school roof and the storey slabs block the classroom fixtures.
   if(school&&level!=floor((source.y+.08)/3.6))continue;
   vec3 info=indexed?profile.yzw:lightAt(cell.x+2*i+1).xyz;
   float hue=info.y;
   // 0: tungsten, 1: fluorescent, 2: daylight through a window, 3: street.
   float k=info.x;
   if(hue>2.5)k*=smoothstep(.09,.77,dim)+rainAmount*.13;
   else if(hue>1.5)k*=(1.-.937*dim)*(1.-.22*rainAmount);
   else k*=1.+dim*(hue>.5?.484:.83);
   float s=ds/(source.w*source.w);
   float luminance=k*(1.-s)*(1.-s)/(1.+s*3.796);
   float facing=.37+.65*clamp(dot(N,l)*inversesqrt(max(.0001,ds)),0.,1.);
   vec3 color=(hue<.5||hue>2.5)?vec3(1.23,.847,.529):vec3(.842,.98,1.179);
   if(info.z>.0){
    luminance*=.369+.631*smoothstep(-.051,.081,l.y);
    if(workSource.w>.0&&distance(workSource.xyz,source.xyz)<.002){
     float occlusion=shadowAtLamp(l,N,info.z);
     luminance*=1.-.889*occlusion;
     occluded=occlusion*(1.-s);
    }
   }
   extra+=color*luminance*facing;
  }
  return vec4(extra*(1.-.137*occluded)/(1.+.081*max(extra.x,max(extra.y,extra.z))),occluded);
 }
`;

// Shared uniform handles survive a switch back to legacy cameras. Their
// materials are not rebuilt when a second district is opened.
export function headlamps(){
 return {workSource:{value:new Vector4(0,0,0,0)},workDepth:{value:null as Texture|null},
  drivers:{value:Array.from({length:13},()=>new Vector4())},oncoming:{value:0}};
}
export class PortraitLight{
 readonly beams=headlamps();
 readonly lightRecords={value:null as DataTexture|null};
 readonly air={value:new Vector2(-1,0)};
 follow(scene?:{lightRecords:{value:DataTexture|null},dusk:{value:number},wet:{value:number}} & ReturnType<typeof headlamps>){
  if(scene){
   this.beams.drivers.value=scene.drivers.value;
   this.beams.workSource.value=scene.workSource.value;
  }
  this.beams.workDepth.value=scene?.workDepth.value??null;
  this.beams.oncoming.value=scene?.oncoming.value??0;
  this.lightRecords.value=scene?.lightRecords.value??null;
  this.air.value.set(scene?.dusk.value??-1,scene?.wet.value??0);
 }
}
