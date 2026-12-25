import * as T from 'three';
import {fieldPeriod} from '../../content/town/cast.ts';
import type {Point,Plan} from './path.ts';
import type {makeGround} from './ground.ts';
import {dressWalker} from './stroll-pose.ts';

// Anonymous figures on the oval, not actions for Mio or any of her peers.
export function practiceTime(day:number,hour:number,rain:boolean){
 if(rain||day===0||day===6)return false;
 const m=hour*60;
 const pe=fieldPeriod;
 return (m>=415&&m<460)||(m>=970&&m<1095)||
   (pe.days.includes(day)&&m>=pe.start&&m<pe.start+pe.window);
}

// Distance from the north end of the western straight. A pair of smooth
// joins at either end of the two straights, with no teleport at the lap.
export function course(plan:Plan['oval'],radius:number,distance:number){
 const arc=radius*Math.PI,L=plan.straight,len=2*(L+arc);
 const s=(distance%len+len)%len;
 let a=0,x=0,z=0;
 if(s<arc){
  a=Math.PI+s/radius;x=radius*Math.cos(a);z=-L/2+radius*Math.sin(a);
 }else if(s<arc+L){
  a=0;x=radius;z=-L/2+s-arc;
 }else if(s<2*arc+L){
  a=(s-arc-L)/radius;x=radius*Math.cos(a);z=L/2+radius*Math.sin(a);
 }else{
  a=Math.PI;x=-radius;z=L/2-(s-2*arc-L);
 }
 return {x:plan.x+x,z:plan.z+z,dx:-Math.sin(a),dz:Math.cos(a)};
}
export function trackClub(scene:T.Scene,oval:Plan['oval'],shapes:ReadonlyMap<string,T.BufferGeometry>,cloth:T.Material,surface:ReturnType<typeof makeGround>,extras:T.Object3D[]){
 const run=oval.members.map(([name,scale,lane,start,speed],j)=>{
  const runner=dressWalker(shapes.get(name)!,cloth,scale,(j+1)*.297,true);
  const {mesh,pose}=runner;
  mesh.name=name;mesh.visible=false;scene.add(mesh);extras.push(mesh);
  const radius=oval.inside+(lane-.5)*oval.lane;
  let distance=start,shift=0,side=0,heading=0;
  // Lanes three and six each have two free neighbouring lanes. A change
  // of line goes into one of them; no moving or stopping the player.
  return (point:Point,dt:number,time:number,open:boolean,cut:boolean,others:readonly T.Object3D[],seconds?:number)=>{
   if(!open){mesh.visible=false;return;}
   distance=seconds===undefined?distance+dt*speed:start+seconds*speed;
   const {x,z,dx,dz}=course(oval,radius,distance);
   if((x-point[0])**2+(z-point[2])**2>98**2){mesh.visible=false;return;}
   const reset=cut||!mesh.visible;
   if(reset)side=0;
   let ahead=7,wanted=0;
   const dodge=(X:number,Y:number,Z:number)=>{
    if(Y>1.7)return;
    const a=X-x,b=Z-z;
    const up=a*dx+b*dz,across=a*dz-b*dx;
    if(up>ahead||up< -2.46||Math.abs(across)>1.13)return;
    if(!side)side=across>=0?-1:1;
    ahead=up;
    wanted=side*.927*(1-T.MathUtils.smoothstep(up,1.72,6.77));
   };
   dodge(...point);
   for(const o of others)if(o.visible)dodge(o.position.x,o.position.y,o.position.z);
   if(!wanted)side=0;
   const before=shift;
   shift=reset?wanted:shift+T.MathUtils.clamp(wanted-shift,-1.697*dt,1.697*dt);
   const X=x+shift*dz,Z=z-shift*dx;
   const ground=surface(X,Z,0);
   const aim=reset?0:Math.atan2(shift-before,dt*speed);
   heading=reset?0:T.MathUtils.damp(heading,aim,12,dt);
   const moved=reset?0:Math.hypot(X-mesh.position.x,Z-mesh.position.z);
   mesh.position.set(X,ground-.004,Z);
   mesh.rotation.y=Math.atan2(dx,dz)+heading;
   pose(time,dt,moved,1,-.096*side,reset);mesh.visible=true;
  };
 });
 return (point:Point,dt:number,t:number,open:boolean,cut:boolean,others:readonly T.Object3D[],seconds?:number)=>{
  for(const step of run)step(point,dt,t,open,cut,others,seconds);
 };
}
