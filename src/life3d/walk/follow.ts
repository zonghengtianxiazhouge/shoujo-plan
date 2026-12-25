import {covered as underRoof} from './geography.ts';
import {keepPace} from './pace-group.ts';
import type {TownMoment} from '../../observation/town.ts';
import {passage,type Journey} from '../../observation/town.ts';
import type {Anchor} from '../catalog.ts';
import {itinerary,type Trail} from './itinerary.ts';
import {flightAt} from './stairs.ts';
import type {Plan,Point,TownPath} from './path.ts';

type Street={
 plan:Plan;nav?:TownPath;
 doorways?:(at:Point)=>void;
 surface:(x:number,z:number,level:number)=>number;
 obstructed:(x:number,y:number,z:number,r:number,preview?:boolean)=>boolean;
};

const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const mix=(a:number,b:number,r:number)=>a+(b-a)*r;
function arm(street:Street,at:Point,bearing:number,vertical:number,len:number){
 const [x,y,z]=at,s=Math.sin(bearing),c=Math.cos(bearing);
 for(let d=.19;d<len+.09;d+=.092)
   if(street.obstructed(x+d*s,y+d*vertical,z+d*c,.151))return Math.max(0,d-.174);
 return len;
}
function covered(plan:Plan,[x,y,z]:Point){
 return underRoof(plan,x,y,z);
}
// A turn can put a car across the zebra even when its nose currently
// points away from the walker. Mark the next few strides for drivers.
export function rightOfWay(line:Trail,j:Journey,extraMs:number){
 const points:Point[]=[];
 for(let i=0;i<=25;i++)
  points.push(line.place(line.duration*passage(j,extraMs+i*538).progress));
 return points;
}
const shoulder=[0,-.33,.33,-.68,.68,-1.13,1.13,-1.68,1.68,-2.46,2.46,Math.PI];
// The observer rides along the same survey as the simulation. The viewing
// arm rotates more slowly than the body. Pull it in at doors; if a solid wall
// closes the last metre switch to a clear shoulder, not through the wall.
export class AlongStreet {
 private key='';
 private at=-1;
 private bearing=0;
 private length=0;
 private level=0;
 private anchor!:Anchor;
 private line!:Trail;
 step(street:Street,j:Journey,serial:number,extraMs:number,dt:number,jump:boolean,town?:TownMoment){
  const a=j.nodes[j.leg]!,b=j.nodes[j.leg+1]!,key=serial+':'+a+'>'+b;
  const fresh=key!==this.key;
  if(fresh){
   this.line=itinerary(a,b);this.key=key;
   this.anchor={position:[0,0,0],camera:[0,0,0],target:[0,0,0],fov:39,yaw:0};
  }
  const line=this.line,phase=passage(j,extraMs),t=line.duration*phase.progress;
  const group=street.nav&&town?.passers?.length?keepPace(street.nav,line,t,town.id,phase.waiting,town.passers):[];
  const self=group.find(p=>p.id===town?.id);
  const nearby=group.filter(p=>p!==self);
  const reset=fresh||jump||Math.abs(t-this.at)>.96;
  const seek=!reset&&t===this.at,pace=Math.max(dt,Math.abs(t-this.at));
  this.at=t;
  const point=self?.point??line.place(t),[x,y,z]=point,stairs=flightAt(street.plan,x,y,z);
  if(reset)street.doorways?.(point);
  const indoors=covered(street.plan,point),floor=street.surface(x,z,y);
  const anchor=this.anchor,yaw=self?.yaw??line.heading(t);
  const rise=line.place(t+1.71)[1]-line.place(t-1.71)[1];
  // Keep the eye on the high side of the stair, with a little room above
  // the rail. When reversing the same lane the actor still faces forward.
  const axis=line.heading(t,1.93,2.54),sign=group.length?1:serial%2?1:-1;
  // Keep the camera on the pavement rather than on the rails. Looking
  // diagonally past the shoulder shows the red lights and the passing train.
  const crossing=street.nav?.rail.crossing(x,z,10.5,5.6);
  let wish=axis+(rise<-.2?Math.PI:0)+sign*(stairs?.092:indoors?.251:.54);
  if(crossing&&j.wait&&Math.abs(crossing.v)>2.5){
   const bias=street.plan.railStops[crossing.index]![3]+Math.atan2(Math.sign(crossing.u),Math.sign(crossing.v)*.71);
   const amount=clamp((10.5-Math.abs(crossing.v))/3.7)*clamp((Math.abs(crossing.v)-2.5)/2.16);
   wish+=angle(bias-wish)*amount;
  }
  if(group.length===2){
   // On stairs the leading pupil otherwise disappears behind her friend.
   // Bias toward the open side of the pair, then test the actual walls.
   const [u,,v]=group[0]!.point,[X,,Z]=group[1]!.point;
   const reveal=(bearing:number)=>Math.abs((X-u)*Math.cos(bearing)-(Z-v)*Math.sin(bearing));
   if(reveal(wish)<.58){
    const a=wish-.53,b=wish+.53;
    wish+=angle((reveal(a)>reveal(b)?a:b)-wish)*clamp((.58-reveal(wish))/.48);
   }
  }
  const pitch=stairs?(self?.39:.34):indoors?.115:.126;
  const radius=stairs?2.64:indoors?2.91:3.38;
  const [cx,cy,cz]=self?line.place(t):point;
  const eyeBase=self?street.surface(cx,cz,cy):floor;
  const level=reset?eyeBase:mix(this.level,eyeBase,1-Math.exp(-(stairs?14:32)*dt));
  const top:Point=[cx,level+.988,cz];
  // In single file the midpoint can see through a doorway a step before
  // the trailing student does. Check the sightline to both shoulders.
  const pair=group.length===2&&Math.hypot(group[0]!.point[0]-group[1]!.point[0],
    group[0]!.point[2]-group[1]!.point[2])<1.66?group:undefined;
  const reach=(bearing:number)=>{
   const d=arm(street,top,bearing,pitch,radius);
   if(!pair)return d;
   const X=cx+Math.sin(bearing)*d,Y=eyeBase+1+pitch*d,Z=cz+Math.cos(bearing)*d;
   for(const {point:[u,h,v]} of pair){
    for(let k=1;k<23;k++){
     const f=k/23;
     if(street.obstructed(mix(u,X,f),mix(h+1.286,Y,f),mix(v,Z,f),.092))return Math.min(d,.43);
    }
   }
   return d;
  };
  const old=this.bearing;
  const limit=Math.min(.68,Math.max(.01,2.55*pace));
  const shift=angle(wish-old)*(1-Math.exp(-5.65*dt));
  let best=reset?wish:old+Math.min(limit,Math.max(-limit,shift));
  let dist=reach(best);
  if(!reset&&!seek&&dist<radius-.081){
   // A narrow door may block the wished-for orbit for several frames.
   // Stay on the safe shoulder instead of fighting the wall each frame.
   for(const bearing of [old,old+limit,old-limit]){
    const len=reach(bearing);
    if(len>dist+.036){best=bearing;dist=len;}
   }
  }
  if(dist<(reset?radius-.081:1.74)&&!seek){
   let score=dist;
   for(const offset of shoulder){
    const bearing=wish+offset;
    const len=reach(bearing);
    const value=len-Math.abs(offset)*.289-(reset?0:.54*Math.abs(angle(bearing-old)));
    if(value>score+.03){best=bearing;dist=len;score=value;}
   }
  }
  const cut=reset||Math.abs(angle(best-old))>Math.max(.285,limit+.02);
  if(!seek||reset){
   this.bearing=best;
   this.length=cut?dist:Math.min(dist,mix(this.length,dist,1-Math.exp(-4.72*dt)));
   this.level=level;
  }
  const d=Math.max(.38,this.length),turn=this.bearing;
  const s=Math.sin(turn),c=Math.cos(turn);
  const close=clamp((radius-d)/(radius-1.19));
  const head=this.level+.933+.364*close;
  const aim=clamp((d-1.28)/1.63)*.21;
  anchor.position=[x,floor,z];anchor.yaw=yaw;
  anchor.target=[cx+Math.sin(axis)*aim,head,cz+Math.cos(axis)*aim];
  anchor.camera=[cx+s*d,head+pitch*d+.055,cz+c*d];
  anchor.fov=(indoors?41:37.5)+close*6+(self?5:0);
  const priority=rightOfWay(line,j,extraMs);
  for(const p of nearby)priority.push(p.point);
  return {anchor,indoors,point,stairs,metres:self?.distance??line.distance(t),cut,nearby,priority};
 }
}
