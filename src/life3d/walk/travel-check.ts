import type { Vector3 } from "three";

// Sweep the segment, not just its destination: a single step can cross a thin wall.
export function travelCheck(obstructed:(x:number,y:number,z:number,margin:number)=>boolean){
  return (from:Vector3,to:Vector3)=>{
    const n=Math.ceil(from.distanceTo(to)/.054);
    for(let j=1;j<=n;j++){
      const t=j/n;
      if(obstructed(from.x*(1-t)+to.x*t,from.y*(1-t)+to.y*t,from.z*(1-t)+to.z*t,.041))return false;
    }
    return true;
  };
}
