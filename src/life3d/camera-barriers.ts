import { Mesh, Raycaster, Vector3, type Intersection, type Object3D } from "three";

/** Cheap when idle. Sweep the free lens between its previous and requested eye
 * positions to prevent stepping through authored architecture; not actor collision.
 * Both ray directions cover single-sided meshes viewed from either side. */
export class CameraBarriers {
  private meshes:Mesh[]=[];
  private ray=new Raycaster();
  private direction=new Vector3();
  private hits:Intersection[]=[];
  bind(scene:Object3D,indoors:boolean){
    this.meshes=[];
    if(indoors)scene.traverse(n=>{if(n instanceof Mesh&&/^(Stucco|Ceiling|BathDoor|WindowFrame|Wall|Brick|Concrete|Studio)(?:$|[_\d])/i.test(n.name))this.meshes.push(n);});
  }
  canTravel=(from:Vector3,to:Vector3)=>{
    if(!this.meshes.length)return true;
    const delta=this.direction.subVectors(to,from),length=delta.length();
    if(length<.0001)return true;
    delta.divideScalar(length);
    const ray=this.ray;ray.near=.001;ray.far=length+.035;
    this.hits.length=0;ray.set(from,delta);ray.intersectObjects(this.meshes,false,this.hits);
    if(this.hits.length)return false;
    ray.far=length;ray.set(to,delta.negate());ray.intersectObjects(this.meshes,false,this.hits);
    return !this.hits.length;
  };
}
