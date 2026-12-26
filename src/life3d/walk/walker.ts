import {pace} from './stairs.ts';
import {TownPath,type Obstruction,type Plan,type Point} from './path.ts';
import {Traffic} from './traffic.ts';

const falloff=(speed:number,dt:number)=>1-Math.exp(-speed*dt);
const turn=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
function steer(yaw:number,delta:number,dt:number,arriving=false){
 const rate=arriving?1.994:2.291;
 const angle=delta*falloff(arriving?3.06:4.226,dt);
 return yaw+Math.max(-rate*dt,Math.min(rate*dt,angle));
}
export function heading(x:number,z:number,path:Point[],i=0){
 // Look a fixed distance ahead instead of jumping half a metre at each
 // lattice vertex. A longer target would cut across both stair flights.
 const startX=x,startZ=z;
 let reach=1.77;
 while(i<path.length){
  const [X,,Z]=path[i++]!;
  const length=Math.hypot(X-x,Z-z);
  if(length>reach){x+=reach*(X-x)/length;z+=reach*(Z-z)/length;break;}
  reach-=length;x=X;z=Z;
 }
 return Math.atan2(x-startX,startZ-z);
}
// Manual and guided steps share a cylinder, a locomotion clock and traffic.
export class Walker {
 readonly nav:TownPath;
 readonly traffic:Traffic;
 person:Point;
 yaw=-.928;
 face=.928;
 route:Point[]=[];
 held=false;
 walking=false;
 travelled=0;
 remaining=0;
 speed=0;
 private freeLook=0;
 private arriveHeading:number|undefined;
 private obstruction=0;
 private destination:Point|undefined;
 constructor(plan:Plan,nav=new TownPath(plan)){
  const [x,z,t]=plan.departure;
  this.person=[x,0,z];this.yaw=-.928-t;this.face=.928+t;
  this.nav=nav;
  this.traffic=new Traffic(plan);
 }
 cancel(){this.arriveHeading=undefined;this.route=[];this.remaining=this.obstruction=0;this.destination=undefined;}
 look(dx:number){this.arriveHeading=undefined;this.yaw+=dx;this.freeLook=2.33;}
 guide(k:string|Point){
  this.cancel();this.freeLook=0;
  this.destination=this.nav.destination(k);
  if(typeof k==='string')this.arriveHeading=this.nav.goals[k]?.[3];
  if(this.destination&&this.rebuild())return true;
  this.cancel();return false;
 }
 private rebuild(occupied?:Obstruction){
  const path=this.nav.route(this.person,this.destination!,occupied);
  if(!path)return false;
  this.remaining=0;
  let prev=this.person;
  for(const q of path){
   this.remaining+=Math.hypot(q[0]-prev[0],q[2]-prev[2]);
   prev=q;
  }
  this.route=path;return true;
 }
 // Project a short stretch of the current route for boom clearance. This
 // is read-only: neither the traffic clock nor the walk takes an extra step.
 preview(run:boolean,fwd:number,side:number,consume:(x:number,y:number,z:number,yaw:number,t:number)=>void){
  let {yaw,route,arriveHeading}=this;
  const dt=.0625;
  let [x,y,z]=this.person,i=0;
  const length=Math.hypot(fwd,side);
  for(let j=1;j<=8;j++){
   const t=dt*j,speed=pace(this.nav.plan,x,y,z,run);
   if(length){
    x+=(fwd*Math.sin(yaw)+side*Math.cos(yaw))*speed*dt/length;
    z+=(-fwd*Math.cos(yaw)+side*Math.sin(yaw))*speed*dt/length;
    const Y=this.nav.elevation(x,z,y);
    if(!Number.isFinite(Y))break;
    y=Y;
   }else if(i<route.length){
    const delta=t<this.freeLook?0:turn(yaw,heading(x,z,route,i));
    yaw=steer(yaw,delta,dt);
    let stride=this.held||Math.abs(delta)>1.39?0:speed*dt;
    while(i<route.length&&stride>.00001){
     const [X,Y,Z]=route[i]!,d=Math.hypot(X-x,Z-z);
     if(stride<d){
      x+=(X-x)*stride/d;y+=(Y-y)*stride/d;z+=(Z-z)*stride/d;break;
     }
     x=X;y=Y;z=Z;i++;stride-=d;
    }
   }else if(arriveHeading!==undefined)yaw=steer(yaw,turn(yaw,arriveHeading),dt,true);
   else break;
   consume(x,y,z,yaw,t);
  }
 }
 frame(dt:number,fwd=0,side=0,run=false,resting=false){
  if((fwd||side)&&!resting)this.cancel();
  this.held=this.walking=false;
  this.freeLook=Math.max(0,this.freeLook-dt);
  const length=Math.hypot(fwd,side);
  const before=this.travelled,time=dt;
  const [startX,,startZ]=this.person;
  let turning=false;
  if(!resting&&this.route.length&&this.freeLook<=0){
   const delta=turn(this.yaw,heading(startX,startZ,this.route));
   turning=Math.abs(delta)>1.39;
   this.yaw=steer(this.yaw,delta,dt);
  }
  while(dt>.00001){
   const step=Math.min(dt,.022);
   dt-=step;
   this.traffic.update(step,this.person[0],this.person[2]);
   if(resting||turning||this.held||(!length&&!this.route.length))continue;
   const speed=pace(this.nav.plan,...this.person,run);
   let distance=step*speed;
   while(distance>.00001){
    const q=this.route[0],[x,y,z]=this.person;
    if(!q&&!length)break;
    let dx=q?q[0]-x:fwd*Math.sin(this.yaw)+side*Math.cos(this.yaw);
    let dz=q?q[2]-z:-fwd*Math.cos(this.yaw)+side*Math.sin(this.yaw);
    const L=Math.hypot(dx,dz);
    if(q&&L<.0001){this.route.shift();continue;}
    dx/=L;dz/=L;
    const d=q?Math.min(L,distance):distance;
    let X=x+dx*d,Z=z+dz*d,Y=this.nav.elevation(X,Z,y);
    if(!Number.isFinite(Y)){
     Y=this.nav.elevation(X,z,y);
     if(Number.isFinite(Y))Z=z;
     else {X=x;Y=this.nav.elevation(X,Z,y);}
    }
    if(!Number.isFinite(Y)||(X===x&&Z===z))break;
    if(this.traffic.holds(this.person,X,Z)){this.held=true;break;}
    const delta=Math.hypot(X-x,Z-z);
    this.travelled+=delta;this.person=[X,Y,Z];this.walking=true;
    if(q){
     this.remaining=Math.max(0,this.remaining-delta);
     if(Math.hypot(q[0]-X,q[2]-Z)<.0001)this.route.shift();
    }
    this.face+=turn(this.face,Math.atan2(dx,dz))*falloff(13,d/speed);
    distance-=d;
   }
  }
  this.speed=time>0?(this.travelled-before)/time:0;
  // Settle toward the landmark, not the last diagonal of the lattice.
  // Player look or movement always wins, including during arrival.
  if(!resting&&!this.route.length&&!this.walking&&this.arriveHeading!==undefined){
   const target=this.arriveHeading;
   const rate=falloff(3.2,time);
   this.yaw=steer(this.yaw,turn(this.yaw,target),time,true);
   this.face+=turn(this.face,Math.PI-target)*rate;
   if(Math.abs(turn(this.yaw,target))+Math.abs(turn(this.face,Math.PI-target))<.005)this.arriveHeading=undefined;
  }
  // A stopped car may be across the crossing, including its tail in a turn.
  // Navigate around that actual body. Never step into a passing train or
  // through a barrier, and never teleport the pedestrian beyond the traffic.
  if(this.held&&this.destination&&this.route.length){
   if(this.obstruction<.81){
    this.obstruction+=time;
    if(this.obstruction>=.81){
     const [x,,z]=this.person;
     const stopped=this.traffic.cars.filter(c=>c.speed<.1&&Math.hypot(c.x-x,c.z-z)<3.4);
     if(stopped.length)this.rebuild((X,Z,pad,u=X,v=Z)=>stopped.some(c=>c.cuts(u,v,X,Z,pad)));
    }
   }
  }else this.obstruction=0;
 }
}
