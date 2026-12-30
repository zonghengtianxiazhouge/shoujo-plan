import {DataTexture,FloatType,RGBAFormat,Vector2,Vector4,type Texture} from 'three';
import {poolShader} from './pool.ts';
import {headlights} from './motoring.ts';
import {interiorLights,type InteriorLight,type LightLayout} from './interior-light.ts';
import {houseSwitch,dimmers} from './house-light.ts';
import type {Plan} from './path.ts';

// A compact spatial index, not an image. A street lamp illuminating the
// pavement across the river must not pop off when the camera nears a shop.
// Each 3 m tile has an offset and count; each light uses two RGBA records.
// Its sphere is indexed in every tile it overlaps, so tile seams are invisible.
const side=3, width=512,west=352,north=219;
// The school is dense on both floors. Give its interior a directly
// addressed one-metre grid so a fragment needs just one header lookup.
const schoolWest=16,schoolEast=96,schoolNorth=-98.1,schoolSouth=-83.9;
const firstRow=Math.floor(schoolNorth),lastRow=Math.ceil(schoolSouth);
export function lightTable(records:Plan['lamps'],layout:LightLayout={}){
 let pos=width*(width+lastRow-firstRow);
 // Direct indexing avoids hashing every lamp overlap. Visit only the
 // occupied keys when writing the table, in their original order.
 const cells=new Array<Plan['lamps']|undefined>(pos);
 const keys:number[]=[];
 const {spans,rooms}=interiorLights(records,layout);
 const interiors=new Map<number,InteriorLight[]>();
 function visit(x:number,z:number,r:number,add:(key:number)=>void){
  for(let i=Math.floor((x-r)/side);i<=Math.floor((x+r)/side);i++)
   for(let j=Math.floor((z-r)/side);j<=Math.floor((z+r)/side);j++){
    const dx=Math.max(0,Math.abs(x-(i+.5)*side)-side/2);
    const dz=Math.max(0,Math.abs(z-(j+.5)*side)-side/2);
    if(dx*dx+dz*dz>r*r)continue;
    if(i< -west||j< -north||i>=width-west||j>=width-north)continue;
    const k=i+west+(j+north)*width;
    if(!cells[k]){keys.push(k);cells[k]=[];}
    add(k);
   }
 }
 for(const light of records){
  // Include the end caps in the broad phase, not just the midpoint.
  visit(light[0],light[2],light[3]+(spans.get(light)??0),k=>cells[k]!.push(light));
 }
 // Join a wall sconce to its actual socket (joinery.py), independent of
 // record order or disabled lights. The mounting plate is in its own pool.
 const outward=new Map<Plan['lamps'][number],[number,number]>();
 for(const item of layout.items??[]){
  if(item[0]!=="gardenLight")continue;
  const [,x,y,z,a]=item,nx=Math.sin(a),nz=Math.cos(a);
  const near=cells[Math.floor(x/side)+west+(Math.floor(z/side)+north)*width];
  const lamp=near?.find(l=>l[5]===3&&!l[6]&&Math.abs(l[1]-y-.086)<.001&&
   Math.abs(l[0]-x-.446*nx)<.001&&Math.abs(l[2]-z-.446*nz)<.001);
  if(lamp)outward.set(lamp,[nx,nz]);
 }
 for(const room of rooms){
  visit(room.x,room.z,Math.hypot(room.halfWidth,room.halfDepth),k=>{
   const group=interiors.get(k);
   if(group)group.push(room);else interiors.set(k,[room]);
  });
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
 let needed=pos;
 for(const key of keys){
  const list=cells[key]!;
  needed+=list.length*2+(interiors.get(key)?.length??0)*3;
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
  if(key>=width*width&&paired===list.length)list.length=0;
  else needed+=paired*2;
 }
 const height=Math.ceil(needed/width);
 const data=new Float32Array(width*height*4);
 function append(group:Plan['lamps']){
  for(const a of group){
   for(let i=0;i<a.length;i++)data[4*pos+i]=a[i]!;
   const half=spans.get(a);
   if(half){data[4*pos+3]=a[3]+half;data[4*pos+7]=half;}
   const normal=outward.get(a);
   if(normal){data[4*pos+5]=4;data.set(normal,4*pos+6);}
   pos+=2;
  }
 }
 for(const k of keys){
  const list=cells[k]!;
  // Non-school headers use w for the number of oriented volumes immediately
  // before the lamp list. A tile may straddle two shops or a shop and street.
  const rooms=interiors.get(k);
  if(rooms)for(const r of rooms){
   data.set([r.x,r.z,r.cos,-r.sin,r.halfWidth,r.halfDepth,r.warm,r.cool,
    r.base,r.top,r.sky,r.feather],4*pos);
   pos+=3;
  }
  data[4*k]=pos;data[4*k+1]=list.length;
  const pair=floors.get(k);
  data[4*k+2]=pair?pair[0].length:-1;data[4*k+3]=pair?pair[1].length:rooms?.length??0;
  append(list);
  if(pair){append(pair[0]);append(pair[1]);}
 }
 const t=new DataTexture(data,width,height,RGBAFormat,FloatType);
 t.needsUpdate=true;
 return t;
}

export const lighting=`
 ${headlights}
 ${poolShader}
 ${dimmers}
 uniform highp sampler2D lightRecords;
 vec4 lightAt(int i){
  return texelFetch(lightRecords,ivec2(i%${width},i/${width}),0);
 }
 vec4 illumination(vec3 p,vec3 N,float dim,float rainAmount,out float fill){
  fill=0.;
  ivec2 key=ivec2(floor(p.xz/${side}.))+ivec2(${west},${north});
  if(any(lessThan(key,ivec2(0)))||any(greaterThanEqual(key,ivec2(${width}))))return vec4(0.);
  bool school=p.x>${schoolWest}.&&p.x<${schoolEast}.&&p.z> ${schoolNorth}&&p.z< ${schoolSouth};
  if(school)key=ivec2(floor(p.xz))+ivec2(-${schoolWest},${width-firstRow});
  ivec4 tile=ivec4(texelFetch(lightRecords,key,0));
  ivec2 cell=tile.xy;
  float occluded=0.;
  vec3 extra=lowBeams(p,N,dim,rainAmount);
  vec2 axis=vec2(0.),bounce=vec2(0.);
  if(tile.z<0&&tile.w>0){
   for(int j=1;j<=tile.w;j++){
    vec4 room=lightAt(cell.x-3*j);
    vec4 box=lightAt(cell.x-3*j+1);
    vec2 q=p.xz-room.xy;
    vec2 edge=box.xy-abs(vec2(dot(q,room.zw),dot(q,vec2(-room.w,room.z))));
    if(min(edge.x,edge.y)<=0.)continue;
    vec4 limits=lightAt(cell.x-3*j+2);
    float inside=smoothstep(.005,limits.w,min(edge.x,edge.y))*
      smoothstep(0.,.1,p.y-limits.x)*smoothstep(0.,.21,limits.y-p.y);
    if(inside>0.){
     if(limits.z>0.){
      float sky=limits.z*inside*(1.-dim)*(1.-.46*rainAmount);
      extra+=vec3(1.,1.062,.988)*sky*(.74+.26*N.y);
      fill=.68*sky;
     }else{
      axis=room.zw*inside;
      bounce=box.zw*inside;
      fill=clamp(2.45*(bounce.x+bounce.y),0.,1.);
     }
     break;
    }
   }
  }
  float level=floor((p.y+.08)/3.6);
  if(school&&tile.z>=0&&(level==0.||level==1.)){
   cell.x+=2*(cell.y+(level==1.?tile.z:0));
   cell.y=level==1.?tile.w:tile.z;
   school=false;
  }
  for(int i=0;i<cell.y;i++){
   vec4 source=lightAt(cell.x+2*i);
   vec3 l=source.xyz-p;
   float ds=dot(l,l);
   if(ds>=source.w*source.w)continue;
   // The school roof and the storey slabs block the classroom fixtures.
   if(school&&level!=floor((source.y+.08)/3.6))continue;
   vec4 info=lightAt(cell.x+2*i+1);
   float hue=info.y;
   // 0: tungsten, 1: fluorescent, 2: window, 3: street, 4: wall sconce.
   float k=info.x;
   if(hue>2.5){
    k*=smoothstep(.09,.77,dim)+rainAmount*.13;
    if(hue>3.5){
     // Wash the outside plaster, not the room behind the mounting plate.
     float behind=dot(l.xz-.08*N.xz,info.zw);
     k*=1.-.92*smoothstep(.52,.81,behind);
     info.zw=vec2(0.);
    }
   }
   else if(hue>1.5)k*=(1.-.937*dim)*(1.-.22*rainAmount);
   else {
    if(hue<.5){
     k*=homePower(source.xyz);
     if(k<=0.)continue;
    }
    k*=1.+dim*(hue>.5?.484:.83);
   }
   vec3 color=(hue<.5||hue>2.5)?vec3(1.23,.847,.529):vec3(.842,.98,1.179);
   float falloff=3.796;
   if(info.w>0.){
    // The nearest point on the luminous strip moves with the receiver.
    // At the facade contract to the original point and its original range.
    l.xz-=axis*clamp(dot(l.xz,axis),-info.w,info.w);
    ds=dot(l,l);
    source.w-=info.w;
    if(ds>=source.w*source.w)continue;
    float down=dot(axis,axis)*smoothstep(-.15,.95,l.y);
    // Shorter fixtures have less emitting area than the full four-metre run.
    k*=mix(1.,min(1.,.5*info.w),down);
    falloff=mix(falloff,.93,down);
    if(hue>.5)color=mix(color,vec3(.962,1.,1.046),down);
   }
   float s=ds/(source.w*source.w);
   float luminance=k*(1.-s)*(1.-s)/(1.+s*falloff);
   float invDistance=inversesqrt(max(.0001,ds));
   float facing=.37+.65*clamp(dot(N,l)*invDistance,0.,1.);
   if(info.z>.0){
    float drop=l.y;
    #ifdef STREET_LAMP_SPREAD
     // Preserve the near-field profile at the diffuser and the task lights
     // (81 and 92 mm radii). Farther away the shade cuts off at an angle,
     // so a row of pendants cannot draw a 132 mm stripe across every wall.
     if(info.z>.1)drop*=min(1.,.38*invDistance);
    #endif
    luminance*=.369+.631*smoothstep(-.051,.081,drop);
    if(workSource.w>.0&&distance(workSource.xyz,source.xyz)<.002){
     float occlusion=shadowAtLamp(l,N,info.z);
     luminance*=1.-.889*occlusion;
     occluded=occlusion*(1.-s);
    }
   }
   extra+=color*luminance*facing;
  }
  if(bounce.x+bounce.y>0.){
   vec3 reflected=bounce.x*vec3(1.159,.902,.691)+bounce.y*vec3(.987,1.,1.022);
   float shoulder=1.-.62*smoothstep(.31,1.48,max(extra.r,max(extra.g,extra.b)));
   extra+=reflected*(.91+.29*dim)*shoulder*(1.-.44*smoothstep(1.62,3.18,p.y));
  }
  return vec4(extra*(1.-.137*occluded)/(1.+.081*max(extra.x,max(extra.y,extra.z))),occluded);
 }
`;

// Shared uniform handles survive a switch back to legacy cameras. Their
// materials are not rebuilt when a second district is opened.
export function headlamps(){
 return {...houseSwitch(),workSource:{value:new Vector4(0,0,0,0)},workDepth:{value:null as Texture|null},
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
   this.beams.quietFlat.value=scene.quietFlat.value;
   this.beams.quietBounds.value=scene.quietBounds.value;
  }
  this.beams.workDepth.value=scene?.workDepth.value??null;
  this.beams.oncoming.value=scene?.oncoming.value??0;
  this.lightRecords.value=scene?.lightRecords.value??null;
  this.air.value.set(scene?.dusk.value??-1,scene?.wet.value??0);
 }
}
