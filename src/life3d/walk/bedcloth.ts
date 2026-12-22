import * as T from 'three';

// The writing/housework rig is expressed relative to the toes. The normal
// duvet is lofted, whereas the top of its compressed batting is 430 mm
// above the floor. Store separate pressure and upward travel as morphs on
// the actual mesh, so both the colour pass and the shadow pass see the lift.
export type Bedding={sleep:boolean,press:number,lift:number};
export function duvet(mesh:T.Mesh,sleeping:T.BufferGeometry){
 const atRest=mesh.geometry;
 const positions=atRest.getAttribute('position');
 const down=new Float32Array(positions.count*3);
 const up=new Float32Array(positions.count*3);
 const curve=T.MathUtils.smoothstep;
 for(let i=0;i<positions.count;i++){
  // All four beds have the same orientation and working edge.
  const forward=positions.getX(i)+.82;
  const side=Math.abs(positions.getZ(i)-.08);
  const height=positions.getY(i);
  const inReach=curve(forward,.262,.439)*(1-curve(forward,.717,1.129))*
    (1-curve(side,.264,.476))*curve(height,.35,.421);
  down[3*i+1]=inReach*(.430-height+.071*(height-.481));
  up[3*i+1]=inReach*.094;
 }
 atRest.morphTargetsRelative=true;
 atRest.morphAttributes.position=[new T.BufferAttribute(down,3),new T.BufferAttribute(up,3)];
 mesh.updateMorphTargets();
 const shape=mesh.morphTargetInfluences!;
 return (pose?:Bedding)=>{
  mesh.geometry=pose?.sleep?sleeping:atRest;
  shape[0]=pose?.press??0;
  shape[1]=(pose?.lift??0)/.094;
 };
}
