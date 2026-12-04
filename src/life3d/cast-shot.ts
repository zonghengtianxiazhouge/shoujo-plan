import { PerspectiveCamera, Vector3, type Object3D } from "three";

const up=new Vector3(0,1,0), feet=new Vector3(),head=new Vector3();
const right=new Vector3(),vertical=new Vector3(),out=new Vector3(),centre=new Vector3(),q=new Vector3();
const points:Array<Vector3>=[];
/** Fit the actual observer group, keeping original scene placements and seated heights. */
export function frameCast(camera:PerspectiveCamera,actors:readonly Object3D[],classroom:boolean){
  if(actors.length<2)return 0;
  let count=0;
  for(const actor of actors){
    actor.getWorldPosition(feet);
    const joint=actor.getObjectByName("head");
    if(joint)joint.getWorldPosition(head);else head.copy(feet).addScaledVector(up,1.34);
    for(const y of [feet.y,head.y+.28])for(const x of [-.22,.22])for(const z of [-.12,.12]){
      const p=points[count]??(points[count]=new Vector3());p.set(feet.x+x,y,feet.z+z);count++;
    }
  }
  centre.setScalar(0);for(let i=0;i<count;i++)centre.add(points[i]!);centre.divideScalar(count);
  if(classroom)out.set(1,.21,.42).normalize();
  else out.subVectors(camera.position,centre).setY(.34).normalize();
  right.crossVectors(up,out).normalize();vertical.crossVectors(out,right).normalize();
  camera.fov=51;
  const tan=Math.tan(camera.fov*Math.PI/360);
  let distance=1.3;
  for(let i=0;i<count;i++){
    q.subVectors(points[i]!,centre);
    const padding=Math.max(Math.abs(q.dot(right))/(tan*camera.aspect),Math.abs(q.dot(vertical))/tan);
    distance=Math.max(distance,q.dot(out)+padding*1.12);
  }
  camera.position.copy(centre).addScaledVector(out,distance+.13);camera.lookAt(centre);camera.updateProjectionMatrix();
  return distance+.13;
}
