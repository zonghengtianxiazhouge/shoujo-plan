import type {Plan} from "./path.ts";

// Ground-floor shop kit (shops.py, marketStalls.py). The screening room uses
// the taller auditorium shell, not the open, reflective sales floor.
const salesFloors=new Set(["bookstore","cafe","studio","flower","tea","convenience","supermarket"]);
type Lamp=Plan["lamps"][number];
export type ShopLight={
 x:number;z:number;cos:number;sin:number;halfWidth:number;halfDepth:number;
 warm:number;cool:number;
};

// Estimate the broad, diffuse return from lit overhead fixtures, separately
// from the local pools they cast. Range squared is the size of a pool. A
// strip sweeps it across its luminous length; denser arrays have diminishing
// returns. Window spill, display cases and street lamps don't light the room.
export function shopLights(blocks:Plan["blocks"],lamps:Plan["lamps"]){
 const spans=new Map<Lamp,number>(),rooms:ShopLight[]=[];
 for(const [kit,x,z,w,d,a] of blocks){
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
  rooms.push({x,z,cos,sin,halfWidth:w/2,halfDepth:d/2,warm:.18*warm/area,cool:.36*cool/area});
 }
 return {spans,rooms};
}
