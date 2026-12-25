import type {SessionTime} from '../../observation/town.ts';
import type {Movement} from './activity.ts';
import type {Point} from './path.ts';
import {trail} from './itinerary.ts';

const pi=Math.PI;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const turn=(a:number,b:number,t:number)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*clamp(t)**2*(3-2*clamp(t));

function boardPath(dx:number){
 const x=49.02+dx;
 const feet:[number,number][]=[[56,-35],[55.385,-34.577],[x+.557,-34.577],[x,-34.95],[x,-35.286]];
 let t=0;
 const path=trail(feet.map(([u,v],i)=>{
   const p=feet[i-1];
   if(p)t+=Math.hypot(p[0]-u,p[1]-v)/1.147;
   return [u,0,v,t];
 }));
 return {path,dx};
}
const byGate:Record<string,ReturnType<typeof boardPath>>={
 lead:boardPath(.416),chinatsu:boardPath(-.416),rina:boardPath(1.25),shiori:boardPath(-1.25)
};

// Sightlines at the actual school gate. The walk to the posters and the
// short walk back to the pavement are part of this activity, not a second
// trip into the building. Both directions start/end on the road survey.
export function atGate(id:string,period:SessionTime,now:number):Movement{
 const {path,dx}=byGate[id]!;
 const t=(now-period.started)/1000,left=(period.due-now)/1000;
 const leaving=left<t,at=Math.max(0,Math.min(left,t)),standing=at>=path.duration;
 const point=path.place(at),[x,,z]=point;
 const heading=pi+dx*.237;
 const angle=path.heading(at)+(leaving?pi:0);
 const yaw=standing?heading:turn(angle,heading,(at-path.duration+.844)/.844);
 const stay=standing||at>path.duration-.568;
 const eye:Point=stay?[50.768,1.553,-32.981]:[x+1.056,1.411,z+2.47];
 const focus:Point=stay?[49.066+dx*.287,1.248,-35.935]:[x,1.073,z];
 return {clip:standing?"gaze":"walk",point,yaw,distance:leaving?2*path.length-path.distance(at):path.distance(at),
  training:false,frame:{camera:eye,target:focus,fov:stay?38:41}};
}
