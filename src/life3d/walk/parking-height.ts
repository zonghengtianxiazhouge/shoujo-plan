// Surveyed drive coordinates, Y-up metres. See grain_parking.PROFILES.
// The new slab covers the old dry-bed lip only within its own footprint.
const redCos=Math.cos(2.25259),redSin=Math.sin(2.25259);
const blueCos=Math.cos(-1.143),blueSin=Math.sin(-1.143);

export function parkingHeight(x:number,z:number,h:number){
 if(h>=.114||h<-.11)return h;
 const red=z>100;
 const dx=x+(red?616.74477:643.45957),dz=z-(red?135.04558:63.35913);
 if(Math.abs(dx)>4.11||Math.abs(dz)>4.11)return h;
 const c=red?redCos:blueCos,s=red?redSin:blueSin;
 const u=dx*c-dz*s,v=dx*s+dz*c;
 const level=red?.114:.011,end=red?3.237:3.037,toe=red?3.863:3.330;
 if(Math.abs(u)>1.387||v<-.788||v>toe)return h;
 const top=v<=end?level:level-(level+.005)*(v-end)/(toe-end);
 // Ground still samples the old 9/11 mm drive, even after its visible mesh
 // is replaced. Follow the van's sloping nose where it drops below that pad.
 if(!red&&v>end&&(Math.abs(h-.009)<1e-6||Math.abs(h-.011)<1e-6))return top;
 return Math.max(h,top);
}
