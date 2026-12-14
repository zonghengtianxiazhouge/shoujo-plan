import { breeze } from "./wind.ts";
import { Vector3 } from "three";

export type ContactSurface={
  x:Vector3;up:Vector3;back:Vector3;o:Vector3;
  surface(x:number,h:number):number;
  blouse(x:number,h:number):number;
  collar(p:Vector3,radius:number,weight:number):void;
};

// Each guide is a chain of masses. p is the animated, supported rest guide;
// offset is measured from p, but velocity is in world metres per second.
// Keeping the two separate lets the solver follow a turn or a moving root
// without injecting artificial forces on a seek or camera cut.
export const samples=10;
class Particle {
  readonly p=new Vector3();
  readonly previous=new Vector3();
  readonly velocity=new Vector3();
  readonly transport=new Vector3();
  readonly force=new Vector3();
  readonly offset=new Vector3();
  readonly before=new Vector3();
  readonly position=new Vector3();
  readonly freedom:number;
  readonly radius:number;
  readonly limit:number;
  readonly omega:number;
  length=0;
  mass=0;
  friction=0;
  constructor(t:number,radius:number,soft:number,free:boolean){
    this.freedom=t*t*(3-2*t);
    this.radius=radius*(1-.64*t*t*t);
    this.limit=this.freedom*(free?.058:.041)+.0001;
    this.omega=(32-(free?19:16)*t)*soft;
  }
}

export class Guide {
  readonly points:Particle[];
  front=false;
  constructor(radius:number,soft:number,free:boolean){
    this.points=Array.from({length:samples},(_,i)=>new Particle(i/(samples-1),radius,soft,free));
  }
}

export class HairMotion {
  private ready=false;
  private q=new Vector3();
  private p=new Vector3();
  private tangent=new Vector3();
  private wind=new Vector3();
  contacts=0;
  pairs=0;

  clear(){this.ready=false;}
  step(guides:Guide[],surface:ContactSurface,dt:number,time:number,air:number){
    this.contacts=this.pairs=0;
    const initial=!this.ready;
    if(initial){
      for(const g of guides)for(const a of g.points){
        a.velocity.setScalar(0);a.offset.setScalar(0);
        a.previous.copy(a.p);a.position.copy(a.p);
      }
      this.ready=true;
    }
    // A cut starts at rest, not half a metre above the cardigan. Resolve
    // the static load before exposure; a paused redraw never advances time.
    if(initial)dt=18/96;
    if(dt<=0)return;
    const steps=Math.ceil(dt*96),h=dt/steps;
    breeze(this.wind,time,surface.o,air);
    for(let j=0;j<guides.length;j++){
      const g=guides[j]!;
      for(let i=0;i<samples;i++){
        const a=g.points[i]!;
        a.transport.subVectors(a.p,a.previous).divideScalar(dt).clampLength(0,3.8);
        a.previous.copy(a.p);
        if(!i){a.position.copy(a.p);continue;}
        const parent=g.points[i-1]!;
        a.length=a.p.distanceTo(parent.p);
        const u=g.points[Math.max(0,i-2)]!,v=g.points[Math.min(samples-1,i+2)]!;
        const axis=this.tangent.subVectors(v.p,u.p).normalize();
        // Gravity along a taut fibre is supported by its parent. The
        // transverse load pulls the free sections down and round the back.
        const pull=9.81*(.32+.43*a.freedom);
        a.force.set(0,-pull,0).addScaledVector(axis,axis.y*pull);
        const response=79+17*Math.sin(2.3*time+j*2.4-i*.23);
        a.force.addScaledVector(this.wind,response);
      }
    }
    for(let k=0;k<steps;k++){
      // Semi-implicit integration relative to the moving attachment.
      for(const g of guides)for(let i=1;i<samples;i++){
        const a=g.points[i]!,w=a.omega;
        a.before.copy(a.offset);
        const accel=this.q.copy(a.force).multiplyScalar(a.freedom)
          .addScaledVector(a.offset,-w*w)
          .addScaledVector(a.transport,w*1.2).addScaledVector(a.velocity,-w*1.27-1.6);
        a.velocity.addScaledVector(accel,h);
        a.position.copy(a.p).add(a.offset).addScaledVector(a.velocity,h).addScaledVector(a.transport,-h);
        a.friction=0;
      }
      for(let pass=0;pass<3;pass++){
        // Bending and distance constraints are distinct. Match curvature
        // of the underlying rest guide, never straighten a lock over a collar.
        for(const g of guides){
          const chain=g.points;
          for(let i=1;i<samples;i++){
            const a=chain[i-1]!,b=chain[i]!;
            if(i<samples-1&&pass===0){
              const c=chain[i+1]!;
              this.q.subVectors(a.position,a.p).add(c.position).sub(c.p)
                .multiplyScalar(.5).sub(b.position).add(b.p);
              b.position.addScaledVector(this.q,.24);
            }
            const delta=this.q.subVectors(b.position,a.position),d=delta.length();
            if(d<1e-6)continue;
            const factor=.86*(1-b.length/d)/(a.freedom+b.freedom);
            a.position.addScaledVector(delta,a.freedom*factor);
            b.position.addScaledVector(delta,-b.freedom*factor);
          }
        }
        if(pass===1)this.separate(guides);
        if(pass!==0)this.slide(guides,surface);
      }
      for(const g of guides)for(let i=1;i<samples;i++){
        const a=g.points[i]!;
        a.offset.subVectors(a.position,a.p).clampLength(0,a.limit);
        // Recover the corrected velocity. Friction is measured relative
        // to clothing motion, so resting locks move with the shoulder.
        a.velocity.subVectors(a.offset,a.before).multiplyScalar((1-a.friction)/h)
          .clampLength(0,2.4).add(a.transport);
      }
    }
    if(initial)for(const g of guides)for(const a of g.points)a.velocity.setScalar(0);
  }

  private separate(guides:Guide[]){
    for(let i=3;i<samples;i++)for(let j=1;j<guides.length;j++){
      const a=guides[j]!.points[i]!;
      for(let k=0;k<j;k++){
        const b=guides[k]!.points[i]!,width=a.radius+b.radius;
        const d2=a.position.distanceToSquared(b.position);
        if(d2>=width*width||d2<1e-12)continue;
        // The joined part of the old mesh has shared guides; don't pry
        // those apart. Keep independent tips from collapsing onto each other.
        const target=Math.min(width,a.p.distanceTo(b.p)*.94);
        if(d2>=target*target)continue;
        const delta=this.q.subVectors(a.position,b.position).multiplyScalar(.42*(target/Math.sqrt(d2)-1));
        a.position.add(delta);b.position.sub(delta);
        this.pairs++;
      }
    }
  }

  private slide(guides:Guide[],f:ContactSurface){
    for(const g of guides)for(let i=3;i<samples;i++){
      const a=g.points[i]!,v=a.position;
      const rel=this.p.subVectors(v,f.o),x=rel.dot(f.x),y=rel.dot(f.up);
      if(y>.016||Math.abs(x)>.198)continue;
      const sign=g.front?-1:1;
      const gap=sign*rel.dot(f.back)-(g.front?f.blouse(x,y):f.surface(x,y))-.003;
      if(gap>=a.radius+.004)continue;
      if(gap<a.radius){
        v.addScaledVector(f.back,sign*(a.radius-gap));
        a.friction=.38;this.contacts++;
      }else a.friction=Math.max(a.friction,.16*(1-(gap-a.radius)/.004));
    }
  }
}
