import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix4, Mesh, Vector3,
  type Object3D, type SkinnedMesh } from "three";
import { Guide, samples as sections, type ContactSurface as Surface } from "./hair-motion.ts";

// At the nape the original solid hair is a single shell. Part a second,
// thinner layer above it. The same material and atlas as the shell are used.
// All measurements are in Mio's own unscaled bind coordinates, in metres.
type Sample={bind:Vector3;point:Vector3};
const steps=36,ring=10;
const sat=(a:number)=>Math.min(1,Math.max(0,a));
const ease=(a:number)=>sat(a)**2*(3-2*sat(a));
const pi=Math.PI;
const profile=Array.from({length:ring},(_,i)=>{
  const u=i*2*pi/ring;
  return {x:Math.cos(u),y:Math.sin(u)};
});

// x of root and tip, length, half width, lift, sideways arc, section
// orienter (0=back, 1=flank, 2=lock falling on the shoulder).
const layers=[
  [ .012, .079,.367,.011,.013,-.007,0],
  [ .059, .035,.431,.009,.012, .023,0],
  [ .083, .136,.392,.012,.020,-.006,0],
  [ .112, .118,.424,.008,.023, .015,1],
  [ .129, .149,.383,.014,.014,-.006,1],
  [ .122, .138,.339,.012,.019, .012,2],
  [ .126, .142,.294,.007,.032, .014,2],
  [ .130, .141,.404,.0037,.028, .012,2],
] as const;
const guide=()=>({current:new Vector3(),
  refs:[] as {v:Sample;w:number}[]});
class Fly extends Guide {
  readonly axis=new Vector3();
  readonly path=Array.from({length:sections},guide);
  readonly sign:number;
  readonly radius:number;
  readonly raise:number;
  readonly phase:number;
  readonly kind:number;
  constructor(vertices:Sample[],index:number,side:number){
    const [from,to,len,width,lift,bow,kind]=layers[index]!;
    super(width*.83,.98+.18*Math.sin(index*1.815+side),true);
    this.sign=side;
    this.radius=width;this.raise=lift;
    this.phase=index*2.4+side*.78;this.kind=kind;
    for(let j=0;j<sections;j++){
      const t=j/(sections-1);
      const y=1.245-(len+.012*Math.sin(this.phase))*t;
      const arc=bow*Math.sin(pi*t)+.009*Math.sin(this.phase+t*5);
      const x=Math.min(.148,Math.max(.003,from+(to-from)*t+arc));
      const edge=x/.15;
      const z=-.132-.039*ease((1.174-y)/.29)+.046*edge**2+.039*edge**8;
      const goal=kind===2?-.035-.031*t:kind===1?z+.014:z;
      let sum=0;
      const a=this.path[j]!;
      for(const v of vertices){
        const d=v.bind,dy=d.y-y,dx=d.x-.00335-x*side,dz=d.z-goal;
        if(Math.abs(dy)>.038||Math.abs(dx)>.044||Math.abs(dz)>.048)continue;
        const w=Math.exp(-.5*((dx/.012)**2+(dy/.014)**2+(dz/.012)**2));
        if(w<.008)continue;
        a.refs.push({v,w});sum+=w;
      }
      if(!sum)throw Error("No back-hair anchor for strand "+index+" side "+side+" at "+j);
      for(const ref of a.refs)ref.w/=sum;
    }
  }
}
// Interpolate the guide without leaving sharp elbows at the old hair joints.
function spline(curve:Fly["path"],t:number,out:Vector3){
  const f=t*(sections-1),i=Math.min(sections-2,Math.floor(f)),u=f-i;
  const a=curve[Math.max(0,i-1)]!.current,b=curve[i]!.current,
    c=curve[i+1]!.current,d=curve[Math.min(sections-1,i+2)]!.current;
  const u2=u*u,u3=u2*u;
  return out.copy(a).multiplyScalar(u2-.5*(u+u3))
    .addScaledVector(b,1-2.5*u2+1.5*u3).addScaledVector(c,.5*u+2*u2-1.5*u3)
    .addScaledVector(d,.5*(u3-u2));
}
export class Layers {
  readonly strands:Fly[]=[];
  private group:Mesh;
  private pos:BufferAttribute;
  private normals:BufferAttribute;
  private inv=new Matrix4();
  private q=new Vector3();
  private d=new Vector3();
  private axis=new Vector3();
  private N=new Vector3();
  private R=new Vector3();
  private T=new Vector3();
  private center=new Vector3();
  private host:Object3D;
  constructor(vertices:Sample[],mesh:SkinnedMesh){
    const indices:number[]=[],uv:number[]=[];
    for(const side of [-1,1])for(let k=0;k<layers.length;k++){
      const s=new Fly(vertices,k,side);this.strands.push(s);
      for(let j=0;j<=steps;j++){
        const offset=uv.length/2,t=j/steps;
        for(let i=0;i<ring;i++){
          const u=i/ring*2*pi;
          uv.push(.3255+.0062*Math.cos(u)+.0012*Math.sin(s.phase+t*4),.773-.077*t);
          if(j){
            const a=offset+i,b=offset+(i+1)%ring;
            indices.push(a-ring,b-ring,a,a,b-ring,b);
          }
        }
      }
    }
    const count=uv.length/2,g=new BufferGeometry();
    this.pos=new BufferAttribute(new Float32Array(count*3),3).setUsage(DynamicDrawUsage);
    this.normals=new BufferAttribute(new Float32Array(count*3),3).setUsage(DynamicDrawUsage);
    g.setAttribute("position",this.pos);
    g.setAttribute("_mio_rest",this.pos);
    g.setAttribute("normal",this.normals);
    g.setAttribute("uv",new BufferAttribute(new Float32Array(uv),2));
    g.setAttribute("_mio_panel",new BufferAttribute(new Float32Array(count).fill(5),1));
    g.setIndex(indices);
    this.group=new Mesh(g,mesh.material);
    this.group.name="Mio_Overlocks";
    this.group.frustumCulled=false;
    this.group.castShadow=this.group.receiveShadow=true;
    this.group.visible=false;
    this.host=mesh.parent!;
    this.host.add(this.group);
  }
  reset(){
    this.group.visible=false;
  }
  prepare(f:Surface,lean:number,m:SkinnedMesh){
    this.group.visible=true;
    this.group.material=m.material;
    this.host.updateWorldMatrix(true,false);
    this.inv.copy(this.host.matrixWorld).invert();
    for(const s of this.strands){
      const side=s.sign;
      const nx=s.kind===2?.91:s.kind===1?.79:.37;
      const nz=s.kind===2?-.38:s.kind===1?.61:.94;
      s.axis.copy(f.back).multiplyScalar(nz).addScaledVector(f.x,side*nx).normalize();
      for(let j=0;j<sections;j++){
        const a=s.path[j]!,t=j/(sections-1),root=ease(t/.38),swing=ease(t);
        const p=a.current.setScalar(0);
        for(const {v,w} of a.refs)p.addScaledVector(v.point,w);
        const off=(root*(s.raise*(.85+.35*Math.sin(pi*t))+.002))-.014*(1-root);
        p.addScaledVector(s.axis,off);
        p.addScaledVector(f.x,side*swing*(.010*Math.sin(s.phase+t*4)+.006));
        if(s.kind===2){
          const slip=lean*ease((t-.13)/.61);
          const fall=side===-1?.96:.45;
          p.addScaledVector(f.back,-fall*slip*(.038+.022*Math.sin(s.phase)));
          p.addScaledVector(f.up,-.016*slip);
          p.addScaledVector(f.x,side*.012*slip*Math.sin(t*pi));
          p.y-=lean*ease(t/.25)*(.008+.006*Math.cos(s.phase))*fall;
        }
        const c=p;
        if(t>.09){
          const rel=this.q.subVectors(c,f.o),x=rel.dot(f.x);
          const min=f.surface(x,rel.dot(f.up));
          const reach=min+.011-rel.dot(f.back);
          if(reach>0)c.addScaledVector(f.back,reach*ease((t-.09)/.18));
        }
      }
      // Tension along each lock, leaving the hidden root pinned.
      for(let k=0;k<3;k++){
        for(let j=1;j<sections-1;j++){
          const p=s.path[j]!.current;
          this.q.addVectors(s.path[j-1]!.current,s.path[j+1]!.current).multiplyScalar(.5);
          p.lerp(this.q,.39);
        }
      }
      for(let j=0;j<sections;j++){
        const p=s.path[j]!.current;
        if(j>0&&j<6)f.collar(p,s.radius+.008,lean*ease(j/1.8));
        s.points[j]!.p.copy(p);
      }
    }
  }
  draw(f:Surface,lean:number,weight:number){
    let ix=0;
    for(const s of this.strands){
      for(let j=0;j<sections;j++){
        const g=s.points[j]!,p=s.path[j]!.current.copy(g.p).add(g.offset);
        if(j>0&&j<6)f.collar(p,s.radius+.004,lean*ease(j/1.8));
        if(j>=3){
          const rel=this.q.subVectors(p,f.o);
          const push=f.surface(rel.dot(f.x),rel.dot(f.up))+.006+g.radius-rel.dot(f.back);
          if(push>0)p.addScaledVector(f.back,push);
        }
        if(weight<1)p.addScaledVector(s.axis,(weight-1)*(s.raise+.006));
        p.applyMatrix4(this.inv);
      }
      this.axis.copy(s.axis).transformDirection(this.inv);
      for(let j=0;j<=steps;j++){
        const t=j/steps,c=spline(s.path,t,this.center);
        const prev=spline(s.path,Math.max(0,t-.009),this.q);
        const next=spline(s.path,Math.min(1,t+.009),this.d);
        const z=this.T.subVectors(next,prev).normalize();
        const r=this.R.crossVectors(this.axis,z).normalize();
        const n=this.N.crossVectors(z,r).normalize();
        const w=weight*s.radius*(.55+.45*ease(t/.23))*(1-.995*ease((t-.38)/.63))**.59;
        for(let i=0;i<ring;i++){
          const {x,y}=profile[i]!;
          const p=this.q.copy(c).addScaledVector(r,x*w).addScaledVector(n,y*w*.38);
          // Analytic ellipse normals keep a continuous highlight at the tip.
          const normal=this.d.copy(r).multiplyScalar(x*.38).addScaledVector(n,y).normalize();
          this.pos.setXYZ(ix,p.x,p.y,p.z);
          this.normals.setXYZ(ix++,normal.x,normal.y,normal.z);
        }
      }
    }
    this.pos.needsUpdate=this.normals.needsUpdate=true;
  }
}
