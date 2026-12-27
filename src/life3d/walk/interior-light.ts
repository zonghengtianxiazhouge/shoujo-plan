import type {Plan} from "./path.ts";
import {shift} from "./geography.ts";

// Ground-floor shop kit (shops.py, marketStalls.py). The screening room uses
// the taller auditorium shell, not the open, reflective sales floor.
const salesFloors=new Set(["bookstore","cafe","studio","flower","tea","convenience","supermarket"]);
type Lamp=Plan["lamps"][number];
export type LightLayout=Partial<Pick<Plan,"blocks"|"items"|"shelter">>;
export type InteriorLight={
 x:number;z:number;cos:number;sin:number;halfWidth:number;halfDepth:number;
 warm:number;cool:number;base:number;top:number;sky:number;feather:number;
};

// The glazed case is much shallower than the shop. Its bulb and the
// counter/bench task lights occupy the same tiles but serve different sides
// of the window. Match the socket defined by browse() in corners.py.
function bakery(block:Plan["blocks"][number],lamps:Lamp[]){
 const [,x,z,,d,a]=block;
 const [u,v]=shift([x,z,a],-1.621,d/2-.191);
 const lamp=lamps.find(([X,h,Z,,power,tone,radius])=>tone===0&&!radius&&power>0&&
   Math.abs(X-u)<.001&&Math.abs(Z-v)<.001&&Math.abs(h-2.383)<.001);
 if(!lamp)return;
 // provisions.py: a continuous 4.391 m warm strip behind the upper frame.
 const [cx,cz]=shift([u,v,a],0,-.36);
 const room:InteriorLight={x:cx,z:cz,cos:Math.cos(a),sin:Math.sin(a),halfWidth:4.442/2,halfDepth:.69,
  base:.54,top:2.47,feather:.13,warm:.15*lamp[4],cool:0,sky:0};
 return {lamp,room,half:4.391/2};
}

// Estimate the broad, diffuse return from lit overhead fixtures, separately
// from the local pools they cast. Range squared is the size of a pool. A
// strip sweeps it across its luminous length; denser arrays have diminishing
// returns. Window spill, display cases and street lamps don't light the room.
export function interiorLights(lamps:Lamp[],{blocks=[],items=[],shelter=[]}:LightLayout){
 const spans=new Map<Lamp,number>(),rooms:InteriorLight[]=[];
 for(const block of blocks){
  const [kit,x,z,w,d,a]=block;
  if(kit==="houseBaker"){
   const lit=bakery(block,lamps);
   if(lit){rooms.push(lit.room);spans.set(lit.lamp,lit.half);}
   continue;
  }
  if(!salesFloors.has(kit))continue;
  const cos=Math.cos(a),sin=Math.sin(a);
  let warm=0,cool=0;
  for(const lamp of lamps){
   const [u,h,v,r,power,tone]=lamp;
   if(h<2||h>3.35||r<3||tone>1||power<=0)continue;
   const dx=u-x,dz=v-z;
   if(Math.abs(dx*cos-dz*sin)>=w/2||Math.abs(dx*sin+dz*cos)>=d/2)continue;
   // luminousShop draws a tube .224 of the bay width along local X.
   const length=tone===1&&h>2.8?w*.224:0;
   if(length)spans.set(lamp,length/2);
   const pool=power*r*(r+2*length);
   if(tone===0)warm+=pool;else cool+=pool;
  }
  if(warm+cool===0)continue;
  const area=w*d+.46*warm+.59*cool;
  // The pale tile and enamel of a fluorescent aisle return more light
  // than the timber and cloth under shaded tungsten pendants.
  rooms.push({x,z,cos,sin,halfWidth:w/2,halfDepth:d/2,warm:.18*warm/area,cool:.36*cool/area,
   base:.01,top:3.45,feather:.19,sky:0});
 }
 // A translucent canopy still stops rain and hard sunlight. Admit diffuse
 // sky through its surveyed footprint; no night light or extra point source.
 for(const [kit,x,,z,a] of items){
  if(kit!=="plantTunnel")continue;
  const roof=shelter.find(([u,v])=>u===x&&v===z);
  if(!roof)continue;
  const [,,w,d,lo,hi]=roof;
  rooms.push({x,z,cos:Math.cos(a),sin:Math.sin(a),halfWidth:w/2,halfDepth:d/2,
   base:lo-.12,top:hi,feather:.34,sky:.52,warm:0,cool:0});
 }
 return {spans,rooms};
}
