import type {Plan,Point} from './path.ts';
import {lanes} from './lanes.ts';
import {trail,type Trail} from './itinerary.ts';
import {pace} from './stairs.ts';
import {fieldPeriod,weekdayClasses} from '../../content/town/cast.ts';
import {lunchBell,lunchService,lunchWave} from '../../content/town/lunch-wave.ts';

const first=weekdayClasses.find(c=>c.id==='morning-reading')!;
const last=weekdayClasses.find(c=>c.id==='afternoon-class')!;
const noonEnd=last.start,classesEnd=noonEnd+last.window;
const gymEnd=fieldPeriod.start+fieldPeriod.window;
const doors=[48,58.717,69.267];
type Seat=Plan['schoolSeats'][number];
type Call=ReturnType<typeof lunchWave>[number]&{diner:Pupil};
export type Pupil=Readonly<{
 id:number;look:string;kind:'hall'|'tray'|'diner'|'packed'|'pupil';
 point:Readonly<Point>;yaw:number;moving:boolean;seat:number;
}>;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));

function line(plan:Plan,points:Point[],speed=1){
 let now=0;
 return trail(points.map((q,i)=>{
  const p=points[i-1];
  if(p)now+=Math.hypot(q[0]-p[0],q[2]-p[2])/(speed*pace(plan,(q[0]+p[0])/2,(q[1]+p[1])/2,(q[2]+p[2])/2,false));
  return [...q,now];
 }));
}

// Walk from the real desk aisle to the real sliding door. Neighbouring
// rooms join the same surveyed corridor, not a parallel set of stairs.
function wayOut(plan:Plan,room:number,dest:string){
 const raw=lanes['classroom>'+dest]??[...lanes[dest+'>classroom']!].reverse();
 const door=doors[room]!,east=dest!=='library',edge=east?door+1.26:door-1.26;
 const end=raw.findIndex(p=>p[2]===-86&&(east?p[0]>edge:p[0]<edge));
 const points:Point[]=[[door,3.6,-89],[door,3.6,-87.24],[edge,3.6,-86]];
 for(const [x,y,z] of raw.slice(end))points.push([x,y,z]);
 if(dest==='school'){
  const approach=lanes['room>school']!;
  for(const [x,y,z] of [...approach].reverse().slice(1)){
   points.push([x,y,z]);if(x<43.6)break;
  }
 }
 return line(plan,points);
}
function deskPath(plan:Plan,room:number,[,x,,z]:Seat){
 const u=doors[room]!,v=z+.684; // the thin passage between successive rows
 return line(plan,[[x,3.6,v],[u,3.6,v],[u,3.6,-89]],.83);
}

// The middle door serves two adjacent windows. The west file is occupied by
// the ordinary school population. The east file is where observed orders
// are placed. One measured step per vacancy, not a conveyor belt.
export const queueFront=-94.57;
// Wait for the departing tray to clear the front of the line before
// the next student advances a place. Also used by the other window.
const cleared=2.58;
const advancing=(left:number)=>(left+cleared)%(60*lunchService)<1.13;
export function queueDepth(seconds:number){
 const unit=60*lunchService;
 const left=Math.max(0,(seconds+cleared)/unit-1),part=left%1;
 const f=clamp(part*unit/1.13);
 return .756*Math.min(6.8,Math.floor(left)+f*f*(3-2*f));
}
export function orderPosition(since:number,remaining:number){
 const d=queueDepth(remaining),tail=queueFront+d;
 const progress=clamp(since/Math.max(1,(tail+89)/-1.15));
 const z=-89+(tail+89)*progress;
 return {x:28.438,z,walk:progress<1||d>0&&advancing(remaining),
  atWindow:progress===1&&d===0};
}
export function inLine(now:number,order:{started:number;due:number}){
 return orderPosition(Math.max(0,(now-order.started)/1000),Math.max(0,(order.due-now)/1000));
}

function tablePath(plan:Plan,seat:Seat,fromLine:boolean){
 const [,x,,z]=seat,back=z<-92?-93.986:z<-90?-90.97:-88.048;
 // Cross behind the chairs along the service aisle, not through the table.
 const side=x<28?23.998:x>35.4?35.693:32.02;
 const points:Point[]=fromLine?[[27.481,0,queueFront],[side,0,-94.04]]:[[28.324,0,-89],[28.364,0,-88.037],[side,0,-88.037]];
 if(Math.abs(points.at(-1)![2]-back)>.1)points.push([side,0,back]);
 points.push([x,0,back]);
 return line(plan,points,.83);
}
function motion(id:number,look:string,point:Point,yaw:number,moving=true,tray=false):Pupil{
 return {id,look,kind:tray?'tray':'hall',point,yaw,moving,seat:-1};
}
function along(id:number,look:string,road:Trail,t:number,reverse:boolean,tray=false){
 const u=reverse?road.duration-t:t;
 return motion(id,look,road.place(u),road.heading(u,.28,.34)+(reverse?Math.PI:0),true,tray);
}
function seated(id:number,look:string,marks:Seat[],seat:number,kind:Pupil["kind"]):Pupil{
 const [,x,y,z,yaw]=marks[seat]!;
 const point:Point=[x,y,z];
 return Object.freeze({id,look,kind,point:Object.freeze(point),yaw,moving:false,seat});
}

// Each ambient actor owns one chair. Select the same face for the dining
// room; never leave the classroom copy sitting while the other walks.
export function schoolRoutes(plan:Plan){
 const marks=plan.schoolSeats;
 const corridors=doors.map((_,room)=>({
  school:wayOut(plan,room,'school'),canteen:wayOut(plan,room,'canteen'),
  library:wayOut(plan,room,'library'),rooftop:wayOut(plan,room,'rooftop'),field:wayOut(plan,room,'field')
 }));
 const gymLunch=line(plan,[...lanes['canteen>field']!].reverse().map(([x,y,z])=>[x,y,z]));
 const desks=marks.slice(0,60).map((seat,i)=>deskPath(plan,Math.floor(i/20),seat));
 // The seat assignment and coordinates are fixed. Share only immutable
 // snapshots: trips still sample the actual time, including after a seek.
 const roster=desks.map((_,i)=>{
  const look=marks[i]![0].slice(5);
  return {pupil:seated(i,look,marks,i,'pupil'),packed:seated(i,look,marks,i,'packed')};
 });
 const diner=marks.slice(60).map(seat=>({take:tablePath(plan,seat,true),leave:tablePath(plan,seat,false)}));
 const eachDay=new Map<number,Map<number,Call>>();
 function bookings(day:number){
  if(!eachDay.has(day)){
   const map=new Map<number,Call>();
   for(const call of lunchWave(day)){
    const ids=Array.from({length:20},(_,i)=>call.room*20+i).filter(k=>!map.has(k));
    const seat=call.seat+60,look=marks[seat]![0].slice(5);
    const same=ids.filter(k=>roster[k]!.pupil.look===look);
    const free=same.length?same:ids;
    const i=free[(day+call.seat)%free.length]!;
    map.set(i,{...call,diner:seated(i,roster[i]!.pupil.look,marks,seat,'diner')});
   }
   eachDay.set(day,map);
  }
  return eachDay.get(day)!;
 }
 function sample(i:number,day:number,minute:number,rain:boolean,observedStudy:boolean){
  if(!first.days.includes(day)||minute<first.start-32||minute>classesEnd+26)return;
  const room=Math.floor(i/20),seat=roster[i]!,look=seat.pupil.look;
  const path=corridors[room]!,desk=desks[i]!,entry=path.school,call=bookings(day).get(i);
  const time=(base:number)=>(minute-base)*60;
  const arrived=first.start-1.31-((i*41+day*9)%61)*.358;
  const leaves=classesEnd+1.379+((i*23+day*4)%61)*.301;
  if(minute<arrived){
   const t=-time(arrived);
   if(t<desk.duration)return along(i,look,desk,desk.duration-t,true);
   if(t<desk.duration+entry.duration)return along(i,look,entry,entry.duration+desk.duration-t,true);
   return;
  }
  if(minute>leaves){
   const t=time(leaves);
   if(t<desk.duration)return along(i,look,desk,t,false);
   if(t<desk.duration+entry.duration)return along(i,look,entry,t-desk.duration,false);
   return;
  }
  const sport=room===0&&fieldPeriod.days.includes(day);
  const bell=sport?gymEnd:lunchBell;
  const outdoors=sport&&!rain&&!observedStudy;
  if(outdoors){
   const dismissal=fieldPeriod.start-9.4+(i*47+day*4)%19*.367;
   if(minute<dismissal)return seat.pupil;
   if(minute<bell){
    const t=time(dismissal);
    if(t<desk.duration)return along(i,look,desk,t,false);
    if(t<desk.duration+path.field.duration)return along(i,look,path.field,t-desk.duration,false);
    return;
   }
  }
  if(minute<bell||minute>=noonEnd)return seat.pupil;
  if(call){
   const roomToLine=outdoors?gymLunch:path.canteen;
   const toQueue=-time(call.ready);
   if(toQueue>0){
    if(toQueue<=roomToLine.duration)return along(i,look,roomToLine,roomToLine.duration-toQueue,false);
    if(outdoors)return;
    if(toQueue<roomToLine.duration+desk.duration)return along(i,look,desk,desk.duration+roomToLine.duration-toQueue,false);
    return seat.pupil;
   }
   if(minute<call.served){
    const left=-time(call.served),d=queueDepth(left);
    const aim=queueFront+d;
    const z=Math.max(aim,-89+toQueue*1.13);
    return motion(i,look,[27.481,0,z],Math.PI,z>aim||d>0&&advancing(left));
   }
   const food=diner[call.seat]!;
   if(time(call.served)<food.take.duration)return along(i,look,food.take,time(call.served),false,true);
   if(minute<call.leave)return call.diner;
   const t=time(call.leave);
   if(t<food.leave.duration)return along(i,look,food.leave,t,true);
   const back=t-food.leave.duration;
   if(back<path.canteen.duration)return along(i,look,path.canteen,back,true);
   if(back<path.canteen.duration+desk.duration)return along(i,look,desk,back-path.canteen.duration,true);
  }else{
   if(outdoors){
    const t=time(bell)-(i*7)%20;
    if(t<0)return;
    if(t<path.field.duration)return along(i,look,path.field,t,true);
    if(t<path.field.duration+desk.duration)return along(i,look,desk,t-path.field.duration,true);
   }
   const start=bell+3.58+((i*7+day*11)%19)*.67;
   if(minute>=start&&minute<start+17+(i*5+day)%14)return seat.packed;
  }
  // Some stay at their desk, some step out and come back well before class.
  const leave=call?call.leave+6.6+(i%4):bell+44.5+(i*13+day*7)%17;
  const back=noonEnd-1.643-((i*13+day*4)%17)*.783;
  if((i+day)%3===0&&minute>leave&&minute<back){
   const out=rain||(i+day)%2?path.library:path.rooftop;
   const go=time(leave),returning=-time(back),outbound=go<returning;
   const t=outbound?go:returning;
   if(t<desk.duration)return along(i,look,desk,t,!outbound);
   if(t<desk.duration+out.duration)return along(i,look,out,t-desk.duration,!outbound);
   return;
  }
  return seat.pupil;
 }
 return {sample,desks,diner,corridors};
}
