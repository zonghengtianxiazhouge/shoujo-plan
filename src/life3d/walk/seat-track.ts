import type {Trail} from './itinerary.ts';
import type {Point} from './path.ts';

const clamp=(t:number)=>Math.min(1,Math.max(0,t));
const ease=(t:number)=>{t=clamp(t);return t*t*(3-2*t);};

// In the Blender sit / rise takes both shoes stay put, 24 cm in front
// of the chair origin. The last few steps end at that mark, not at the hip.
export const seatLead=.24;

// Match a closing or departing stride to the standing end of the sit clip.
// Blend its origin as well as the pose: blending the bones alone slides the hips.
export function gatherStep(point:Point,yaw:number,seconds:number){
 const gather=ease(1-seconds/.286);
 if(!gather)return;
 const [x,y,z]=point,d=gather*seatLead;
 const mount:Point=[x-Math.sin(yaw)*d,y,z-Math.cos(yaw)*d];
 return {mount,gather};
}
// The aisle usually meets the row at a right angle. Finish the corner
// with planted steps rather than playing a forward walk sideways.
export const cornerTime=.662;
export function aisleTurn(path:Trail,end:number,entry:number,leaving=false){
 const start=path.duration-cornerTime;
 const [x,y,z]=path.place(path.duration);
 const aim:Point=[x-seatLead*Math.sin(entry),y,z-seatLead*Math.cos(entry)];
 return seatTrack(path.place(start),aim,path.heading(start)+(leaving?Math.PI:0),entry,1+end/cornerTime,0);
}
export type FootMark={x:number;z:number;turn:number;lift:number};
export type Footwork={
 left:FootMark;right:FootMark;
 move:number;twist:number;weight:number;
 settle:number;tableSide:number;turn:number;
};

// Sample the same footprints in either direction. All marks are relative to
// the actor, so a shop's local-to-world transform applies to them as well.
// 'approach' counts the short steps; 'bend' is the authored sit-down time.
export function seatTrack(from:Point,seat:Point,facing:number,aim:number,
                          approach:number,bend:number,clearance=0){
 const s=Math.sin(aim),c=Math.cos(aim),angle=Math.atan2(Math.sin(aim-facing),Math.cos(aim-facing));
 const [x,y,z]=seat,dx=x+s*seatLead-from[0],dz=z+c*seatLead-from[2];
 const reach=Math.hypot(dx,dz);
 const across0=dx*Math.cos(facing)-dz*Math.sin(facing);
 const across1=dx*c-dz*s;
 const nearSide=across0>=0?1:-1,endSide=across1>=0?1:-1;
 // Leave a short gathering step for the trailing shoe. A sideways
 // approach needs the outside foot to lead at both ends of the turn.
 const count=1+Math.max(2,Math.ceil(reach/(clearance ? .26 : .343)),
   Math.ceil(Math.abs(angle)/.79),Math.ceil(Math.abs(across0)/.211));
 const sideways=Math.abs(across0)>.15&&Math.abs(across1)>.15;
 const steps=sideways&&(nearSide===endSide)!==(count%2===0)?count+1:count;
 const t=clamp(approach)*steps,i=Math.min(steps-1,Math.floor(t)),f=t-i;
 // The centre travels between alternate prints, easing into and out of stride.
 const u=(t<1?t*t*.5:t>steps-1?steps-1-(steps-t)**2*.5:t-.5)/(steps-1);
 const delay=clearance ? .38 : 0;
 const facingAt=(a:number)=>aim-angle*(1-ease((a-delay)/(1-delay)));
 const yaw=facingAt(u),sn=Math.sin(yaw),cs=Math.cos(yaw);
 const swingLeft=Math.abs(across1)>.13?(endSide>0)===(i%2===steps%2):(nearSide>0)===(i%2===0);
 const arc=f<1?Math.sin(Math.PI*f)**2:0;
 const sway=(swingLeft?-1:1)*.026*arc;
 const load=ease((bend-.06)/.74);
 // At a table the feet go under the edge before the knees bend. Hold the
 // body short of the edge, not the feet; the last hand-off is the baked pose.
 const line=(q:number)=>-clearance*.24*Math.sin(Math.PI*q)**2;
 const gap=clearance*ease(u/.53)*(1-load);
 const cx=from[0]+dx*u+cs*sway-s*gap,cz=from[2]+dz*u-sn*sway-c*gap;
 const mount:Point=[cx-sn*seatLead,y,cz-cs*seatLead];
 const point:Point=[cx-sn*seatLead*load,y,cz-cs*seatLead*load];
 if(approach>=1){
   mount[0]=x-s*gap;mount[2]=z-c*gap;
   point[0]=mount[0]+s*seatLead*(1-load);point[2]=mount[2]+c*seatLead*(1-load);
 }
 if(approach>=1&&gap<=.0001)return {point,mount,yaw};
 const pitch=1/(steps-1),a=i*pitch;
 // Compare adjacent shoe edges along the bisector of their two headings.
 // Only widen the stance where the heel or toe would cross the other shoe.
 const print=(q:number,side:number)=>{
   const head=facingAt(q);
   let width=0;
   if(q>0&&q<1)for(const next of [1,-1]){
     const r=clamp(q+next*pitch),diff=(head-facingAt(r))*.5;
     const co=Math.cos(diff),sw=side*Math.sin(diff),mid=head-diff;
     const lateral=side*((q-r)*(dx*Math.cos(mid)-dz*Math.sin(mid))+(line(q)-line(r))*Math.sin(mid-aim));
     const separation=.11*co+lateral+Math.min(sw*.262,-sw*.038);
     const share=r<1e-6||r>1-1e-6?1:.5;
     width=Math.max(width,(.105-separation)*share/co);
   }
   return {
     x:from[0]+dx*q+Math.cos(head)*side*width-cx-s*line(q),
     z:from[2]+dz*q-Math.sin(head)*side*width-cz-c*line(q),head
   };
 };
 const mark=(swing:boolean):FootMark=>{
   const side=swing===swingLeft?1:-1;
   const lo=swing?Math.max(0,a-pitch):a,hi=swing?Math.min(1,a+pitch):a;
   const start=print(lo,side),end=swing?print(hi,side):start;
   const w=ease(f),X=start.x+(end.x-start.x)*w,Z=start.z+(end.z-start.z)*w;
   // The last two swings pass in front of the chair leg, not through it.
   const crossing=clearance>0&&swing&&i>=steps-2;
   const pass=!crossing?0:i===steps-2 ? .136*arc**.69*(1.53-1.06*f) : .036*arc;
   const height=crossing ? .039 : Math.min(.049,.019+.038*(hi-lo)*reach);
   return {x:X*cs-Z*sn+(swing?side*arc*.026:0)+pass*Math.sin(aim-yaw),
     z:X*sn+Z*cs+pass*Math.cos(aim-yaw),turn:start.head+(end.head-start.head)*w-yaw,lift:swing?arc*height:0};
 };
 const move=ease(approach*7)*ease((1-approach)*7);
 const feet:Footwork={
   left:mark(swingLeft),right:mark(!swingLeft),move,
   tableSide:clearance?Math.sign(angle):0,turn:clearance?(aim-yaw)*ease((u-.30)/.29):0,
   settle:ease((approach-.66)/.121),twist:move*angle*.065*Math.sin(Math.PI*u),
   weight:move*(.002+.011*(1-arc))+clearance*.22*ease((u-.44)/.28)*(1-ease((bend-.05)/.23))
 };
 return {point,mount,yaw,feet};
}
