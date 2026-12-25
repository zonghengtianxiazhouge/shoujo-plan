import {aisleTurn,cornerTime,gatherStep,seatLead,seatTrack} from './seat-track.ts';
import {paymentSeconds} from '../../content/town/shop-counter.ts';
import type {SessionTime,TownMoment} from '../../observation/town.ts';
import {authored,onSite} from './survey.ts';
import type {Plan} from './path.ts';
import type {Anchor,Location} from '../catalog.ts';
import type {Point} from './path.ts';
import type {Movement} from './activity.ts';
import {trail,type Trail} from './itinerary.ts';
import {queueFront} from './school-route.ts';

const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const smooth=(t:number)=>clamp(t)**2*(3-2*clamp(t));
const face=(a:number,b:number,s:number)=>a+s*Math.atan2(Math.sin(b-a),Math.cos(b-a));
const till=-24.145,counter=50.294;
const booth=new WeakMap<Anchor,Trail>();

// Look only at the people in the shop, including the one who has just
// picked up her cup. Leave the aisle clear until she has turned away.
function bar(town:TownMoment,order:SessionTime,now:number,delay:number):Movement{
 const baker=town.location==="bakery";
 let ahead=0,stepping=false;
 const count=(id:string|null,s?:SessionTime)=>{
  if(!s)return;
  if(id===(baker?"loaf":"buy-coffee")&&s.due<order.due)ahead++;
  if(id===(baker?"eat-bread":"sit-cafe")&&s.started>order.started){
    const left=(now-s.started)/1000;
    if(left<2.53){
      ahead+=1-smooth((left-1.47)/1.06);
      if(left>1.47)stepping=true;
    }
  }
 };
 if(town.action)count(town.action.id,town.action);
 for(const p of town.present)count(p.action,p.session);
 const start=baker?-16.995:46.986;
 const tail=(baker?-15.903:counter)-.967*ahead;
 const enter=Math.max(.6,(tail-start)/1.023);
 const t=(now-order.started)/1000-delay;
 const x=baker?-60.378:-25+(till+25)*smooth(t/1.45);
 const z=Math.min(tail,start+(tail-start)*clamp(t/enter))+Math.min(0,t);
 const walk=t<enter||stepping;
 const paying=!walk&&!ahead&&(order.due-now)<(baker?paymentSeconds*1000:28000);
 if(baker)return {point:[x,.022,z],yaw:-.07,training:false,distance:Math.abs(z-start),
  clip:walk?"walk":paying?"buy":"gaze",
  frame:{camera:[-62.916,1.54,z-.567],target:[-60.225,1.161,z+.561],fov:40}};
 return {point:[x,.142,z],yaw:.48*(1-smooth(t/1.515)),training:false,
  clip:walk?"walk":paying?"buy":"breathe",distance:Math.hypot(x+25,z-46.986),
  frame:{camera:[x+1.888,1.578,Math.min(50.37,z-.632)],target:[x-.045,1.266,z+.226],fov:42}};
}

// The footprints stop in the aisle BESIDE the free chair. It is the
// short sit-down clip that places her hips on it, not a walk through it.
function approach(a:Anchor,coffee:boolean,bread:boolean){
 let line=booth.get(a);
 if(line)return line;
 const [x,y,z]=a.position;
 const d=Math.cos(a.yaw);
 const pts:Point[]=[];
 if(bread){
  // The sandwich board and the bicycle leave a small dogleg in front
  // of the window. Approach the bench from the pavement, not the back.
  pts.push([-60.378,y,-15.903],[-58.552,y,-15.982],[-58.071,y,-16.086],
    [-57.962,y,-16.576],[-57.549,y,-16.802],[x,y,-16.783]);
 }else if(coffee){
  pts.push([till,y,counter]);
  if(x>-25){
    pts.push([-23.346,y,50.056],[-23.176,y,49.528]);
    if(z<48.2)pts.push([-23.119,y,48.275]);
    pts.push([x-.931,y,z+.115*d]);
  }else{
    pts.push([-24.579,y,49.612],[-25.264,y,49.406],[-26.767,y,49.397]);
    if(z<48.2)pts.push([-26.837,y,48.25]);
    // Leave room for the counter stools for the angled hall seats.
    // At the window the table edge is closer; enter nearer the chair.
    pts.push([x+.946,y,z+(d<0?.196:.115)*d]);
  }
 }else{
  const side=x>28?1:-1,aisle=x+side*.975;
  pts.push([28.438,y,queueFront],[28.438+side*.51,y,-94.968],[aisle-side*.316,y,-94.951],
   [aisle,y,-94.567],[aisle,y,z+.128*d]);
 }
 let t=0;
 line=trail(pts.map(([u,v,w],i)=>{
   const prev=pts[i-1];
   if(prev)t+=Math.hypot(prev[0]-u,prev[2]-w)/(coffee?1.054:.924);
   return [u,v,w,t];
 }));
 booth.set(a,line);
 return line;
}

function carry(a:Anchor,age:number,kind:'bread'|'cup'|'tray'):Movement|undefined{
 if(age<0||age>18)return;
 const coffee=kind==="cup",bread=kind==="bread";
 const path=approach(a,coffee,bread),t=age-.58,end=t-path.duration;
 const stepTime=bread?1.337:1.274;
 const phase=clamp((end-stepTime+.10)/1.816);
 if(phase>=1)return;
 const [u,h]=a.position,side=coffee?u>-25?-1:1:u>28?1:-1;
 const lane=path.place(t);
 // Face along the last step into the row, not the table across the aisle.
 const start=path.place(path.duration);
 const entry=bread?a.yaw-2.62:Math.atan2(u+seatLead*Math.sin(a.yaw)-start[0],a.position[2]+seatLead*Math.cos(a.yaw)-start[2]);
 const landing=end>=0?seatTrack(lane,a.position,entry,a.yaw,end/stepTime,phase,
   bread?0:coffee?.16:.096):end>=-cornerTime?aisleTurn(path,end,entry):undefined;
 const point=landing?.point??lane,[x,,z]=point;
 const yaw=landing?.yaw??face(bread?-.07:coffee?0:Math.PI,path.heading(Math.max(0,t)),smooth(age/.839));
 const settle=smooth((end+.936)/2.487);
 const turnOut=coffee?smooth((age-1.44)/1.718):1;
 // The foreground vase at the front window is on the aisle side.
 // Start on the same side of the table as the final reverse angle;
 // interpolating through the actor would run the camera into her face.
 const reverse=coffee&&(a.camera[0]-u)*side<0;
 const near=bread?[x-2.169,h+1.574,z-1.799]:reverse?[x-1.79*side,h+1.557,z-1.417+1.697*smooth((age-1.984)/2.525)]:
  coffee?
  [x+side*(-1.656+turnOut*3.616),h+1.513,z-1.746+.79*turnOut-.694*Math.sin(Math.PI*turnOut)]:
  [x+side*1.96,h+1.513,z+1.457];
 const camera=near.map((p,i)=>p+settle*(a.camera[i]!-p)) as Point;
 const target=[x,h+1.036,z].map((p,i)=>p+settle*(a.target[i]!-p)) as Point;
 return {point,yaw,distance:path.distance(t),training:false,
  clip:`${kind}_${landing?"down":"walk"}`,
  ...(landing?{...landing,phase}:gatherStep(point,yaw,-end-cornerTime)),frame:{camera,target,fov:42+settle*(a.fov-42)}};
}

export function dining(plan:Plan,place:Location,town:TownMoment,act:string,period:SessionTime,key:string|undefined,now:number,delay=0){
 const seat=key?authored(place).seating?.[key]:undefined;
 const m=serve(town,act,period,seat,now,delay);
 if(!m||town.location==="canteen")return m;
 return onSite(plan.frames[town.location!]!,m);
}
function serve(town:TownMoment,act:string,period:SessionTime,seat:Anchor|undefined,now:number,delay:number){
 if(town.location==="cafe"&&act==="buy-coffee"||town.location==="bakery"&&act==="loaf")return bar(town,period,now,delay);
 if(!seat)return;
 const age=(now-period.started)/1000;
 if(town.location==="cafe"&&act==="sit-cafe")return carry(seat,age,"cup");
 if(town.location==="bakery"&&act==="eat-bread")return carry(seat,age,"bread");
 if(town.location==="canteen"&&act==="eat-lunch")return carry(seat,age,"tray");
}
