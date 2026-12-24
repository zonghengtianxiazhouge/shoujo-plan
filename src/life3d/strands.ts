import { Back } from "./hair-contact.ts";
import { Layers } from "./hair-layers.ts";
import { Matrix4, SkinnedMesh, Vector3, type Object3D } from "three";
import type { Posture } from "./catalog.ts";
import { HairMotion, Guide } from "./hair-motion.ts";

const clamp=(t:number,a=0,b=1)=>Math.min(b,Math.max(a,t));
function smooth(t:number){const u=clamp(t);return u*u*(3-2*u);}
const mix=(a:number,b:number,f:number)=>a+(b-a)*f;
const mid=.00335;
// Below 88 cm the 08 mesh still has 17 separate tips; two pairs join above it.
const tipLine=.87;

class Sample {
  readonly bind=new Vector3();
  readonly point=new Vector3();
  readonly joints:Matrix4[]=[];
  readonly weights:number[]=[];
  readonly id:number;
  constructor(id:number,m:SkinnedMesh,matrices:Matrix4[]){
    this.id=id;
    this.bind.fromBufferAttribute(m.geometry.attributes.position!,id);
    this.fit(m,matrices);
  }
  fit(m:SkinnedMesh,matrices:Matrix4[]){
    const a=m.geometry.attributes,id=this.id;
    this.joints.length=this.weights.length=0;
    for(let k=0;k<4;k++){
      const w=a.skinWeight!.getComponent(id,k);
      if(w>0){
        this.weights.push(w);
        this.joints.push(matrices[a.skinIndex!.getComponent(id,k)]!);
      }
    }
  }
  // Clothing samples only need a point. Avoid building and inverting a
  // skinning matrix per cloth vertex.
  sample(coat:SkinnedMesh){
    // Clothing has already been solved. Sample the moved knit, not the
    // reference mesh from before it took the same gust.
    const {x,y,z}=this.bind.fromBufferAttribute(coat.geometry.attributes.position!,this.id);
    let a=0,b=0,c=0;
    for(let i=0;i<this.weights.length;i++){
      const e=this.joints[i]!.elements,w=this.weights[i]!;
      a+=(e[0]*x+e[4]*y+e[8]*z+e[12])*w;
      b+=(e[1]*x+e[5]*y+e[9]*z+e[13])*w;
      c+=(e[2]*x+e[6]*y+e[10]*z+e[14])*w;
    }
    return this.point.set(a,b,c);
  }
}

// Hair is a single surface at the nape. Below the shoulder blades there
// are already separate locks. Weld UV duplicates only for the simulation.
class End {
  v:StrandVertex|undefined;
  parent:End=this;
  readonly n=new Vector3();
  lane=-1;
  find():End{return this.parent===this?this:this.parent.find();}
}
class StrandVertex extends Sample {
  readonly transform=new Matrix4();
  pose(){
    const e=this.transform.elements;
    e.fill(0);
    for(let i=0;i<this.weights.length;i++){
      const b=this.joints[i]!.elements,w=this.weights[i]!;
      for(let k=0;k<16;k++)e[k]=e[k]!+w*b[k]!;
    }
    return this.point.copy(this.bind).applyMatrix4(this.transform);
  }
  readonly normal=new Vector3();
  readonly end:End;
  readonly flow=new Vector3();
  lane=0;
  next=0;
  blend=0;
  amount=0;
  mobility=0;
  pressure=0;
  recess=0;
  row=0;
  frac=0;
  constructor(id:number,m:SkinnedMesh,matrices:Matrix4[],end:End){
    super(id,m,matrices);this.end=end;
    this.normal.fromBufferAttribute(m.geometry.attributes.normal!,id);
    const q=clamp((1.225-this.bind.y)/.047,0,8.999);
    this.row=Math.floor(q);this.frac=q-this.row;
    this.amount=smooth((1.232-this.bind.y)/.144);
    this.recess=.072*(1-smooth((this.amount-.12)/.69));
    this.mobility=this.amount>0?1:smooth((1.318-this.bind.y)/.09)*smooth((-this.bind.z-.014)/.049);
  }
}
class Lock extends Guide {
  constructor(id:number,front=false){
    super(front?.008:.017,(front?1.21:.98)+.15*Math.sin(id*1.79+1.8),false);
    this.front=front;
  }
  readonly center=new Vector3();
  count=0;
  phase=0;
  open=0;
  length=0;
  sum(v:StrandVertex,weight:number){
    if(!weight)return;
    const a=this.points[v.row]!,b=this.points[v.row+1]!;
    a.mass+=weight*(1-v.frac);b.mass+=weight*v.frac;
    a.p.addScaledVector(v.point,weight*(1-v.frac));
    b.p.addScaledVector(v.point,weight*v.frac);
  }
  bend(d:Vector3,v:StrandVertex,weight:number){
    if(!weight)return;
    const a=this.points[v.row]!,b=this.points[v.row+1]!;
    d.addScaledVector(a.offset,weight*(1-v.frac));
    d.addScaledVector(b.offset,weight*v.frac);
  }
}
const key=(x:number,y:number,z:number)=>Math.round(x*1e6)+":"+Math.round(y*1e6)+":"+Math.round(z*1e6);

export class Strands {
  private layers:Layers|undefined;
  private mesh:SkinnedMesh|undefined;
  enabled=true;
  private applied:SkinnedMesh|undefined;
  private fitted:SkinnedMesh|undefined;
  private coat:Sample[]=[];
  private shirt:Sample[]=[];
  private sides:StrandVertex[]=[];
  private surface:StrandVertex[]=[];
  private sideLocks=[new Lock(0,true),new Lock(1,true)];
  private vertices:StrandVertex[]=[];
  private triangles:StrandVertex[]=[];
  private spine:{a:StrandVertex;b:StrandVertex;v:StrandVertex;sub:Vector3;t:number;k:number;goal:Vector3}[]=[];
  private links:{a:StrandVertex;b:StrandVertex;length:number;allowance:number;aShare:number;bShare:number}[]=[];
  private matrices:Matrix4[]=[];
  private locks:Lock[]=[];
  private guides:Guide[]=[];
  private motion=new HairMotion();
  private field=new Back();
  private q=new Vector3();
  private a=new Vector3();
  private b=new Vector3();
  private n=new Vector3();
  private old=new Vector3();
  private tilt=0;
  constructor(root:Object3D){
    const m=root.getObjectByName("Mio_Mesh")?.children.find((v):v is SkinnedMesh=>
      v instanceof SkinnedMesh&&v.geometry.getAttribute("position").count===35771);
    if(!m||!m.skeleton.getBoneByName("hairmantleL"))return;
    const geom=m.geometry,attr=geom.attributes;
    const rear=m.skeleton.bones.map(b=>/^(hairback(upper|lower)|hair(mantle|cascade)[LR]|fall[LR])$/.test(b.name));
    const front=m.skeleton.bones.map(b=>/^(hair(front|temple|flow|collar)|tip)/.test(b.name));
    const ends=new Map<string,End>(),map=new Map<number,StrandVertex>();
    this.matrices=m.skeleton.bones.map(()=>new Matrix4());
    for(let i=0;i<attr.position!.count;i++){
      const pos=attr.position!,x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      const panel=attr._mio_panel!.getX(i);
      if((panel===1||panel===2)&&Math.abs(x-mid)<.196&&(z<.019||y>1.016&&panel===2)&&y>.731&&y<1.205){
        this.coat.push(new Sample(i,m,this.matrices));
      }
      if(panel===1&&Math.abs(x-mid)<.142&&y>.832&&y<1.165&&z>=.018)this.shirt.push(new Sample(i,m,this.matrices));
      if(y<.76||y>1.372)continue;
      const side=z>.050&&y<1.187;
      if(!side&&z>.018)continue;
      const bones=side?front:rear;
      let w=0;
      for(let j=0;j<4;j++)if(bones[attr.skinIndex!.getComponent(i,j)!])w+=attr.skinWeight!.getComponent(i,j);
      if(w<=.002&&!(panel===5&&y>1.232&&z<-.010))continue;
      const k=key(x,y,z);
      if(!ends.has(k))ends.set(k,new End());
      const v=new StrandVertex(i,m,this.matrices,ends.get(k)!);
      v.end.v??=v;
      if(side){
        const along=clamp((1.178-y)/.0284,0,8.999);
        v.row=Math.floor(along);v.frac=along-v.row;
        v.amount=v.mobility=smooth((1.174-y)/.139);v.lane=x<mid?0:1;
        this.sides.push(v);
      }else this.vertices.push(v);
      map.set(i,v);
    }
    this.surface=[...this.vertices,...this.sides];
    const index=geom.index!,edges=new Set<number>();
    const edge=(v:StrandVertex,u:StrandVertex)=>{
      const a=v.end.v!,b=u.end.v!;
      const key=Math.min(a.id,b.id)*geom.attributes.position!.count+Math.max(a.id,b.id);
      if(edges.has(key))return;
      edges.add(key);
      const length=a.bind.distanceTo(b.bind);
      const ma=a.mobility,mb=b.mobility;
      if(length<.006||!(ma+mb))return;
      const k=.91/Math.max(1,ma+mb);
      // Close neighbours on opposite faces of the same lock must retain
      // their thickness, even when the underside bears on a shoulder.
      const span=Math.hypot(a.bind.x-b.bind.x,a.bind.y-b.bind.y);
      const allowance=.076*length+.22*span;
      this.links.push({a,b,length,allowance,aShare:ma*k,bShare:mb*k});
    };
    for(let i=0;i<index.count;i+=3){
      const a=map.get(index.getX(i)),b=map.get(index.getX(i+1)),c=map.get(index.getX(i+2));
      if(!a||!b||!c)continue;
      this.triangles.push(a,b,c);
      if(a.bind.z>.05)continue;
      edge(a,b);edge(b,c);edge(c,a);
      if(Math.max(a.bind.y,b.bind.y,c.bind.y)<tipLine){
        const root=a.end.find();
        b.end.find().parent=root;c.end.find().parent=root;
      }
    }
    // Resolve short edges across the thickness last.
    this.links.sort((a,b)=>b.length-a.length);
    const tips=new Map<End,Lock>();
    for(const v of this.vertices)if(v.bind.y<tipLine){
      const e=v.end.find();
      if(!tips.has(e))tips.set(e,new Lock(tips.size));
      const l=tips.get(e)!;l.center.add(v.bind);l.count++;
    }
    const parts=[...tips].filter(([,l])=>l.count>2);
    if(parts.length<4)return;
    for(const [,l] of parts)l.center.divideScalar(l.count);
    parts.sort((a,b)=>a[1].center.x-b[1].center.x);
    for(const [tip,l] of parts){
      const id=tip.lane=this.locks.length;
      l.phase=id*2.4+.56;
      l.open=Math.sin(id*1.79+1.8);
      l.length=Math.cos(id*2.17);
      this.locks.push(l);
    }
    for(const v of this.vertices){
      const tip=v.end.find().lane;
      if(tip>=0){v.lane=tip;v.next=tip;continue;}
      let d1=Infinity,d2=Infinity;
      for(let j=0;j<this.locks.length;j++){
        const c=this.locks[j]!.center;
        const dist=(v.bind.x-c.x)**2+.48*(v.bind.z-c.z)**2;
        if(dist<d1){
          v.next=v.lane;d2=d1;v.lane=j;d1=dist;
        }else if(dist<d2){v.next=j;d2=dist;}
      }
      v.blend=(d1+.00009)/(d1+d2+.00018);
    }
    // The old skin changes from scalp to cape in very few rows. Use
    // paired neighbours along the growth direction to round that hinge.
    const nape=this.vertices.filter(v=>v.bind.y>1.025&&v.bind.z<-.015&&v.end.v===v);
    for(const v of nape){
      const p=v.bind;
      if(p.y<1.093||p.y>=1.318||!v.mobility)continue;
      let a:StrandVertex|undefined,b:StrandVertex|undefined,above=.0014,below=.0014;
      for(const u of nape){
        const dy=u.bind.y-p.y;
        if(Math.abs(dy)<.021||Math.abs(dy)>.080)continue;
        const score=(u.bind.x-p.x)**2+(u.bind.z-p.z)**2+(.046-Math.abs(dy))**2;
        if(dy>0&&score<above){a=u;above=score;}
        if(dy<0&&score<below){b=u;below=score;}
      }
      if(!a||!b)continue;
      const t=(p.y-a.bind.y)/(b.bind.y-a.bind.y);
      const sub=p.clone().sub(a.bind.clone().lerp(b.bind,t));
      this.spine.push({a,b,v,t,sub,goal:new Vector3(),k:.62*smooth((p.y-1.093)/.088)*v.mobility});
    }
    this.mesh=m;this.fitted=m;
  }
  private restore(){
    if(!this.applied)return;
    const {position,normal}=this.applied.geometry.attributes;
    for(const v of this.surface){
      position!.setXYZ(v.id,v.bind.x,v.bind.y,v.bind.z);
      normal!.setXYZ(v.id,v.normal.x,v.normal.y,v.normal.z);
    }
    position!.needsUpdate=normal!.needsUpdate=true;
    this.applied=undefined;
  }
  private reset(){
    this.layers?.reset();
    this.motion.clear();
  }
  clear(){this.restore();this.reset();}
  status(){
    return {vertices:this.vertices.length,coat:this.coat.length,locks:this.locks.length,
      tilt:this.tilt,mesh:this.applied?.name,total:this.guides.length,contacts:this.motion.contacts,pairs:this.motion.pairs};
  }
  private drape(v:StrandVertex){
    const f=this.field,p=this.q.subVectors(v.point,f.o);
    let x=p.dot(f.x),h=p.dot(f.up),d=p.dot(f.back);
    const {x:bx,y,z}=v.bind;
    const side=bx-mid,r=Math.abs(side)/.15;
    const u=smooth((1.137-y)/.334),tips=smooth((.945-y)/.145);
    const s=v.amount,lean=this.tilt;
    const a=this.locks[v.lane]!,b=this.locks[v.next]!;
    const phase=mix(Math.sin(a.phase),Math.sin(b.phase),v.blend);
    const open=mix(a.open,b.open,v.blend);
    const wave=mix(a.length,b.length,v.blend);

    const spread=(.111+.015*lean)*u;
    x=mix(x,side,.61*lean*s)+spread*side+.011*tips*open+.006*u*phase;
    const flank=smooth((Math.abs(x)-.085)/.084);
    const width=(.012*lean*s+.004*u)*flank;
    x-=Math.sign(x)*width*.74;
    const lift=y-1.152+.027*lean+.005*r*r;
    h=mix(h,lift,lean*s)+.012*tips*wave;
    const depth=f.surface(x,h);
    const chord=f.surface(x*.89,h);
    const sling=mix(depth,chord,.74*flank);
    // Distance from the underside in the rest silhouette. Preserve the
    // original layers instead of flattening all the hair onto the cloth.
    const underside=.100+.023*smooth((1.125-y)/.16)-.064*r*r;
    const layer=clamp((-z-underside)*.80,-.003,.047);
    const roll=.015*(1-smooth((1.165-y)/.135));
    const padding=.008+layer+roll+.004*flank;
    const settle=lean*smooth((1.216-y)/.127);
    d=mix(d,sling+padding,settle);
    d+=s*(.005*phase+.009*open*u+.013*phase*tips);
    d=Math.max(d,mix(d,depth+.004,s*lean));
    v.point.copy(f.o).addScaledVector(f.x,x).addScaledVector(f.up,h).addScaledVector(f.back,d);
    if(y<1.25){a.sum(v,1-v.blend);b.sum(v,v.blend);}
  }
  // Alternate contact and stretch so the mesh can slide around the
  // shoulder. A single final clamp crushes neighbouring rows together.
  private contact(clearance:number){
    const f=this.field;
    for(const v of this.vertices){
      v.pressure=0;
      if(v.end.v!==v||!v.amount)continue;
      if(this.tilt&&v.bind.y>1.004)f.collar(v.point,clearance,smooth((1.232-v.bind.y)/.033)*this.tilt);
      if(v.amount<=.12)continue;
      const p=this.q.subVectors(v.point,f.o);
      const gap=f.surface(p.dot(f.x),p.dot(f.up))+.005-p.dot(f.back);
      // A sloping floor at the neckline, rather than repeatedly pushing
      // the lower scalp up against a projection of the back.
      if(gap>v.recess)v.pressure=gap-v.recess;
    }
    for(let i=0;i<2;i++)for(const {a,b,allowance} of this.links){
      const d=a.pressure-b.pressure;
      if(d>allowance)b.pressure=a.pressure-allowance;
      else if(d < -allowance)a.pressure=b.pressure-allowance;
    }
    for(const v of this.vertices){
      if(v.pressure>0)v.point.addScaledVector(f.back,v.pressure*v.mobility);
    }
  }
  // Project over-stretched or folded links back towards their authored
  // length. Points at the scalp remain fixed. UV copies use one solution.
  private tension(){
    const q=this.q;
    for(let pass=0;pass<4;pass++){
      for(const e of this.spine){
        const {sub,goal,v}=e,mat=v.transform;
        goal.copy(sub).applyMatrix4(mat).sub(this.a.setFromMatrixPosition(mat));
        goal.addScaledVector(e.a.point,1-e.t).addScaledVector(e.b.point,e.t);
      }
      for(const e of this.spine)e.v.point.lerp(e.goal,e.k);
    }
    for(let pass=0;pass<6;pass++){
      if(pass===0||pass===3)this.contact(.004);
      for(const l of this.links){
        const a=l.a.point,b=l.b.point;
        const d=q.subVectors(b,a).lengthSq(),len=l.length;
        if(d>(1.105*len)**2)q.multiplyScalar(1-1.105*len/Math.sqrt(d));
        else if(d<(.87*len)**2&&d>(.35*len)**2)q.multiplyScalar(.76*(1-.87*len/Math.sqrt(d)));
        else if(d<=(.35*len)**2){
          // A fully folded edge has no reliable direction. Use the posed
          // rest tangent instead of inflating the fold along a noisy normal.
          const ref=this.a.subVectors(l.b.bind,l.a.bind).transformDirection(l.a.transform);
          q.addScaledVector(ref,-len).multiplyScalar(.72*(1-d/(.87*len)**2));
        }else continue;
        a.addScaledVector(q,l.aShare);
        b.addScaledVector(q,-l.bShare);
      }
    }
  }
  private simulate(dt:number,time:number,air:number,m:SkinnedMesh){
    const f=this.field;
    if(!this.layers){
      this.layers=new Layers(this.vertices,m);
      this.guides=[...this.locks,...this.layers.strands,...this.sideLocks];
    }
    for(const l of this.sideLocks)for(const a of l.points){a.mass=0;a.p.setScalar(0);}
    for(const v of this.sides){
      v.pose();v.end.n.setScalar(0);
      this.sideLocks[v.lane]!.sum(v,1);
    }
    for(const l of [...this.locks,...this.sideLocks])for(let i=0;i<l.points.length;i++){
      const a=l.points[i]!;
      if(a.mass)a.p.divideScalar(a.mass);
      else a.p.copy(i?l.points[i-1]!.p:f.o).addScaledVector(f.up,-.047);
    }
    this.layers.prepare(f,this.tilt,m);
    this.motion.step(this.guides,f,dt,time,air);
  }
  update(dt:number,time:number,posture:Posture,air:number,clip:string,snap:boolean,physics:boolean){
    const m=this.mesh;
    if(!m||!this.enabled||!physics||posture==="lie"){
      if(this.applied)this.clear();
      return;
    }
    const target=m.visible?m:m.parent!.getObjectByName("pajama_preserved_head_hair");
    if(!(target instanceof SkinnedMesh)||!target.visible){this.clear();return;}
    if(this.applied!==target){this.restore();snap=true;}
    if(!snap&&dt===0)return;
    if(snap||dt>.16){this.reset();dt=0;}
    this.applied=target;
    const sk=m.skeleton;
    sk.bones[0]!.updateWorldMatrix(true,true);
    for(let i=0;i<sk.bones.length;i++){
      this.matrices[i]!.multiplyMatrices(sk.bones[i]!.matrixWorld,sk.boneInverses[i]!).multiply(m.bindMatrix);
    }
    const f=this.field;f.begin(m);
    // Ease back to the authored pillow contact in both directions.
    const weight=clip==="lie_down"||clip==="get_up"?smooth((f.up.y-.60)/.34):1;
    if(weight===0){this.clear();return;}
    this.tilt=smooth((f.back.y-.08)/.43);
    const top=m.visible?m:m.parent!.getObjectByName("pajama_top");
    if(top instanceof SkinnedMesh&&top!==this.fitted){
      // The sleepwear hem has a different fit and different hip weights.
      for(const v of this.coat)v.fit(top,this.matrices);
      for(const v of this.shirt)v.fit(top,this.matrices);
      this.fitted=top;
    }
    for(const c of this.coat)f.add(c.sample(this.fitted!));
    for(const c of this.shirt)f.addFront(c.sample(this.fitted!));
    f.bridge();
    for(const l of this.locks)for(const a of l.points){a.mass=0;a.p.setScalar(0);}
    for(const v of this.vertices){v.pose();this.drape(v);v.end.n.setScalar(0);}
    this.simulate(dt,time,air,target);
    for(const v of this.vertices){
      const d=v.flow.setScalar(0);
      this.locks[v.lane]!.bend(d,v,1-v.blend);
      this.locks[v.next]!.bend(d,v,v.blend);
      v.point.addScaledVector(d,v.amount);
    }
    this.tension();
    this.contact(.003);
    for(const v of this.vertices)if(v.end.v!==v)v.point.copy(v.end.v!.point);
    for(const v of this.sides){
      const d=v.flow.setScalar(0);
      this.sideLocks[v.lane]!.bend(d,v,1);
      d.clampLength(0,.017);
      f.forelock(v.point,d);
      v.point.addScaledVector(d,v.amount);
    }
    this.layers!.draw(f,this.tilt,weight);
    this.commit(target,weight);
  }
  private commit(target:SkinnedMesh,weight:number){
    // Rebuild the surface normals across UV seams. Convert back through
    // each vertex's own blend so shadow, color and depth passes still agree.
    for(let i=0;i<this.triangles.length;i+=3){
      const a=this.triangles[i]!,b=this.triangles[i+1]!,c=this.triangles[i+2]!;
      const n=this.n.crossVectors(this.a.subVectors(b.point,a.point),this.b.subVectors(c.point,a.point));
      a.end.n.add(n);b.end.n.add(n);c.end.n.add(n);
    }
    const {position,normal}=target.geometry.attributes;
    for(const v of this.surface){
      if(!v.mobility)continue;
      const inv=v.transform.invert();
      const p=this.q.copy(v.point).applyMatrix4(inv);
      if(weight<1)p.lerp(v.bind,1-weight);
      position!.setXYZ(v.id,p.x,p.y,p.z);
      const n=this.n.copy(v.end.n).transformDirection(inv);
      this.old.copy(v.normal).lerp(n,.90*v.mobility*weight).normalize();
      normal!.setXYZ(v.id,this.old.x,this.old.y,this.old.z);
    }
    position!.needsUpdate=normal!.needsUpdate=true;
  }
}
