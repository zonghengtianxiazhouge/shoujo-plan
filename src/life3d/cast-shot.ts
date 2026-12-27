import { PerspectiveCamera, Vector3, type Object3D } from "three";

const up=new Vector3(0,1,0), feet=new Vector3(),head=new Vector3();
const right=new Vector3(),vertical=new Vector3(),out=new Vector3(),centre=new Vector3(),q=new Vector3();
const points:Array<Vector3>=[];

// Don't dolly the whole group on every breath. Keep a 5 mm dead band
// inside the 28 cm headroom, tracking the edge continuously beyond it.
// This guides the camera only; neither the actual pose nor any camera
// matrix used to draw or reflect it is rounded.
export class CastTripod {
  private poles:{id:number;base:Vector3;y:number}[]=[];
  reset(){this.poles.length=0;}
  group(actors:readonly Object3D[]){
    if(this.poles.length!==actors.length||actors.some((a,i)=>a.id!==this.poles[i]!.id))this.reset();
  }
  height(index:number,actor:Object3D,base:Vector3,y:number){
    const pole=this.poles[index]??(this.poles[index]={id:actor.id,base:base.clone(),y});
    if(!pole.base.equals(base)){
      pole.base.copy(base);
      pole.y=y;
    }else pole.y=Math.max(y-.005,Math.min(y+.005,pole.y));
    return pole.y;
  }
}

/** Fit the actual observer group, keeping original scene placements and seated heights. */
export function frameCast(camera:PerspectiveCamera,actors:readonly Object3D[],classroom:boolean,maxDistance=Infinity,tripod?:CastTripod){
  tripod?.group(actors);
  if(actors.length<2)return 0;
  let count=0;
  for(let i=0;i<actors.length;i++){
    const actor=actors[i]!;
    actor.getWorldPosition(feet);
    const joint=actor.getObjectByName("head");
    if(joint)joint.getWorldPosition(head);else head.copy(feet).addScaledVector(up,1.34);
    const eye=tripod?tripod.height(i,actor,feet,head.y):head.y;
    for(const y of [feet.y,eye+.28])for(const x of [-.22,.22])for(const z of [-.12,.12]){
      const p=points[count]??(points[count]=new Vector3());p.set(feet.x+x,y,feet.z+z);count++;
    }
  }
  centre.setScalar(0);for(let i=0;i<count;i++)centre.add(points[i]!);centre.divideScalar(count);
  if(classroom)out.set(1,.21,.42).normalize();
  else out.subVectors(camera.position,centre).setY(.34).normalize();
  if(maxDistance<Infinity&&camera.aspect<1){
    out.y+=(1-camera.aspect)*.84;out.normalize();
  }
  right.crossVectors(up,out).normalize();vertical.crossVectors(out,right).normalize();
  camera.fov=51;
  const tan=Math.tan(camera.fov*Math.PI/360);
  let distance=1.3,halfAngle=tan;
  for(let i=0;i<count;i++){
    q.subVectors(points[i]!,centre);
    const padding=Math.max(Math.abs(q.dot(right))/(tan*camera.aspect),Math.abs(q.dot(vertical))/tan);
    const depth=q.dot(out);
    distance=Math.max(distance,depth+padding*1.12);
    if(maxDistance<Infinity)halfAngle=Math.max(halfAngle,tan*padding*1.12/(maxDistance-depth));
  }
  // In a narrow aisle, widen the lens instead of backing through furniture.
  distance=Math.min(distance+.13,maxDistance);
  if(halfAngle>tan)camera.fov=360/Math.PI*Math.atan(halfAngle);
  camera.position.copy(centre).addScaledVector(out,distance);camera.lookAt(centre);camera.updateProjectionMatrix();
  return distance;
}
