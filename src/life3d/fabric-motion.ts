import { Vector3 } from "three";

export type Region="wing"|"tail"|"skirt"|"knit"|"sleeve";
// Natural angular frequency, damping ratio, wind gain, total travel (m),
// weight under gravity, coupling between neighbouring folds.
const fabrics={
  wing:  [30,.55,139,.011,.14,.21],
  tail:  [21,.47,128,.019,.23,.15],
  skirt: [19,.55,102,.024,.07,.12],
  knit:  [24,.72, 58,.009,.11,.31],
  sleeve:[28,.72, 42,.006,.12,.35],
} as const;

export class Pin {
  readonly base=new Vector3();
  readonly previous=new Vector3();
  readonly normal=new Vector3();
  readonly transport=new Vector3();
  readonly offset=new Vector3();
  readonly velocity=new Vector3();
  readonly start=new Vector3();
  readonly force=new Vector3();
  readonly contact=new Vector3();
  clearance=Infinity;
  support=0;
  friction=0;
  readonly omega:number;
  readonly travel:number;
  readonly mobility:number;
  readonly phase:number;
  readonly region:Region;
  readonly u:number;
  readonly v:number;
  constructor(region:Region,u:number,v:number,free:number){
    this.region=region;this.u=u;this.v=v;
    const [rate,,,reach]=fabrics[region];
    this.phase=5.17*u+v*1.4;
    this.mobility=free;
    this.omega=rate*(1+.23*(1-free)+.068*Math.sin(this.phase));
    this.travel=free*reach;
  }
}

type Seam={a:Pin;b:Pin;warp:number;bend:number;rest:Vector3;length:number;share:number};

// A low-resolution surface in the material coordinates of one garment.
// Every frame the skinned rest surface moves with the character. Integrate
// relative displacement, but keep velocity in world metres per second.
export class Sheet {
  readonly points:Pin[]=[];
  readonly edges:Seam[]=[];
  private d=new Vector3();
  private q=new Vector3();
  private ready=false;
  private tracked=false;
  readonly region:Region;
  readonly columns:number;
  readonly rows:number;
  readonly loop:boolean;
  constructor(region:Region,columns:number,rows:number,
    loop:boolean,free:(u:number,v:number)=>number){
    this.region=region;this.columns=columns;this.rows=rows;this.loop=loop;
    for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
      const u=i/(loop?columns:columns-1),v=j/(rows-1);
      this.points.push(new Pin(region,u,v,free(u,v)));
    }
    const link=(a:Pin,b:Pin,k:number,bend:number)=>{
      if(a.mobility+b.mobility===0)return;
      this.edges.push({a,b,warp:k,bend,rest:new Vector3(),length:0,share:a.mobility/(a.mobility+b.mobility)});
    };
    for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
      const a=this.at(i,j),next=loop||i+1<columns;
      if(next)link(a,this.at(i+1,j),region==="skirt"?.24:.48,.072);
      if(j+1===rows)continue;
      link(a,this.at(i,j+1),.77,.086);
      if(next){
        link(a,this.at(i+1,j+1),.18,.019);
        link(this.at(i+1,j),this.at(i,j+1),.18,.019);
      }
    }
  }
  at(i:number,j:number){return this.points[j*this.columns+(i%this.columns)]!;}
  reset(){this.ready=this.tracked=false;}
  advance(dt:number,time:number,wind:Vector3,seated:boolean){
    const cold=!this.ready;
    if(!cold&&dt<=0)return;
    if(cold){this.ready=true;dt=12/96;}
    const steps=Math.ceil(dt*96),h=dt/steps;
    const [,zeta,gain,,weight,coupling]=fabrics[this.region];
    const skirt=this.region==="skirt",bow=this.region==="tail"||this.region==="wing";
    const drag=bow?.14:skirt?.085:.046;
    for(const a of this.points){
      if(cold){a.velocity.setScalar(0);a.offset.setScalar(0);a.previous.copy(a.base);}
      if(!a.mobility)continue;
      const moving=this.d.subVectors(a.base,a.previous).divideScalar(dt).clampLength(0,3.4);
      // The first moving frame after a seek establishes the velocity of
      // the wearer. It is not an impact from a standing start. Filter the
      // velocity, not the posed mesh, to suppress 24 Hz key boundaries.
      if(!this.tracked){
        a.transport.copy(moving);a.velocity.copy(moving);
      }else a.transport.lerp(moving,1-Math.exp(-dt*42));
      a.previous.copy(a.base);
      // Air pressure has a normal component and weaker tangential drag.
      // A lighter ribbon twists first; a wool sleeve follows much less.
      const flutter=Math.sin(12.7*time-a.phase)+.48*Math.sin(18.3*time+2*a.phase);
      const rel=this.d.copy(wind).addScaledVector(a.transport,bow?-.009:-.005);
      const along=rel.dot(a.normal);
      const flutterScale=bow?.18:skirt?.084:.04;
      a.force.copy(rel).multiplyScalar(.62).addScaledVector(a.normal,
        along*.54+rel.length()*flutter*flutterScale).multiplyScalar(gain);
      a.force.y-=9.81*weight;
      a.force.multiplyScalar(a.mobility);
    }
    for(const e of this.edges)e.length=e.rest.subVectors(e.b.base,e.a.base).length();
    for(let s=0;s<steps;s++){
      for(const a of this.points){
        if(!a.mobility)continue;
        a.start.copy(a.offset);a.friction=0;
        const w=a.omega,damping=2*zeta*w;
        const f=this.d.copy(a.force).addScaledVector(a.offset,-w*w)
          .addScaledVector(a.transport,damping*(1-drag)).addScaledVector(a.velocity,-damping);
        a.velocity.addScaledVector(f,h);
        a.offset.addScaledVector(a.velocity,h).addScaledVector(a.transport,-h);
      }
      // Warp, weft and diagonal constraints preserve the authored folds.
      // Only their extra displacement is smoothed, never the rest pleats.
      for(let pass=0;pass<2;pass++){
        for(const e of this.edges){
          const {a,b,share}=e;
          const shear=this.d.subVectors(b.offset,a.offset);
          const delta=this.q.copy(e.rest).add(shear),len=delta.length();
          if(len<1e-7)continue;
          delta.multiplyScalar(e.warp*(1-e.length/len));
          if(!pass)delta.addScaledVector(shear,e.bend*coupling*4);
          a.offset.addScaledVector(delta,share);b.offset.addScaledVector(delta,share-1);
        }
        for(const a of this.points)if(a.mobility)this.constrain(a,seated);
      }
      for(const a of this.points)if(a.mobility){
        a.velocity.subVectors(a.offset,a.start).multiplyScalar((1-a.friction)/h)
          .clampLength(0,1.55).add(a.transport);
      }
    }
    this.tracked=!cold;
    if(cold)for(const a of this.points)a.velocity.setScalar(0);
  }
  private constrain(a:Pin,seated:boolean){
    const d=a.offset;
    // A thin backing follows the tailored pose. Add no travel through
    // a leg, the shirt front or the inside of the sleeve.
    const normal=d.dot(a.normal);
    if(normal<0){
      d.addScaledVector(a.normal,-normal);
      a.friction=.08;
    }
    if(a.clearance<Infinity){
      const gap=d.dot(a.contact)+a.clearance;
      if(gap<0){d.addScaledVector(a.contact,-gap);a.friction=.26;}
    }
    if(a.support){
      d.multiplyScalar(1-.69*a.support);
      d.y*=1-a.support;
      a.friction=Math.max(a.friction,.37*a.support);
    }
    if(a.region==="skirt"){
      // Never lift the hem off the lap or drive it through a seat.
      d.y=Math.min(d.y,seated?0:.0015*a.mobility);
      d.y=Math.max(d.y,seated?-.0005:-.003);
    }
    const limit=a.travel*(a.region==="skirt"&&seated?.18:1);
    if(d.lengthSq()>limit*limit)d.setLength(limit);
  }
}
