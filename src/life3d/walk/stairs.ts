import type {Plan} from './path.ts';

// Project a walking point onto a flight recorded by the same Blender
// stamp as the stairs. Positive distance always means uphill.
export function flightAt(plan:Plan,x:number,y:number,z:number){
 for(const flight of plan.flights){
  const [u,base,v,dx,dz,half,run,rise,count]=flight;
  if(Math.abs((x-u)*dz-(z-v)*dx)>half)continue;
  const d=(x-u)*dx+(z-v)*dz;
  if(d<-.73||d>run*count+.73)continue;
  if(Math.abs(y-base-Math.min(count,Math.max(0,d/run))*rise)<.269)return {flight,d};
 }
}
export type Crossing=NonNullable<ReturnType<typeof flightAt>>;
export function pace(plan:Plan,x:number,y:number,z:number,run:boolean){
 const slope=flightAt(plan,x,y,z);
 // One footfall per tread, also at a brisk pace. Never try to sprint
 // at road speed on an 18 cm stair. Manual input still controls travel.
 if(slope)return slope.flight[6]*(run?3.194:2.364);
 return run?3.67:1.31;
}
