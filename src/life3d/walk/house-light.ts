import {Vector4} from "three";
import type {Plan} from "./path.ts";

// Only one flat is being observed. Its switch belongs to this view, not the
// town's shared lamp table. The reading lamp sits below a metre; the desk,
// kitchen and pendants are all above it in the four furnished flats.
export function houseSwitch(){
 // Flat: XZ centre and local X axis. Bounds: half extents, separation
 // height and bedside power. Zero extents mean no switch is active.
 return {quietFlat:{value:new Vector4(0,0,0,0)},quietBounds:{value:new Vector4(0,0,0,0)}};
}

export function homeLighting(plan:Plan,u:ReturnType<typeof houseSwitch>){
 let active:string|undefined;
 return (place:string,sleep:boolean,firstDesk:boolean)=>{
  const room=firstDesk?"room":sleep&&Object.hasOwn(plan.homes,place)?place:undefined;
  const bedside=room&&!firstDesk ? .28 : 0;
  const bounds=u.quietBounds.value;
  if(room===active&&bedside===bounds.w)return false;
  active=room;
  const block=room&&plan.blocks.find(b=>b[0]===room);
  if(block){
   const [id,x,z,width,depth,yaw]=block;
   u.quietFlat.value.set(x,z,Math.cos(yaw),-Math.sin(yaw));
   bounds.set(width/2,depth/2,plan.homes[id]![1]+.9,bedside);
  }else bounds.set(0,0,0,0);
  return true;
 };
}

export const dimmers=`
 uniform vec4 quietFlat,quietBounds;
 bool inQuietFlat(vec3 p){
  vec2 q=p.xz-quietFlat.xy;
  vec2 local=vec2(dot(q,quietFlat.zw),dot(q,vec2(-quietFlat.w,quietFlat.z)));
  return p.y>=0.&&p.y<3.&&all(lessThan(abs(local),quietBounds.xy));
 }
 float homePower(vec3 p){
  if(quietBounds.x<=0.||!inQuietFlat(p))return 1.;
  return p.y<quietBounds.z?quietBounds.w:0.;
 }
`;
