import { Matrix4, Vector3, type SkinnedMesh } from "three";
import type { Pin } from "./fabric-motion.ts";

const saturate=(x:number)=>Math.max(0,Math.min(1,x));
class Tube {
  readonly a=new Vector3();
  readonly b=new Vector3();
  readonly segment=new Vector3();
  private q=new Vector3();
  private length2=0;
  private from:string;
  private to:string;
  private radius:number;
  constructor(from:string,to:string,radius:number){
    this.from=from;this.to=to;this.radius=radius;}
  pose(m:SkinnedMesh){
    this.a.setFromMatrixPosition(m.skeleton.getBoneByName(this.from)!.matrixWorld);
    this.b.setFromMatrixPosition(m.skeleton.getBoneByName(this.to)!.matrixWorld);
    this.length2=Math.max(1e-10,this.segment.subVectors(this.b,this.a).lengthSq());
  }
  test(v:Pin){
    const d=this.q.subVectors(v.base,this.a);
    d.addScaledVector(this.segment,-saturate(d.dot(this.segment)/this.length2));
    const len=d.length(),gap=Math.max(0,len-this.radius);
    if(len===0||gap>=v.travel||gap>=v.clearance)return;
    v.contact.copy(d).divideScalar(len);
    v.clearance=gap;
  }
}

// Estimate support from the same posed bones and the same tabletop and
// sheet planes the renderer uses. Existing overlaps in the authored pose
// are not explosively "repaired": limit only the extra travel.
export class Supports {
  private thighs=["L","R"].map(s=>new Tube("thigh"+s,"shin"+s,.077));
  private arms=["L","R"].flatMap(s=>[new Tube("upper_arm"+s,"forearm"+s,.057),new Tube("forearm"+s,"hand"+s,.058)]);
  private local=new Matrix4();
  private p=new Vector3();
  private desk:Vector3|undefined;
  hits=0;
  begin(m:SkinnedMesh,world:Matrix4,desk?:Vector3){
    this.hits=0;
    this.local.copy(world).invert();
    this.desk=desk;
    for(const t of this.thighs)t.pose(m);
    for(const t of this.arms)t.pose(m);
  }
  apply(v:Pin,seated:boolean){
    v.clearance=Infinity;v.support=0;
    if(!v.mobility)return;
    const p=this.p.copy(v.base).applyMatrix4(this.local);
    if(v.region==="skirt"){
      for(const a of this.thighs)a.test(v);
      if(seated)v.support=saturate((.476-p.y)/.047);
    }
    if(v.region!=="sleeve")for(const a of this.arms)a.test(v);
    const d=this.desk;
    if(d?.x&&v.region!=="skirt"){
      const lip=d.z?.3506+.1405*p.x:.349;
      const page=Math.abs(p.x)<.136&&Math.abs(p.z-d.y)<.09;
      const y=page?.738:.720;
      const edge=saturate((p.z-lip+.018)/.031);
      v.support=edge*saturate((y+.046-p.y)/.032);
    }
    if(v.clearance<Infinity||v.support>.1)this.hits++;
  }
}
