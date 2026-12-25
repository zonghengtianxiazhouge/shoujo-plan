import {castIds} from '../../content/town/cast.ts';
import {paymentSeconds,tillMinute,shoppingMinutes} from '../../content/town/shop-counter.ts';
import type {SessionTime} from '../../observation/town.ts';
import type {Anchor,Location} from '../catalog.ts';
import {authored,onSite} from './survey.ts';
import type {Movement} from './activity.ts';
import type {TownPath, Point} from './path.ts';
import {trail,type Trail} from './itinerary.ts';

const pi=Math.PI;
type XY=[number,number];
const clamp=(t:number)=>Math.min(1,Math.max(0,t));
const smooth=(t:number)=>clamp(t)**2*(3-2*clamp(t));
const face=(a:number,b:number,t:number)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*smooth(t);
function walk(points:XY[],y:number){
 let t=0;
 return trail(points.map(([x,z],i)=>{
   const p=points[i-1];
   if(p)t+=Math.hypot(x-p[0],z-p[1])/1.092;
   return [x,y,z,t];
 }));
}

type Aisle={enter:Trail;leave:Trail;wait:Point;shelf:Anchor;counter:Anchor};
const aisles=new WeakMap<Location,Map<string,Aisle>>();
function layout(place:Location,large:boolean,item:string,id:string):Aisle{
 let routes=aisles.get(place);
 if(!routes)aisles.set(place,routes=new Map());
 const key=id+":"+item;
 const cached=routes.get(key);
 if(cached)return cached;
 const counter=place.anchors.counter!,[cx,y,cz]=counter.position;
 const wait:Point=[cx-.994,y,cz];
 // Different bays of the same product. Keep the through half of every
 // aisle open. Entry, checkout and the staff's side of the till are separate.
 const file=castIds.findIndex(c=>c===id),side=file%2?1:-1,row=file<2?0:1;
 const fruit=item==="fresh",soap=item==="restock-soap",drink=item==="milk"||item==="pudding";
 const center=large?-81:-52,back=large?-85.658:-56.889;
 const x=fruit?-86.363:soap?-74.619+side*.54:drink?-55.293+file*2.198:
    large?-83.722+side*.583:(row?-49.811:-54.185)+side*.557;
 const z=fruit?[17.322,15.038,19.652,12.691][file]!:drink?14.764:
    large?(soap?17.24:17.012)-row*2.184:17.187;
 const shelf=place.anchors[fruit?'produce':soap?'sundries':drink?'drinks':'shelves']!;
 const angle=fruit?-pi/2:pi;
 const camSide=drink?x<center?1:-1:side;
 const eye:Point=fruit?[x+.51,y+1.396,z+(z<18.4?1.91:-1.91)]:[x+camSide*(soap&&side===1?1.456:1.943),y+1.294,z+.299];
 const focus:Point=fruit?[x-.301,y+1.04,z]:[x,y+1.127,z-.251];
 const stall:Anchor={...shelf,position:[x,y,z],yaw:angle,camera:eye,target:focus,...(soap&&side===1?{fov:48}:{})};
 const point:XY=[x,z],pass=fruit?17.612:drink?15.705:large?17.612-row*2.184:17.803;
 const enter:XY[]=[[center,20.014],[center,pass]];
 const leave:XY[]=[point];
 if(fruit){
   enter.push([back,pass],[back,z]);leave.push([back,z]);
 }else{
   enter.push([x,pass]);leave.push([x,pass],[back,pass]);
 }
 enter.push(point);
 leave.push([back,cz-.386],[back+.303,cz],[wait[0],cz]);
 const record={enter:walk(enter,y),leave:walk(leave,y),wait,shelf:stall,counter};
 routes.set(key,record);
 return record;
}

// Carry a low, unobstructed sightline down the aisle. A full orbit around
// every turning point would put the camera behind opaque packaging.
function sight(nav:TownPath,[x,y,z]:Point,yaw:number){
 const wish=yaw+.414;
 let best=-1,angle=wish,distance=0;
 for(const d of [0,-.744,.744,1.57,-1.57,2.35,-2.35,pi]){
   const a=wish+d,s=Math.sin(a),c=Math.cos(a);
   let r=.217;
   while(r<2.214&&!nav.blocked(x+r*s,z+r*c,y+1.07+r*.133,y+1.27+r*.133,.105))r+=.106;
   const score=r-.101*Math.abs(d);
   if(score>best){best=score;angle=a;distance=r-.181;}
   if(d===0&&r>=2.214)break;
 }
 const h=y+1.075+.187*clamp((1.956-distance)/.73);
 return {camera:[x+distance*Math.sin(angle),h+.337,z+distance*Math.cos(angle)] as Point,
   target:[x,h,z] as Point,fov:44};
}
function onFoot(path:Trail,time:number,start:number,end:number):Movement{
 const point=path.place(time);
 if(time<0)point[2]-=1.092*time;
 const yaw=face(face(start,path.heading(time,.413,.575),time/.8),end,1-(path.duration-time)/.69);
 return {point,yaw,distance:4+path.distance(time)+1.092*Math.min(time,0),clip:"walk",training:false};
}

export function shopping(nav:TownPath,place:Location,where:string,id:string,item:string,period:SessionTime,now:number,delay=0):Movement|undefined{
 if(where!=="supermarket"&&where!=="convenience"||!Object.hasOwn(shoppingMinutes,item))return;
 const raw=shop(authored(place),where,id,item,period,now,delay);
 const motion=onSite(nav.plan.frames[where]!,raw);
 if(!motion.frame)motion.frame=sight(nav,motion.point,motion.yaw);
 return motion;
}
function shop(place:Location,where:string,id:string,item:string,period:SessionTime,now:number,delay:number):Movement{
 const age=(now-period.started)/1000-delay,left=(period.due-now)/1000;
 const {enter,leave,wait,shelf,counter}=layout(place,where==="supermarket",item,id);
 if(left<=paymentSeconds)return {point:counter.position,yaw:counter.yaw,distance:0,clip:"buy",training:false,frame:counter};
 const waitTime=Math.max(0,(period.due-period.started)/1000-shoppingMinutes[item]!*60);
 const hold=tillMinute*60;
 const arrival=hold+Math.min(hold-leave.duration-2,waitTime);
 if(age<enter.duration)return onFoot(enter,age,pi,shelf.yaw);
 if(left>arrival+leave.duration)return {point:shelf.position,yaw:shelf.yaw,distance:0,clip:"choose",training:false,frame:shelf};
 if(left>arrival)return onFoot(leave,arrival+leave.duration-left,shelf.yaw,pi);
 const t=clamp((hold-left-.75)/1.136),[wx,wy,wz]=wait;
 const point:Point=[wx+.994*t,wy,wz];
 const stepping=t>0&&t<1;
 const frame:Movement["frame"]=left>hold?
   {camera:[wx-.663,wy+2.497,wz-2.013],target:[wx+.406,wy+1.14,wz-.158],fov:37}:counter;
 return {point,yaw:pi-.445*Math.sin(pi*t),distance:t*.994,clip:stepping?"walk":"breathe",training:false,frame,
  ...(left>hold?{caption:"等前面的人结账"}:{})};
}
